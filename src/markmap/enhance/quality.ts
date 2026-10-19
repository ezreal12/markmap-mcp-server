import type { IPureNode } from "markmap-common";

import { htmlToText } from "./text.js";

/**
 * Checks how well a Markdown outline uses what the enhanced template offers.
 * Agents tend to hand over a report written for reading, with every fact
 * inside a node label and no details. The check finds that and tells the
 * agent exactly what to rewrite; it never prescribes the structure of a
 * detail, only that one is chosen to fit its content.
 */

export type QualityMode = "enforce" | "warn" | "off";

/** Maps smaller than this are not checked: a short outline needs no details. */
export const GATE_MIN_NODES = 20;
const LONG_LABEL = 80;
const LONG_DESCRIPTION = 50;
const PROSE_DETAIL = 60;
// Every round trip resubmits the whole map, so show enough offenders to fix them all at once.
const MAX_EXAMPLES = 12;
const EXAMPLE_LENGTH = 110;

export interface QualityStats {
    nodes: number;
    details: number;
    /** Details that contain a list, table, code block or labelled lines. */
    structuredDetails: number;
    /** Long details written as plain paragraphs. */
    proseDetails: number;
    /** Labels that carry an explanation instead of a short phrase. */
    heavyLabels: number;
    tasks: number;
    links: number;
    images: number;
}

export interface QualityProblem {
    code: "no-details" | "heavy-labels" | "prose-details";
    message: string;
    examples: string[];
}

export interface QualityReport {
    stats: QualityStats;
    /** Blocking problems (only reported for maps of GATE_MIN_NODES or more). */
    problems: QualityProblem[];
    /** Advisory suggestions that never block. */
    hints: string[];
}

export class QualityCheckError extends Error {
    constructor(public readonly report: QualityReport) {
        super(
            `Mind map rejected: ${report.problems.map((p) => p.code).join(", ")}`
        );
        this.name = "QualityCheckError";
    }
}

const BADGE_SPAN = /<span class="mme-[^"]*"[^>]*>[\s\S]*?<\/span>/g;
const STRUCTURE_TAG = /<(ul|ol|table|pre|dl)\b/i;
const STRONG_TAG = /<strong\b/gi;
const DASH_SPLIT = /\s[—–]\s/;
const ACTION_TITLE =
    /(후속|다음\s*단계|할\s*일|작업\s*후보|액션|체크리스트|to-?do|next\s+steps?|action\s+items?|follow-?ups?|roadmap|checklist)/i;
const ACTION_MIN_ITEMS = 3;

function labelText(content: string): string {
    return htmlToText(content.replace(BADGE_SPAN, ""));
}

function isStructured(detailHtml: string): boolean {
    if (STRUCTURE_TAG.test(detailHtml)) return true;
    // "**Role**: ... **Basis**: ..." lines are labelled records too.
    return (detailHtml.match(STRONG_TAG) ?? []).length >= 2;
}

function isHeavy(label: string): boolean {
    if (label.length > LONG_LABEL) return true;
    const parts = label.split(DASH_SPLIT);
    return (
        parts.length > 1 && parts.slice(1).join(" ").length > LONG_DESCRIPTION
    );
}

function shorten(text: string): string {
    return text.length > EXAMPLE_LENGTH
        ? `${text.slice(0, EXAMPLE_LENGTH)}…`
        : text;
}

export function analyzeQuality(
    root: IPureNode,
    options: { hasHeader?: boolean } = {}
): QualityReport {
    const stats: QualityStats = {
        nodes: 0,
        details: 0,
        structuredDetails: 0,
        proseDetails: 0,
        heavyLabels: 0,
        tasks: 0,
        links: 0,
        images: 0
    };
    const heavy: string[] = [];
    const prose: string[] = [];
    let bareUrls = 0;
    const actionSections: string[] = [];

    const walk = (node: IPureNode): void => {
        const payload = (node.payload ?? {}) as Record<string, unknown>;
        if (!payload.more && !payload.less) {
            stats.nodes += 1;
            const label = labelText(node.content);
            if (isHeavy(label)) {
                stats.heavyLabels += 1;
                heavy.push(label);
            }
            if (payload.task) stats.tasks += 1;
            if (
                ACTION_TITLE.test(label) &&
                (node.children ?? []).filter(
                    (c) => !(c.payload as Record<string, unknown>)?.more
                ).length >= ACTION_MIN_ITEMS
            ) {
                actionSections.push(shorten(label));
            }
            if (/<a\s/i.test(node.content)) stats.links += 1;
            if (/<img\b/i.test(node.content)) stats.images += 1;
            if (/https?:\/\//.test(label) && !/<a\s/i.test(node.content)) {
                bareUrls += 1;
            }

            const detail = payload.detail as string | undefined;
            if (detail) {
                stats.details += 1;
                if (/<a\s/i.test(detail)) stats.links += 1;
                if (/<img\b/i.test(detail)) stats.images += 1;
                if (isStructured(detail)) {
                    stats.structuredDetails += 1;
                } else if (htmlToText(detail).length > PROSE_DETAIL) {
                    stats.proseDetails += 1;
                    prose.push(
                        `${shorten(label)} → ${shorten(htmlToText(detail))}`
                    );
                }
            }
        }
        for (const child of node.children ?? []) walk(child);
    };
    walk(root);

    const problems: QualityProblem[] = [];
    if (stats.nodes >= GATE_MIN_NODES) {
        if (stats.details === 0) {
            problems.push({
                code: "no-details",
                message:
                    `The map has ${stats.nodes} nodes and no node details. ` +
                    "Details (an indented '> ' quote under a node) are the main way to explain a node without crowding the map.",
                examples: []
            });
        }
        const allowedHeavy = Math.max(3, Math.floor(stats.nodes * 0.1));
        if (stats.heavyLabels > allowedHeavy) {
            problems.push({
                code: "heavy-labels",
                message:
                    `${stats.heavyLabels} of ${stats.nodes} labels carry an explanation ` +
                    `(longer than ${LONG_LABEL} characters, or '<label> — <explanation>' with an explanation over ${LONG_DESCRIPTION} characters); ` +
                    `at most ${allowedHeavy} are tolerated.`,
                examples: heavy.slice(0, MAX_EXAMPLES).map(shorten)
            });
        }
        if (stats.proseDetails > 0) {
            problems.push({
                code: "prose-details",
                message:
                    `${stats.proseDetails} detail(s) are plain paragraphs. ` +
                    "Each detail must be organised into a structure that fits its content.",
                examples: prose.slice(0, MAX_EXAMPLES)
            });
        }
    }

    const hints: string[] = [];
    if (stats.nodes >= 10 && !options.hasHeader) {
        hints.push(
            "Add front matter 'title:' and 'description:' to show a header and name the page."
        );
    }
    if (bareUrls > 0) {
        hints.push(
            `${bareUrls} label(s) contain a bare URL; write [text](url) so it becomes a link.`
        );
    }
    if (stats.tasks === 0 && actionSections.length > 0) {
        hints.push(
            `The map has no checkboxes, but ${actionSections.length} section(s) look like action lists (${actionSections.slice(0, 3).join("; ")}). Mark actionable items "- [ ]" (open) or "- [x]" (done) so progress and the open-tasks filter work.`
        );
    }
    return { stats, problems, hints };
}

/** Message returned to the agent when a map is rejected. */
export function describeRejection(
    report: QualityReport
): Record<string, unknown> {
    return {
        error: "quality_check_failed",
        message:
            "The mind map was NOT created because the Markdown does not use node details well (see problems). " +
            "Rewrite the Markdown as described in how_to_fix and call markdown_to_mindmap again.",
        stats: report.stats,
        problems: report.problems,
        hints: report.hints,
        how_to_fix: [
            "Keep every label a short phrase (about 60 characters or less).",
            "Move explanations, evidence, numbers, rationale and file:line references out of the label into a detail: an indented '> ' quote directly under the node. Nothing is lost; it moves.",
            "Design each detail's structure to fit its content instead of writing a paragraph: for example a table for attributes or comparisons, labelled lines for role / basis / impact, a numbered list for steps, a code block for code. These shapes are illustrations; choose or combine whatever reads best.",
            "This applies even when the user asked to include everything: include everything, but as label plus structured detail.",
            "Pass the full corrected Markdown inline as `markdown` in your next call. Do not write it to a file first (file writes outside the project may be blocked), and do not resubmit the same text."
        ],
        example:
            "- Short label\n" +
            "  > | Item | Value |\n" +
            "  > |---|---|\n" +
            "  > | Role | … |\n" +
            "  >\n" +
            "  > - **Basis**: `path/file.ts:12`\n" +
            "  > - **Impact**: …\n" +
            "- Another label\n" +
            "  > **Role**: …\n" +
            "  >\n" +
            "  > 1. step one\n" +
            "  > 2. step two",
        override:
            "Only if the user explicitly asked for a plain conversion without details, call again with skipQualityCheck: true."
    };
}
