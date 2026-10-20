import type { IPureNode } from "markmap-common";

import type { LostBlock } from "./blocks.js";
import type { MovedLabel } from "./labels.js";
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
export const PROSE_DETAIL = 100;
// Every round trip resubmits the whole map, so list enough offenders to fix them all at once.
const MAX_OFFENDERS = 60;
const OFFENDER_LENGTH = 140;

export interface QualityStats {
    nodes: number;
    details: number;
    /** Details made of at least two parts: a 2+ item list, table, code block or 2+ bold labels. */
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
    /**
     * One entry per offending node, "L<line> | <label> [▸ <detail as written>]".
     * Lines are 1-based in the Markdown that was checked (front matter included).
     */
    offenders: string[];
    offendersTotal: number;
    /** Lines of the offenders that did not fit in `offenders`. */
    moreLines: number[];
}

/** The rules the check applies, stated for the agent that has to satisfy them. */
export const QUALITY_RULES = {
    label: `A label passes if it has at most ${LONG_LABEL} characters and is not "<label> — <explanation>" with an explanation over ${LONG_DESCRIPTION} characters.`,
    detail:
        `A detail passes if its text has at most ${PROSE_DETAIL} characters, or it is made of at least two parts: ` +
        'a bullet or numbered list with 2+ items, a table, a code block, or 2+ bold labels ("> **Role**: ..." lines). ' +
        `Text over ${PROSE_DETAIL} characters that is one sentence, one labelled line or a one-item list is a paragraph and is listed.`
} as const;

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
export const DASH_SPLIT = /\s[—–]\s/;
// A bold label opens a paragraph or a line: <p><strong>Role</strong>: ...
// (also "Role:" inside the bold). The label text is measured after decoding
// entities: Korean and other non-ASCII text is serialised as &#x...; per character.
const BOLD_LABEL =
    /(?:<p>|\n|<br\s*\/?>)\s*<strong>([\s\S]*?)<\/strong>(\s*[:：])?/g;
const BOLD_LABEL_FIRST = /^\s*<p>\s*<strong>([\s\S]*?)<\/strong>(\s*[:：])?/;
const LABEL_MAX = 40;
const ACTION_TITLE =
    /(후속|다음\s*단계|할\s*일|작업\s*후보|액션|체크리스트|to-?do|next\s+steps?|action\s+items?|follow-?ups?|roadmap|checklist)/i;
const ACTION_MIN_ITEMS = 3;

export function labelText(content: string): string {
    return htmlToText(content.replace(BADGE_SPAN, ""));
}

/** A detail is structured when it has at least two parts, or is code or a table. */
export function isStructured(detailHtml: string): boolean {
    if (/<(table|pre|dl)\b/i.test(detailHtml)) return true;
    // A list of one item is a sentence with a bullet in front of it.
    if ((detailHtml.match(/<li\b/gi) ?? []).length >= 2) return true;
    // "**Role**: ... **Basis**: ..." lines; bold words inside a sentence do not count.
    return countLabels(detailHtml) >= 2;
}

function isLabel(inner: string, colonAfter: string | undefined): boolean {
    const text = htmlToText(inner).trim();
    if (!text || text.length > LABEL_MAX) return false;
    return Boolean(colonAfter) || /[:：]$/.test(text);
}

function countLabels(detailHtml: string): number {
    let count = 0;
    for (const match of detailHtml.matchAll(BOLD_LABEL)) {
        if (isLabel(match[1], match[2])) count += 1;
    }
    return count;
}

function startsWithLabel(detailHtml: string): boolean {
    const match = BOLD_LABEL_FIRST.exec(detailHtml);
    return Boolean(match) && isLabel(match![1], match![2]);
}

export function isHeavy(label: string): boolean {
    if (label.length > LONG_LABEL) return true;
    const parts = label.split(DASH_SPLIT);
    return (
        parts.length > 1 && parts.slice(1).join(" ").length > LONG_DESCRIPTION
    );
}

function shorten(text: string): string {
    return text.length > OFFENDER_LENGTH
        ? `${text.slice(0, OFFENDER_LENGTH)}…`
        : text;
}

export function nodeLine(payload: Record<string, unknown>): number | undefined {
    const start = Number(String(payload.lines ?? "").split(",")[0]);
    return Number.isFinite(start) ? start : undefined;
}

/** The quote that follows the node's first line, as the author wrote it. */
function rawDetail(
    lines: string[] | undefined,
    start: number | undefined
): string | undefined {
    if (!lines || start === undefined) return undefined;
    let i = start + 1;
    while (i < lines.length && lines[i].trim() === "") i++;
    const quote: string[] = [];
    for (; i < lines.length && /^\s*>/.test(lines[i]); i++) {
        quote.push(lines[i].replace(/^\s*> ?/, "").trim());
    }
    const text = quote.filter(Boolean).join(" ⏎ ");
    return text || undefined;
}

function offenderEntry(
    start: number | undefined,
    label: string,
    tail: string | undefined,
    why: string
): string {
    const where = start === undefined ? "" : `L${start + 1} | `;
    return `${where}${shorten(label)}${tail ? ` ▸ ${shorten(tail)}` : ""} [${why}]`;
}

/** Why a label is heavy, and what to keep of it. */
function heavyWhy(label: string): string {
    const parts = label.split(DASH_SPLIT);
    const size =
        label.length > LONG_LABEL
            ? `label ${label.length} chars > ${LONG_LABEL}`
            : `explanation ${parts.slice(1).join(" ").length} chars > ${LONG_DESCRIPTION}`;
    return parts.length > 1
        ? `${size}; keep "${shorten(parts[0])}", move the rest to a detail`
        : `${size}; shorten, move the rest to a detail`;
}

/** A table whose header and delimiter row disagree is not parsed as a table. */
function brokenTable(raw: string | undefined): boolean {
    return (
        raw !== undefined &&
        /(^|⏎ )\|.*\|/.test(raw) &&
        /\|\s*:?-{2,}/.test(raw)
    );
}

/** Why a detail counts as a paragraph, measured on its full text. */
function proseWhy(detailHtml: string, raw?: string): string {
    const length = htmlToText(detailHtml).length;
    if (brokenTable(raw)) {
        return `looks like a table that did not parse: the |---| row needs as many columns as the header row; ${length} chars > ${PROSE_DETAIL}`;
    }
    if ((detailHtml.match(/<li\b/gi) ?? []).length === 1) {
        return `list of one item, ${length} chars > ${PROSE_DETAIL}; needs 2+ items`;
    }
    if (startsWithLabel(detailHtml)) {
        return `one labelled line, ${length} chars > ${PROSE_DETAIL}; needs 2+ labels or items`;
    }
    return `paragraph ${length} chars > ${PROSE_DETAIL}`;
}

const LIST_MARKER = /^\s{0,3}(?:[-*+]|\d{1,9}[.)])\s/;

/**
 * markmap keeps headings and list items; a paragraph outside both (an image
 * line under the title, a sentence after a heading) is dropped without a word.
 * Returns the 0-based lines where such paragraphs start.
 */
export function findDroppedParagraphs(source: string): number[] {
    const lines = source.split(/\r?\n/);
    let start = 0;
    if (/^---\s*$/.test(lines[0] ?? "")) {
        const end = lines.findIndex(
            (l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l)
        );
        if (end > 0) start = end + 1;
    }
    const dropped: number[] = [];
    let inFence = false;
    let previous: "blank" | "block" | "list" | "text" = "blank";
    for (let i = start; i < lines.length; i++) {
        const line = lines[i];
        if (/^\s*(```|~~~)/.test(line)) {
            inFence = !inFence;
            previous = "block";
            continue;
        }
        if (inFence) continue;
        if (line.trim() === "") {
            previous = "blank";
            continue;
        }
        const indented = /^\s{2,}\S/.test(line);
        if (/^\s{0,3}!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) {
            // an image on its own line is a node of its own (see findLostBlocks)
            previous = "block";
        } else if (LIST_MARKER.test(line)) {
            previous = "list";
        } else if (/^\s{0,3}(#{1,6}\s|>|\||<|[-*_]{3,}\s*$)/.test(line)) {
            previous = "block";
        } else if (indented) {
            // continuation or nested content of a list item; indented code after a blank is rare here
            previous = previous === "blank" ? "block" : previous;
        } else if (previous === "list" || previous === "text") {
            // lazy continuation of the paragraph or item above
            previous = previous === "list" ? "list" : "text";
        } else {
            dropped.push(i);
            previous = "text";
        }
    }
    return dropped;
}

export { findLostBlocks } from "./blocks.js";

export function analyzeQuality(
    root: IPureNode,
    options: {
        hasHeader?: boolean;
        /** The Markdown the tree came from; lets offenders show line numbers and the original text. */
        source?: string;
        /** The front matter `date`, to compare with today's date. */
        metaDate?: unknown;
        /** Injected by tests; defaults to now. */
        today?: Date;
        /** Labels whose explanation was moved into the detail before checking. */
        moved?: MovedLabel[];
        /** 0-based lines of "- > text" items that were attached to their parent as its detail. */
        attached?: number[];
        /** Blocks the renderer drops because their heading also has sub-headings. */
        lost?: LostBlock[];
    } = {}
): QualityReport {
    const sourceLines = options.source?.split(/\r?\n/);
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
    const heavy: Array<{ line?: number; entry: string }> = [];
    const prose: Array<{ line?: number; entry: string }> = [];
    let bareUrls = 0;
    let doneTasks = 0;
    const movedProse: number[] = [];
    const actionSections: string[] = [];

    const walk = (node: IPureNode): void => {
        const payload = (node.payload ?? {}) as Record<string, unknown>;
        if (!payload.more && !payload.less) {
            stats.nodes += 1;
            const label = labelText(node.content);
            const line = nodeLine(payload);
            if (isHeavy(label)) {
                stats.heavyLabels += 1;
                heavy.push({
                    line,
                    entry: offenderEntry(
                        line,
                        label,
                        undefined,
                        heavyWhy(label)
                    )
                });
            }
            if (payload.task) {
                stats.tasks += 1;
                if (payload.task === "done") doneTasks += 1;
            }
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
                    if (payload.split) {
                        // The author wrote this as part of the label; it is advice, not a rejection.
                        movedProse.push(line === undefined ? -1 : line + 1);
                    } else {
                        stats.proseDetails += 1;
                        prose.push({
                            line,
                            entry: offenderEntry(
                                line,
                                label,
                                rawDetail(sourceLines, line) ??
                                    htmlToText(detail),
                                proseWhy(detail, rawDetail(sourceLines, line))
                            )
                        });
                    }
                }
            }
        }
        for (const child of node.children ?? []) walk(child);
    };
    walk(root);

    const problems: QualityProblem[] = [];
    const listed = (
        found: Array<{ line?: number; entry: string }>
    ): Pick<QualityProblem, "offenders" | "offendersTotal" | "moreLines"> => {
        // End of the file first: editing from the bottom up keeps the line
        // numbers (and line hashes) of the offenders still to fix valid.
        const ordered = [...found].sort(
            (a, b) => (b.line ?? -1) - (a.line ?? -1)
        );
        return {
            offenders: ordered.slice(0, MAX_OFFENDERS).map((f) => f.entry),
            offendersTotal: ordered.length,
            moreLines: ordered
                .slice(MAX_OFFENDERS)
                .map((f) => (f.line === undefined ? -1 : f.line + 1))
                .filter((n) => n > 0)
        };
    };
    if (stats.nodes >= GATE_MIN_NODES) {
        if (stats.details === 0) {
            problems.push({
                code: "no-details",
                message:
                    `The map has ${stats.nodes} nodes and no node details. ` +
                    "Details (an indented '> ' quote under a node) are the main way to explain a node without crowding the map.",
                offenders: [],
                offendersTotal: 0,
                moreLines: []
            });
        }
        const allowedHeavy = Math.max(3, Math.floor(stats.nodes * 0.1));
        if (stats.heavyLabels > allowedHeavy) {
            problems.push({
                code: "heavy-labels",
                message:
                    `${stats.heavyLabels} of ${stats.nodes} labels carry an explanation; at most ${allowedHeavy} are tolerated. ` +
                    `Rule: ${QUALITY_RULES.label}`,
                ...listed(heavy)
            });
        }
        if (stats.proseDetails > 0) {
            problems.push({
                code: "prose-details",
                message:
                    `${stats.proseDetails} detail(s) are plain paragraphs. ` +
                    `Rule: ${QUALITY_RULES.detail}`,
                ...listed(prose)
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
    if (stats.tasks >= 10 && stats.tasks / stats.nodes >= 0.3) {
        hints.push(
            `${stats.tasks} of ${stats.nodes} nodes are checkboxes (${doneTasks} done). A checkbox is a work item whose status changes; ` +
                "facts, files and descriptions belong in plain items. If the content has no work items, leave checkboxes out instead of inventing them."
        );
    }
    if (stats.tasks === 0 && actionSections.length > 0) {
        hints.push(
            `The map has no checkboxes, but ${actionSections.length} section(s) look like action lists (${actionSections.slice(0, 3).join("; ")}). Mark actionable items "- [ ]" (open) or "- [x]" (done) so progress and the open-tasks filter work.`
        );
    }
    if (options.source) {
        const dropped = findDroppedParagraphs(options.source);
        if (dropped.length > 0) {
            const where = dropped
                .slice(0, 8)
                .map((line) => `L${line + 1}`)
                .join(", ");
            hints.push(
                `${dropped.length} paragraph(s) outside a heading or list item (${where}${dropped.length > 8 ? ", …" : ""}): ` +
                    'markmap drops them, or lets them swallow the list around them, without any error. Put the text or image in a list item ("- ![alt](src)") or in a node detail ("  > ...").'
            );
        }
    }
    const lost = options.lost ?? [];
    if (lost.length > 0) {
        const where = lost
            .slice(0, 6)
            .map(
                (b) =>
                    `L${b.line + 1} (${b.kind}${b.heading ? ` under "${htmlToText(b.heading).slice(0, 30)}"` : " before the first heading"})`
            )
            .join(", ");
        hints.unshift(
            `${lost.length} block(s) are NOT in the map: ${where}${lost.length > 6 ? ", …" : ""}. ` +
                "markmap keeps either a heading's sub-headings or its own list, table, code block or image, never both, and drops anything before the first heading. " +
                'Move them under a "- item" or a sub-heading of their own.'
        );
    }
    const attached = options.attached ?? [];
    if (attached.length > 0) {
        hints.unshift(
            `${attached.length} list item(s) written as "- > text" (a quote inside a list item) were attached to their parent node as its detail (${attached
                .slice(0, 8)
                .map((n) => `L${n + 1}`)
                .join(", ")}${attached.length > 8 ? ", …" : ""}). ` +
                'A detail is a quote on its own line, indented under its node: "  > text", without a "- " in front.'
        );
    }
    const moved = options.moved ?? [];
    if (moved.length > 0) {
        const where = moved
            .slice(0, 8)
            .map((m) => (m.line === undefined ? m.label : `L${m.line + 1}`))
            .join(", ");
        hints.unshift(
            `${moved.length} long label(s) written as "label — explanation" (or "label: explanation", "label (…)") were split: the label stays short and the explanation became the node's detail (${where}${moved.length > 8 ? ", …" : ""}). ` +
                'Next time write "- label" with the explanation under it as "  > ...". A moved explanation over 100 characters still needs a structure.'
        );
    }
    const advice = movedProse.filter((n) => n > 0);
    if (advice.length > 0) {
        hints.push(
            `${advice.length} moved explanation(s) are plain paragraphs over ${PROSE_DETAIL} characters (${advice
                .slice(0, 8)
                .map((n) => `L${n}`)
                .join(", ")}${advice.length > 8 ? ", …" : ""}). ` +
                'They are not blocking. To structure one, keep it as the node\'s detail ("  > ...") and write it as a list of 2+ items, a table or labelled lines; do not turn it into child nodes.'
        );
    }
    const dateHint = staleDateHint(
        options.metaDate,
        options.today ?? new Date()
    );
    if (dateHint) hints.push(dateHint);
    return { stats, problems, hints };
}

function isoDay(value: unknown): string | undefined {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString().slice(0, 10);
    }
    const match = /^\d{4}-\d{2}-\d{2}/.exec(String(value ?? ""));
    return match?.[0];
}

/** Agents guess "today" from stale context, so say what this machine's date is. */
export function staleDateHint(
    metaDate: unknown,
    now: Date
): string | undefined {
    const written = isoDay(metaDate);
    if (!written) return undefined;
    const pad = (n: number): string => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (written === today) return undefined;
    return `The front matter date is ${written}, but today is ${today} on this machine. Use today's date unless the map is meant to carry ${written}.`;
}

/** Message returned to the agent when a map is rejected. */
export function describeRejection(
    report: QualityReport
): Record<string, unknown> {
    return {
        error: "quality_check_failed",
        message:
            "The mind map was NOT created because the Markdown does not use node details well (see problems). " +
            "Fix the listed lines as described in how_to_fix and call markdown_to_mindmap again.",
        stats: report.stats,
        rules: QUALITY_RULES,
        how_to_read:
            "Each offender is 'L<line> | <label> ▸ <detail as written> [why]'. <line> is the 1-based line of the node in the Markdown you sent (front matter included). " +
            "Offenders are listed from the end of the file to the start: fix them in that order and the line numbers of those still to fix stay valid. " +
            "offendersTotal is the number of offending nodes; moreLines lists the lines of those that did not fit.",
        problems: report.problems,
        hints: report.hints,
        how_to_fix: [
            "Fix exactly the listed lines, all of them in one pass. Open each line and compare it with `rules`; the rules above decide pass or fail, not your own guess about the checker.",
            "Do not rewrite the whole document from memory: that silently drops content. Open the listed lines and change only them.",
            "Do not bulk-convert the document with a regex or script and do not change indentation or list markers elsewhere. A pattern that covers only some indent levels misses nested nodes, and rewrites such as removing indentation or list markers break details that already pass.",
            "Keep every label a short phrase (about 60 characters or less). Move explanations, evidence, numbers and file:line references out of the label into a detail: an indented '> ' quote directly under the node. Nothing is lost; it moves.",
            "Design each detail's structure to fit its content instead of writing a paragraph: for example a table for attributes or comparisons, labelled lines for role / basis / impact, a numbered list for steps, a code block for code. These shapes are illustrations; choose or combine whatever reads best.",
            "This applies even when the user asked to include everything: include everything, but as label plus structured detail.",
            "An older document, or one written for another purpose, is checked by the same rules even if this server accepted it before. Do not resubmit it unchanged.",
            "If you passed inputPath, edit that file in place and call again with the same inputPath. If you passed markdown, send the corrected text inline. Do not create copies of the document under new names."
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
            "  > 2. step two\n" +
            "- A short fact\n" +
            "  > one line of up to 100 characters needs no structure",
        override:
            "Only if the user explicitly asked for a plain conversion without details, call again with skipQualityCheck: true."
    };
}
