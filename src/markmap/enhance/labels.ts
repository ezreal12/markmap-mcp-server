import type { IPureNode } from "markmap-common";

import { isHeavy } from "./quality.js";
import { htmlToText } from "./text.js";

/**
 * `- name — a long explanation` (or `name: ...`, `name (...)`) is the commonest
 * way an agent crowds a map, and fixing it is mechanical and lossless: the
 * label stays, the explanation becomes the node's detail. Doing it here saves the agent a rewrite of the
 * whole document; the result tells it what was moved.
 */

const TASK_PREFIX = /^<svg[\s\S]*?<\/svg>\s*/;
// Where an author joined a label and its explanation: " — ", ": " or " (".
const JOINER = /\s(?:&#x2014;|&#x2013;|—|–)\s|[:：]\s|\s(?=\()/;
const BLOCKQUOTE_TAIL = /\n?<blockquote\b[^>]*>/;
const INLINE_TAGS = ["code", "a", "strong", "em", "del"];

export interface MovedLabel {
    /** 0-based source line of the node. */
    line: number | undefined;
    label: string;
}

type Payload = Record<string, unknown>;

function count(html: string, pattern: RegExp): number {
    return (html.match(pattern) ?? []).length;
}

/** True when cutting the HTML here leaves both halves well formed. */
function cutsCleanly(left: string, right: string): boolean {
    if (left.lastIndexOf("<") > left.lastIndexOf(">")) return false;
    return INLINE_TAGS.every((tag) => {
        const open = new RegExp(`<${tag}\\b`, "gi");
        const close = new RegExp(`</${tag}>`, "gi");
        return (
            count(left, open) === count(left, close) &&
            count(right, open) === count(right, close)
        );
    });
}

function isHeading(payload: Payload): boolean {
    return /^h[1-6]$/.test(String(payload.tag));
}

function startLine(payload: Payload): number | undefined {
    const start = Number(String(payload.lines ?? "").split(",")[0]);
    return Number.isFinite(start) ? start : undefined;
}

function splitNode(
    node: IPureNode,
    headingDetails: Map<number, string>
): MovedLabel | undefined {
    const payload = (node.payload ?? {}) as Payload;
    const heading = isHeading(payload);
    const line = startLine(payload);

    const tail = heading ? undefined : BLOCKQUOTE_TAIL.exec(node.content);
    const body = tail ? node.content.slice(0, tail.index) : node.content;
    const quote = tail ? node.content.slice(tail.index) : "";

    const prefix = TASK_PREFIX.exec(body)?.[0] ?? "";
    const text = body.slice(prefix.length);
    const label = htmlToText(text);
    if (!isHeavy(label)) return undefined;

    const joiner = JOINER.exec(text);
    if (!joiner) return undefined;
    const left = text.slice(0, joiner.index);
    const right = text.slice(joiner.index + joiner[0].length);
    if (!htmlToText(left) || !htmlToText(right)) return undefined;
    if (!cutsCleanly(left, right)) return undefined;

    const moved = `<p>${right.trim()}</p>`;
    if (heading) {
        if (line === undefined) return undefined;
        node.content = `${prefix}${left.trim()}`;
        headingDetails.set(line, `${moved}\n${headingDetails.get(line) ?? ""}`);
    } else if (quote) {
        node.content = `${prefix}${left.trim()}${quote.replace(
            /(<blockquote\b[^>]*>)/,
            `$1\n${moved}`
        )}`;
    } else {
        node.content = `${prefix}${left.trim()}\n<blockquote>\n${moved}\n</blockquote>`;
    }
    payload.split = true;
    node.payload = payload;
    return { line, label: htmlToText(left) };
}

/**
 * Splits `label — explanation` labels that the quality rules call heavy.
 * Mutates the tree (and `headingDetails` for headings) and returns what moved.
 */
export function splitHeavyLabels(
    root: IPureNode,
    headingDetails: Map<number, string>
): MovedLabel[] {
    const moved: MovedLabel[] = [];
    const walk = (node: IPureNode): void => {
        const done = splitNode(node, headingDetails);
        if (done) moved.push(done);
        for (const child of node.children ?? []) walk(child);
    };
    walk(root);
    return moved;
}

const QUOTE_ONLY = /^\s*<blockquote\b[^>]*>([\s\S]*)<\/blockquote>\s*$/;

function unwrapParagraph(html: string): string {
    const single = /^\s*<p\b[^>]*>([\s\S]*?)<\/p>\s*$/.exec(html);
    return single && !/<p\b/.test(single[1]) ? single[1].trim() : html.trim();
}

/**
 * `- > text` (a quote inside a list item) makes a node without a label. What
 * the author meant is "this is a detail of the node above", so the quotes are
 * attached to their parent: one becomes the detail, several become a list.
 * Mutates the tree (and `headingDetails`); returns the 0-based lines attached.
 */
export function attachQuoteItems(
    root: IPureNode,
    headingDetails: Map<number, string>
): number[] {
    const attached: number[] = [];
    const walk = (node: IPureNode): void => {
        const children = node.children ?? [];
        const items: string[] = [];
        const keep: IPureNode[] = [];
        for (const child of children) {
            const quote = QUOTE_ONLY.exec(child.content);
            const empty =
                quote && !htmlToText(child.content.replace(QUOTE_ONLY, ""));
            if (quote && empty && (child.children ?? []).length === 0) {
                items.push(quote[1].trim());
                const line = startLine((child.payload ?? {}) as Payload);
                if (line !== undefined) attached.push(line);
            } else {
                keep.push(child);
            }
        }
        if (items.length > 0) {
            node.children = keep;
            const added =
                items.length === 1
                    ? items[0]
                    : `<ul>${items.map((i) => `<li>${unwrapParagraph(i)}</li>`).join("")}</ul>`;
            const payload = (node.payload ?? {}) as Payload;
            const line = startLine(payload);
            if (isHeading(payload) && line !== undefined) {
                headingDetails.set(
                    line,
                    `${headingDetails.get(line) ?? ""}\n${added}`
                );
            } else if (/<\/blockquote>\s*$/.test(node.content)) {
                node.content = node.content.replace(
                    /<\/blockquote>\s*$/,
                    `${added}\n</blockquote>`
                );
            } else {
                node.content = `${node.content}\n<blockquote>\n${added}\n</blockquote>`;
            }
        }
        for (const child of node.children ?? []) walk(child);
    };
    walk(root);
    return attached;
}
