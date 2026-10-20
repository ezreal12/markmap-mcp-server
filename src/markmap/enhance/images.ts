import { promises as fs } from "fs";
import { extname, isAbsolute, resolve } from "path";
import { fileURLToPath } from "url";

import type { IPureNode } from "markmap-common";

/**
 * Agents write image paths relative to the project (`docs/shot.png`), but the
 * generated HTML lives somewhere else, so a relative `src` points nowhere.
 * Local images are therefore read here and embedded as data URIs; the page
 * then shows them wherever it is opened.
 */

const MIME_BY_EXTENSION: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml"
};
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_BYTES = 12 * 1024 * 1024;
const IMG_SRC = /(<img\b[^>]*?\bsrc=")([^"]*)(")/gi;
const REMOTE = /^(?:https?:|data:|blob:|\/\/)/i;

export interface InlineImagesOptions {
    /** Folders that relative image paths are tried against, in order. */
    baseDirs: string[];
}

export interface InlineImagesResult {
    embedded: number;
    /** Things the author should fix; shown to the agent as hints. */
    problems: string[];
}

function unescapeAttribute(value: string): string {
    return value
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
            String.fromCodePoint(parseInt(hex, 16))
        )
        .replace(/&#(\d+);/g, (_, dec: string) =>
            String.fromCodePoint(Number(dec))
        );
}

function candidatePaths(src: string, baseDirs: string[]): string[] {
    let path = unescapeAttribute(src);
    if (/^file:/i.test(path)) {
        try {
            return [fileURLToPath(path)];
        } catch {
            return [];
        }
    }
    try {
        path = decodeURIComponent(path);
    } catch {
        // keep the path as written
    }
    return isAbsolute(path)
        ? [path]
        : baseDirs.map((dir) => resolve(dir, path));
}

async function firstFile(paths: string[]): Promise<string | undefined> {
    for (const path of paths) {
        try {
            if ((await fs.stat(path)).isFile()) return path;
        } catch {
            // try the next candidate
        }
    }
    return undefined;
}

function collectSources(root: IPureNode, into: Set<string>): void {
    const scan = (html: unknown): void => {
        if (typeof html !== "string") return;
        for (const match of html.matchAll(IMG_SRC)) into.add(match[2]);
    };
    scan(root.content);
    scan((root.payload as Record<string, unknown> | undefined)?.detail);
    for (const child of root.children ?? []) collectSources(child, into);
}

function replaceSources(root: IPureNode, uris: Map<string, string>): void {
    const swap = (html: string): string =>
        html.replace(
            IMG_SRC,
            (whole, head: string, src: string, tail: string) => {
                const uri = uris.get(src);
                return uri ? `${head}${uri}${tail}` : whole;
            }
        );
    root.content = swap(root.content);
    const payload = root.payload as Record<string, unknown> | undefined;
    if (typeof payload?.detail === "string") {
        payload.detail = swap(payload.detail);
    }
    for (const child of root.children ?? []) replaceSources(child, uris);
}

/** Embeds local images into the tree (in place) and reports what could not be. */
export async function inlineLocalImages(
    root: IPureNode,
    options: InlineImagesOptions
): Promise<InlineImagesResult> {
    const sources = new Set<string>();
    collectSources(root, sources);

    const uris = new Map<string, string>();
    const problems: string[] = [];
    let total = 0;

    for (const src of sources) {
        if (!src || REMOTE.test(src)) continue;
        const where = candidatePaths(src, options.baseDirs);
        const file = await firstFile(where);
        const shown = unescapeAttribute(src);
        if (!file) {
            problems.push(
                `Image "${shown}" was not found${options.baseDirs.length ? ` (looked in ${options.baseDirs.join(", ")})` : ""}. ` +
                    "Use an absolute path, a path relative to the Markdown file, or an http(s) URL."
            );
            continue;
        }
        const mime = MIME_BY_EXTENSION[extname(file).toLowerCase()];
        if (!mime) {
            problems.push(
                `Image "${shown}" is not a png, jpg, gif, webp or svg file, so it was left as written.`
            );
            continue;
        }
        const bytes = await fs.readFile(file);
        if (
            bytes.length > MAX_IMAGE_BYTES ||
            total + bytes.length > MAX_TOTAL_BYTES
        ) {
            problems.push(
                `Image "${shown}" is too large to embed (limit ${MAX_IMAGE_BYTES / 1024 / 1024} MB per image, ${MAX_TOTAL_BYTES / 1024 / 1024} MB in total), so it was left as written; use an http(s) URL or a smaller image.`
            );
            continue;
        }
        total += bytes.length;
        uris.set(src, `data:${mime};base64,${bytes.toString("base64")}`);
    }

    if (uris.size > 0) replaceSources(root, uris);
    return { embedded: uris.size, problems };
}
