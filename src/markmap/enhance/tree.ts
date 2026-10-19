import type { IPureNode } from "markmap-common";

import { htmlToText } from "./text.js";

export interface EnhanceTreeOptions {
    /** Siblings above this count are partially folded behind a "more" node. */
    maxSiblings?: number;
    /** How many siblings stay visible when a sibling group is folded. */
    visibleSiblings?: number;
    /** Heading details by 0-based source line (see extractHeadingDetails). */
    headingDetails?: Map<number, string>;
}

export interface EnhanceTreeResult {
    root: IPureNode;
    warnings: string[];
}

export type TaskState = "done" | "todo";

export interface TaskSummary {
    done: number;
    total: number;
}

type ResolvedOptions = Required<Omit<EnhanceTreeOptions, "headingDetails">> &
    Pick<EnhanceTreeOptions, "headingDetails">;

interface Subtree {
    count: number;
    tasks: TaskSummary;
}

type Payload = Record<string, unknown>;

const DEFAULT_MAX_SIBLINGS = 8;
const DEFAULT_VISIBLE_SIBLINGS = 6;

// markmap-lib renders task-list checkboxes as inline SVG icons.
const TASK_SVG =
    /^\s*<svg width="16" height="16" viewBox="0 -3 24 24">[\s\S]*?<\/svg>\s*/;
const TRAILING_BLOCKQUOTE = /\s*<blockquote\b[^>]*>([\s\S]*)<\/blockquote>\s*$/;
const IMG_TAG = /<img\b[^>]*>/gi;

function addLinkTargets(html: string): string {
    return html.replace(
        /<a\s+(?![^>]*\btarget=)/gi,
        '<a target="_blank" rel="noopener noreferrer" '
    );
}

function enhanceImages(
    html: string,
    label: string,
    warnings: string[]
): string {
    if (html.includes("mme-fig")) return html;
    return html.replace(IMG_TAG, (tag) => {
        const alt = /\balt="([^"]*)"/i.exec(tag)?.[1]?.trim() ?? "";
        const classed = tag.replace(/^<img\b/i, '<img class="mme-img"');
        if (!alt) {
            warnings.push(`Image without alt text in node "${label}"`);
            return /\balt=/i.test(classed)
                ? classed
                : classed.replace(/^<img\b/i, '<img alt=""');
        }
        return `<figure class="mme-fig">${classed}<figcaption>${alt}</figcaption></figure>`;
    });
}

function extractTask(content: string): {
    content: string;
    task?: TaskState;
} {
    const match = TASK_SVG.exec(content);
    if (!match) return { content };
    const task: TaskState = match[0].includes("M19 3H5") ? "done" : "todo";
    return {
        task,
        content:
            `<span class="mme-task mme-task-${task}" aria-hidden="true"></span>` +
            content.slice(match[0].length)
    };
}

function extractDetail(content: string): {
    content: string;
    detail?: string;
} {
    const match = TRAILING_BLOCKQUOTE.exec(content);
    if (!match) return { content };
    const detail = match[1].replace(/\sdata-lines="[^"]*"/g, "").trim();
    return {
        content: content.slice(0, match.index).trim(),
        detail: detail || undefined
    };
}

function headingDetailOf(
    payload: Payload,
    details: Map<number, string> | undefined
): string | undefined {
    if (!details || !/^h[1-6]$/.test(String(payload.tag))) return undefined;
    const start = Number(String(payload.lines ?? "").split(",")[0]);
    const html = details.get(start);
    return html?.replace(/\sdata-lines="[^"]*"/g, "").trim() || undefined;
}

function enhanceNode(
    node: IPureNode,
    options: ResolvedOptions,
    warnings: string[]
): Subtree {
    const payload: Payload = { ...(node.payload as Payload | undefined) };

    let content = addLinkTargets(node.content);
    const withDetail = extractDetail(content);
    content = withDetail.content;
    const withTask = extractTask(content);
    content = withTask.content;

    const label = htmlToText(content).slice(0, 40);
    content = enhanceImages(content, label, warnings);
    const rawDetail =
        withDetail.detail ??
        headingDetailOf(payload, options.headingDetails)?.replace(
            /<a\s+(?![^>]*\btarget=)/gi,
            '<a target="_blank" rel="noopener noreferrer" '
        );
    const detail = rawDetail
        ? enhanceImages(rawDetail, label, warnings)
        : undefined;

    if (detail) payload.detail = detail;
    if (withTask.task) payload.task = withTask.task;

    const total: Subtree = { count: 0, tasks: { done: 0, total: 0 } };
    const children = (node.children ?? []).map((child) => {
        const sub = enhanceNode(child, options, warnings);
        total.count += 1 + sub.count;
        total.tasks.done += sub.tasks.done;
        total.tasks.total += sub.tasks.total;
        const childTask = (child.payload as Payload | undefined)?.task;
        if (childTask) {
            total.tasks.total += 1;
            if (childTask === "done") total.tasks.done += 1;
        }
        return child;
    });

    if (detail) {
        content += ' <span class="mme-info" aria-hidden="true"></span>';
    }
    if (total.tasks.total > 0) {
        payload.tasks = total.tasks;
        const percent = Math.round(
            (total.tasks.done / total.tasks.total) * 100
        );
        content +=
            ` <span class="mme-progress" aria-hidden="true">` +
            `<i style="--p:${percent}%"></i>` +
            `<b>${total.tasks.done}/${total.tasks.total}</b></span>`;
    }
    if (total.count > 0) {
        payload.count = total.count;
        content += ` <span class="mme-count" aria-hidden="true">+${total.count}</span>`;
    }

    node.content = content;
    node.payload = payload;
    node.children = groupSiblings(children, options);
    return total;
}

/**
 * Long sibling lists keep the first few children and put a "more" button right
 * after them. The button is a leaf *sibling* (not a parent of the hidden
 * nodes); the hidden siblings follow it in the list, closed by a matching
 * "less" button. The browser script shows one view or the other.
 */
function groupSiblings(
    children: IPureNode[],
    options: ResolvedOptions
): IPureNode[] {
    if (children.length <= options.maxSiblings) return children;
    const visible = children.slice(0, options.visibleSiblings);
    const hidden = children.slice(options.visibleSiblings);
    const button = (kind: "more" | "less"): IPureNode => ({
        content: `<span class="mme-${kind}" data-n="${hidden.length}"></span>`,
        children: [],
        payload: { [kind]: true, count: hidden.length }
    });
    return [...visible, button("more"), ...hidden, button("less")];
}

/**
 * Derives the data the enhanced template needs from a markmap-lib tree:
 * task states and progress, descendant counts, node details (trailing
 * blockquote), safe links, captioned images and folded sibling groups.
 * The input tree is not mutated.
 */
export function enhanceTree(
    root: IPureNode,
    options: EnhanceTreeOptions = {}
): EnhanceTreeResult {
    const resolved: ResolvedOptions = {
        maxSiblings: options.maxSiblings ?? DEFAULT_MAX_SIBLINGS,
        visibleSiblings: options.visibleSiblings ?? DEFAULT_VISIBLE_SIBLINGS,
        headingDetails: options.headingDetails
    };
    const warnings: string[] = [];
    const clone = structuredClone(root);
    enhanceNode(clone, resolved, warnings);
    return { root: clone, warnings };
}
