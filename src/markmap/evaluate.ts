import { promises as fs } from "fs";

import type { IPureNode } from "markmap-common";
import { builtInPlugins, Transformer } from "markmap-lib";

import {
    installOwnBlockRescue,
    type MarkdownEngine
} from "./enhance/blocks.js";
import {
    prepareOutline,
    qualityOf,
    type PreparedOutline
} from "./enhance/prepare.js";
import {
    findDroppedParagraphs,
    GATE_MIN_NODES,
    isHeavy,
    isStructured,
    labelText,
    nodeLine,
    PROSE_DETAIL,
    staleDateHint,
    type QualityReport
} from "./enhance/quality.js";
import { htmlToText } from "./enhance/text.js";

/**
 * Scores a Markdown outline with fixed rules, no model involved: the same
 * Markdown always gets the same result. The result is advice for the author;
 * nothing here rejects a map.
 */

export type AreaName =
    | "details"
    | "detailStructure"
    | "labels"
    | "shape"
    | "header"
    | "hygiene";

export type Grade = "A" | "B" | "C" | "D";

/** Weight of each area in the overall score; inapplicable areas are left out. */
export const AREA_WEIGHTS: Record<AreaName, number> = {
    details: 25,
    detailStructure: 20,
    labels: 15,
    shape: 15,
    header: 10,
    hygiene: 15
};

/** Nodes needed before the shape and header of a map are judged. */
const SHAPE_MIN_NODES = 8;
const HEADER_MIN_NODES = 10;
/** Share of nodes with a detail that earns the full points. */
const DETAIL_TARGET = 0.35;
const DETAIL_TARGET_SMALL = 0.15;
/** Share of nodes with children whose detail earns the full points. */
const PARENT_TARGET = 0.3;
const PARENT_TARGET_SMALL = 0.2;
/** Labels longer than this are long without being heavy (the gate allows 80). */
const LONG_LABEL = 60;
const WIDE_PARENT = 12;
const BARE_URL = /https?:\/\//;

export interface AreaResult {
    /** 0-100, or null when the area does not apply to this map. */
    score: number | null;
    weight: number;
    /** The numbers the score is made from. */
    metrics: Record<string, number | string>;
    note?: string;
}

export interface Improvement {
    area: AreaName;
    /** Points the overall score gains if this is fully done. */
    gain: number;
    message: string;
    /** 1-based lines of the Markdown, at most `LINES_FULL`. */
    lines: number[];
    totalLines: number;
}

export interface Evaluation {
    score: number;
    grade: Grade;
    summary: string;
    advisory: string;
    areas: Record<AreaName, AreaResult>;
    /** Feature use; reported, never scored (except the header). */
    info: Record<string, number>;
    improvements: Improvement[];
    /** What the converter's own quality check would say about this Markdown. */
    qualityCheck: {
        passes: boolean;
        problems: Array<{ code: string; count: number }>;
    };
    /** The converter's advisory hints (auto-fixes it applied, lost blocks, ...). */
    hints: string[];
}

export interface EvaluateInput {
    prepared: PreparedOutline;
    report: QualityReport;
    /** The Markdown the tree came from. */
    source: string;
    today?: Date;
}

const ADVISORY =
    "These are recommendations, not requirements. Improve what helps the reader; do not rewrite the whole document or add content only to raise the score.";

const LINES_FULL = 20;
const LINES_COMPACT = 8;
const IMPROVEMENTS_FULL = 12;
const IMPROVEMENTS_COMPACT = 5;

interface Flat {
    depth: number;
    line?: number;
    label: string;
    html: string;
    detail?: string;
    split: boolean;
    children: number;
    /** The map's single title node; sections and items are not roots. */
    isRoot: boolean;
    parent?: Flat;
}

function isButton(node: IPureNode): boolean {
    const payload = (node.payload ?? {}) as Record<string, unknown>;
    return Boolean(payload.more || payload.less);
}

/**
 * Nodes of the tree in reading order, without the "+N more" buttons and
 * without the empty root markmap adds above several "#" titles.
 */
function flatten(root: IPureNode): Flat[] {
    const out: Flat[] = [];
    const virtualRoot = !labelText(root.content).trim();
    const walk = (node: IPureNode, depth: number, parent?: Flat): void => {
        const payload = (node.payload ?? {}) as Record<string, unknown>;
        const children = (node.children ?? []).filter((c) => !isButton(c));
        const skip = virtualRoot && depth === 0;
        const item: Flat = {
            depth: virtualRoot ? depth - 1 : depth,
            line: nodeLine(payload),
            label: labelText(node.content),
            html: node.content,
            detail: payload.detail as string | undefined,
            split: Boolean(payload.split),
            children: children.length,
            isRoot: depth === 0 && !virtualRoot,
            parent
        };
        if (!skip) out.push(item);
        for (const child of children)
            walk(child, depth + 1, skip ? undefined : item);
    };
    walk(root, 0);
    return out;
}

const clamp = (value: number, low = 0, high = 100): number =>
    Math.max(low, Math.min(high, value));
const pct = (part: number, whole: number): number =>
    whole === 0 ? 0 : Math.round((part / whole) * 100);
const oneLine = (line: number | undefined): number | undefined =>
    line === undefined ? undefined : line + 1;

function median(values: number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
        ? sorted[mid]
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function lineList(nodes: Array<{ line?: number }>): number[] {
    return nodes
        .map((n) => oneLine(n.line))
        .filter((n): n is number => n !== undefined);
}

interface Finding {
    area: AreaName;
    /** Points of the area's 0-100 score this costs. */
    penalty: number;
    message: string;
    lines: number[];
}

const NOT_APPLICABLE = (area: AreaName, note: string): AreaResult => ({
    score: null,
    weight: AREA_WEIGHTS[area],
    metrics: {},
    note
});

function emptyEvaluation(report: QualityReport): Evaluation {
    const areas = Object.fromEntries(
        (Object.keys(AREA_WEIGHTS) as AreaName[]).map((name) => [
            name,
            NOT_APPLICABLE(name, "The Markdown has no content.")
        ])
    ) as Record<AreaName, AreaResult>;
    return {
        score: 0,
        grade: "D",
        summary: "The Markdown has no content to evaluate.",
        advisory: ADVISORY,
        areas,
        info: {
            nodes: 0,
            maxDepth: 0,
            details: 0,
            tasks: 0,
            links: 0,
            images: 0
        },
        improvements: [],
        qualityCheck: { passes: true, problems: [] },
        hints: report.hints
    };
}

export function evaluateOutline(input: EvaluateInput): Evaluation {
    const { prepared, report, source } = input;
    const nodes = flatten(prepared.root);
    const total = nodes.length;
    if (total === 0) return emptyEvaluation(report);
    const findings: Finding[] = [];
    const areas = {} as Record<AreaName, AreaResult>;
    const small = total < GATE_MIN_NODES;

    const withDetail = nodes.filter((n) => n.detail);
    const parents = nodes.filter((n) => !n.isRoot && n.children > 0);
    const parentsWithDetail = parents.filter((n) => n.detail);

    // --- details: how much of the map is explained -----------------------
    {
        const ratio = withDetail.length / total;
        const target = small ? DETAIL_TARGET_SMALL : DETAIL_TARGET;
        const parentTarget = small ? PARENT_TARGET_SMALL : PARENT_TARGET;
        const coverage = Math.min(1, ratio / target);
        const parentRatio =
            parents.length === 0
                ? ratio
                : parentsWithDetail.length / parents.length;
        const parentCoverage = Math.min(1, parentRatio / parentTarget);
        const score = Math.round(100 * (0.8 * coverage + 0.2 * parentCoverage));
        areas.details = {
            score,
            weight: AREA_WEIGHTS.details,
            metrics: {
                nodes: total,
                nodesWithDetail: withDetail.length,
                detailPercent: pct(withDetail.length, total),
                targetPercent: Math.round(target * 100),
                parentsWithDetailPercent: Math.round(parentRatio * 100)
            }
        };
        if (score < 100) {
            const missing = parents
                .filter((n) => !n.detail)
                .sort((a, b) => a.depth - b.depth);
            findings.push({
                area: "details",
                penalty: 100 - score,
                message:
                    `${withDetail.length} of ${total} nodes (${pct(withDetail.length, total)}%) have a detail; about ${Math.round(target * 100)}% reads well, ` +
                    `and ${Math.round(parentRatio * 100)}% of the nodes that have children carry one (target ${Math.round(parentTarget * 100)}%). ` +
                    'Add a detail ("  > ...") where a reader needs the why, the evidence or a number behind the label, starting with these section nodes. ' +
                    "Leave self-explanatory leaves bare.",
                lines: lineList(missing)
            });
        }
    }

    // --- detailStructure: are long details built from parts ---------------
    {
        const long = withDetail.filter(
            (n) => htmlToText(n.detail as string).length > PROSE_DETAIL
        );
        const structured = long.filter((n) => isStructured(n.detail as string));
        const prose = long.filter((n) => !isStructured(n.detail as string));
        if (withDetail.length === 0) {
            areas.detailStructure = NOT_APPLICABLE(
                "detailStructure",
                "No details to judge; see the details area."
            );
        } else {
            const score =
                long.length === 0
                    ? 100
                    : Math.round((100 * structured.length) / long.length);
            areas.detailStructure = {
                score,
                weight: AREA_WEIGHTS.detailStructure,
                metrics: {
                    details: withDetail.length,
                    longDetails: long.length,
                    structured: structured.length,
                    paragraphs: prose.length
                }
            };
            if (prose.length > 0) {
                findings.push({
                    area: "detailStructure",
                    penalty: 100 - score,
                    message:
                        `${prose.length} of ${long.length} details over ${PROSE_DETAIL} characters are paragraphs. ` +
                        "Give each the parts it has: a list of 2+ items, a table, a code block, or 2+ bold labels (**Role**: ..., **Basis**: ...). " +
                        "Do not pad a single fact to look structured.",
                    lines: lineList(prose)
                });
            }
        }
    }

    // --- labels: short phrases, no explanations inside --------------------
    {
        const body = nodes;
        const heavy = body.filter((n) => isHeavy(n.label));
        const longish = body.filter(
            (n) => !isHeavy(n.label) && n.label.length > LONG_LABEL
        );
        let duplicateSiblings = 0;
        const duplicates: Flat[] = [];
        const seen = new Map<Flat | undefined, Set<string>>();
        for (const node of nodes) {
            const key = node.label.trim().toLowerCase();
            if (!key) continue;
            const set = seen.get(node.parent) ?? new Set<string>();
            if (set.has(key)) {
                duplicateSiblings += 1;
                duplicates.push(node);
            }
            set.add(key);
            seen.set(node.parent, set);
        }
        const heavyPenalty = Math.min(100, (heavy.length / body.length) * 300);
        const longPenalty = Math.min(30, (longish.length / body.length) * 60);
        const duplicatePenalty = Math.min(20, duplicateSiblings * 5);
        const score = Math.round(
            clamp(100 - heavyPenalty - longPenalty - duplicatePenalty)
        );
        areas.labels = {
            score,
            weight: AREA_WEIGHTS.labels,
            metrics: {
                medianLength: median(body.map((n) => n.label.length)),
                heavyLabels: heavy.length,
                longLabels: longish.length,
                duplicateSiblings
            }
        };
        if (heavy.length > 0) {
            findings.push({
                area: "labels",
                penalty: heavyPenalty,
                message:
                    `${heavy.length} label(s) carry an explanation ("label — explanation", or over 80 characters). ` +
                    "Keep the short phrase as the label and move the rest into a detail.",
                lines: lineList(heavy)
            });
        }
        if (longish.length > 0) {
            findings.push({
                area: "labels",
                penalty: longPenalty,
                message: `${longish.length} label(s) are over ${LONG_LABEL} characters; a phrase of about 20-40 characters scans better.`,
                lines: lineList(longish)
            });
        }
        if (duplicateSiblings > 0) {
            findings.push({
                area: "labels",
                penalty: duplicatePenalty,
                message: `${duplicateSiblings} node(s) repeat a sibling's label under the same parent; merge them or tell them apart.`,
                lines: lineList(duplicates)
            });
        }
    }

    // --- shape: depth and branching --------------------------------------
    const maxDepth = Math.max(...nodes.map((n) => n.depth));
    {
        if (total < SHAPE_MIN_NODES) {
            areas.shape = NOT_APPLICABLE(
                "shape",
                `Fewer than ${SHAPE_MIN_NODES} nodes; shape is not judged.`
            );
        } else {
            const depthScore =
                maxDepth <= 1
                    ? 30
                    : maxDepth === 2
                      ? 70
                      : maxDepth <= 6
                        ? 100
                        : Math.max(40, 100 - 15 * (maxDepth - 6));
            const inner = parents;
            const wide = nodes.filter((n) => n.children > WIDE_PARENT);
            const chains = inner.filter((n) => n.children === 1);
            const wideShare = inner.length ? wide.length / inner.length : 0;
            const chainShare = inner.length ? chains.length / inner.length : 0;
            const widePenalty = Math.min(50, wideShare * 100);
            const chainPenalty = Math.min(40, chainShare * 80);
            const branchScore = Math.round(
                clamp(100 - widePenalty - chainPenalty)
            );
            const score = Math.round(0.5 * depthScore + 0.5 * branchScore);
            areas.shape = {
                score,
                weight: AREA_WEIGHTS.shape,
                metrics: {
                    maxDepth,
                    maxChildren: Math.max(...nodes.map((n) => n.children)),
                    avgChildren: inner.length
                        ? Math.round(
                              (inner.reduce((s, n) => s + n.children, 0) /
                                  inner.length) *
                                  10
                          ) / 10
                        : 0,
                    wideParents: wide.length,
                    singleChildParents: chains.length
                }
            };
            if (depthScore < 100) {
                findings.push({
                    area: "shape",
                    penalty: (100 - depthScore) / 2,
                    message:
                        maxDepth <= 2
                            ? `The map is ${maxDepth} level(s) deep. Group related items under section nodes so it has 3-5 levels.`
                            : `The map is ${maxDepth} levels deep; beyond 6 levels it is hard to read. Flatten or split the deepest branches.`,
                    lines: []
                });
            }
            if (wide.length > 0) {
                findings.push({
                    area: "shape",
                    penalty: widePenalty / 2,
                    message: `${wide.length} node(s) have more than ${WIDE_PARENT} children (the page folds the extras behind "+N more"). Group them under intermediate nodes.`,
                    lines: lineList(wide)
                });
            }
            if (chains.length > 0) {
                findings.push({
                    area: "shape",
                    penalty: chainPenalty / 2,
                    message: `${chains.length} node(s) have a single child, which adds a level without grouping anything. Merge the pair or add siblings.`,
                    lines: lineList(chains)
                });
            }
        }
    }

    // --- header: title and description -----------------------------------
    {
        const meta = prepared.frontmatter;
        const title = Boolean(meta?.title);
        const description = Boolean(meta?.description);
        if (total < HEADER_MIN_NODES) {
            areas.header = NOT_APPLICABLE(
                "header",
                `Fewer than ${HEADER_MIN_NODES} nodes; a header is optional.`
            );
        } else {
            const score =
                title && description ? 100 : title || description ? 60 : 0;
            areas.header = {
                score,
                weight: AREA_WEIGHTS.header,
                metrics: {
                    title: title ? "yes" : "no",
                    description: description ? "yes" : "no"
                }
            };
            if (score < 100) {
                findings.push({
                    area: "header",
                    penalty: 100 - score,
                    message: `Front matter has no ${[!title && "title", !description && "description"].filter(Boolean).join(" or ")}. Add "title:" and "description:" between --- lines at the top to show a header and name the page.`,
                    lines: []
                });
            }
        }
    }

    // --- hygiene: nothing lost, nothing broken ---------------------------
    {
        const lost = prepared.lost;
        const dropped = findDroppedParagraphs(source);
        const bareUrls = nodes.filter(
            (n) => BARE_URL.test(n.label) && !/<a\s/i.test(n.html)
        );
        const empty = nodes.filter(
            (n) => !n.isRoot && !n.label.trim() && !/<img\b/i.test(n.html)
        );
        const noAlt = prepared.warnings.filter((w) =>
            w.startsWith("Image without alt")
        );
        const stale = staleDateHint(
            prepared.frontmatter?.date,
            input.today ?? new Date()
        );
        const parts: Finding[] = [];
        const add = (finding: Finding | false): void => {
            if (finding) parts.push(finding);
        };
        add(
            lost.length > 0 && {
                area: "hygiene",
                penalty: Math.min(60, lost.length * 15),
                message:
                    `${lost.length} block(s) (list, table, code or image) are not in the map: markmap keeps either a heading's sub-headings or its own block, and drops anything before the first heading. ` +
                    'Move each under a "- item" or a sub-heading of its own.',
                lines: lost.map((b) => b.line + 1)
            }
        );
        add(
            dropped.length > 0 && {
                area: "hygiene",
                penalty: Math.min(40, dropped.length * 10),
                message:
                    `${dropped.length} paragraph(s) sit outside a heading or list item and are dropped or swallow the list around them. ` +
                    'Put the text in a list item ("- text") or in a node detail ("  > text").',
                lines: dropped.map((n) => n + 1)
            }
        );
        add(
            bareUrls.length > 0 && {
                area: "hygiene",
                penalty: Math.min(20, bareUrls.length * 5),
                message: `${bareUrls.length} label(s) contain a bare URL; write [text](url) so it becomes a link.`,
                lines: lineList(bareUrls)
            }
        );
        add(
            empty.length > 0 && {
                area: "hygiene",
                penalty: Math.min(30, empty.length * 10),
                message: `${empty.length} node(s) have an empty label.`,
                lines: lineList(empty)
            }
        );
        add(
            noAlt.length > 0 && {
                area: "hygiene",
                penalty: Math.min(15, noAlt.length * 3),
                message: `${noAlt.length} image(s) have no alt text; the alt text becomes the caption.`,
                lines: []
            }
        );
        add(
            Boolean(stale) && {
                area: "hygiene",
                penalty: 5,
                message: stale as string,
                lines: []
            }
        );
        const penalty = parts.reduce((sum, p) => sum + p.penalty, 0);
        areas.hygiene = {
            score: Math.round(clamp(100 - penalty)),
            weight: AREA_WEIGHTS.hygiene,
            metrics: {
                lostBlocks: lost.length,
                droppedParagraphs: dropped.length,
                bareUrls: bareUrls.length,
                emptyNodes: empty.length,
                imagesWithoutAlt: noAlt.length
            }
        };
        findings.push(...parts);
    }

    // --- overall ----------------------------------------------------------
    const applicable = (Object.keys(areas) as AreaName[]).filter(
        (name) => areas[name].score !== null
    );
    const weightSum = applicable.reduce((s, n) => s + areas[n].weight, 0);
    const score = Math.round(
        applicable.reduce(
            (s, n) => s + (areas[n].score as number) * areas[n].weight,
            0
        ) / weightSum
    );
    const grade: Grade =
        score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D";

    const improvements: Improvement[] = findings
        .map((f) => ({
            area: f.area,
            gain:
                Math.round(
                    ((f.penalty * AREA_WEIGHTS[f.area]) / weightSum) * 10
                ) / 10,
            message: f.message,
            lines: f.lines.slice(0, LINES_FULL),
            totalLines: f.lines.length
        }))
        .filter((i) => i.gain >= 0.5)
        .sort((a, b) => b.gain - a.gain);

    const weakest = [...applicable].sort(
        (a, b) => (areas[a].score as number) - (areas[b].score as number)
    )[0];
    const summary =
        improvements.length === 0
            ? `Grade ${grade} (${score}/100). Nothing to improve.`
            : `Grade ${grade} (${score}/100). Weakest area: ${weakest} (${areas[weakest].score}/100). Biggest gain: ${improvements[0].message.split(/(?<=[.!?])\s/)[0]}`;

    const links = nodes.filter(
        (n) => /<a\s/i.test(n.html) || /<a\s/i.test(n.detail ?? "")
    ).length;
    const images = nodes.filter(
        (n) => /<img\b/i.test(n.html) || /<img\b/i.test(n.detail ?? "")
    ).length;
    const tasks = report.stats.tasks;
    const pass = report.problems.length === 0;

    return {
        score,
        grade,
        summary,
        advisory: ADVISORY,
        areas,
        info: {
            nodes: total,
            maxDepth,
            details: report.stats.details,
            tasks,
            links,
            images
        },
        improvements,
        qualityCheck: {
            passes: pass,
            problems: report.problems.map((p) => ({
                code: p.code,
                count: p.offendersTotal || 1
            }))
        },
        hints: report.hints
    };
}

/** Turns an evaluation into JSON of a size fit for a tool response. */
export function formatEvaluation(
    evaluation: Evaluation,
    detail: "full" | "compact"
): Record<string, unknown> {
    if (detail === "full") {
        return {
            ...evaluation,
            improvements: evaluation.improvements.slice(0, IMPROVEMENTS_FULL)
        };
    }
    const scores = Object.fromEntries(
        Object.entries(evaluation.areas).map(([name, area]) => [
            name,
            area.score
        ])
    );
    return {
        score: evaluation.score,
        grade: evaluation.grade,
        advisory: evaluation.advisory,
        areaScores: scores,
        stats: {
            ...evaluation.info,
            ...flatMetrics(evaluation.areas)
        },
        improvements: evaluation.improvements
            .slice(0, IMPROVEMENTS_COMPACT)
            .map((i) => ({
                area: i.area,
                gain: i.gain,
                message: i.message,
                lines: i.lines.slice(0, LINES_COMPACT),
                totalLines: i.totalLines
            })),
        more: "Call evaluate_markdown with this Markdown for every area's metrics and the complete list of improvements."
    };
}

function flatMetrics(
    areas: Record<AreaName, AreaResult>
): Record<string, number | string> {
    const keep: Array<[AreaName, string[]]> = [
        ["details", ["detailPercent", "parentsWithDetailPercent"]],
        ["detailStructure", ["longDetails", "paragraphs"]],
        ["labels", ["medianLength", "heavyLabels"]],
        ["shape", ["maxChildren", "avgChildren"]],
        ["hygiene", ["lostBlocks", "droppedParagraphs"]]
    ];
    const out: Record<string, number | string> = {};
    for (const [area, keys] of keep) {
        for (const key of keys) {
            const value = areas[area].metrics[key];
            if (value !== undefined) out[key] = value;
        }
    }
    return out;
}

export interface EvaluateMarkdownOptions {
    /** Repair common mistakes the way a conversion would (default true). */
    autoFix?: boolean;
    today?: Date;
}

/** Evaluates Markdown text; this is what the evaluate_markdown tool runs. */
export function evaluateMarkdown(
    content: string,
    options: EvaluateMarkdownOptions = {}
): Evaluation {
    const transformer = new Transformer([...builtInPlugins]);
    installOwnBlockRescue(transformer.md as unknown as MarkdownEngine);
    const prepared = prepareOutline(transformer, content, {
        autoFix: options.autoFix ?? true
    });
    const report = qualityOf(prepared, content, options.today);
    return evaluateOutline({
        prepared,
        report,
        source: content,
        today: options.today
    });
}

export async function evaluateMarkdownFile(
    path: string,
    options: EvaluateMarkdownOptions = {}
): Promise<Evaluation> {
    return evaluateMarkdown(await fs.readFile(path, "utf8"), options);
}
