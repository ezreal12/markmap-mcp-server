import type { IPureNode } from "markmap-common";
import type { Transformer } from "markmap-lib";

import { findLostBlocks, liftEmptyNodes, type LostBlock } from "./blocks.js";
import { blankFrontMatter, extractHeadingDetails } from "./headingDetails.js";
import {
    attachQuoteItems,
    splitHeavyLabels,
    type MovedLabel
} from "./labels.js";
import { analyzeQuality, type QualityReport } from "./quality.js";
import { enhanceTree } from "./tree.js";

/**
 * Everything the converter and the evaluator both need from a Markdown
 * outline: the parsed tree with the server's repairs applied, plus a record
 * of what was repaired or lost on the way.
 */
export interface PreparedOutline {
    /** Parsed tree before enhancement (labels and headings as markmap-lib returns them). */
    sourceRoot: IPureNode;
    /** Enhanced tree: details, tasks, counts and folded sibling groups. */
    root: IPureNode;
    features: ReturnType<Transformer["transform"]>["features"];
    frontmatter: Record<string, unknown> | undefined;
    /** 0-based lines of "- > text" items attached to their parent as its detail. */
    attached: number[];
    /** Labels whose explanation was moved into the detail. */
    moved: MovedLabel[];
    /** Blocks the renderer drops because their heading also has sub-headings. */
    lost: LostBlock[];
    warnings: string[];
}

export interface PrepareOptions {
    /**
     * Repair what agents commonly get wrong (quote items, heavy labels).
     * A plain conversion keeps the author's labels as written.
     */
    autoFix: boolean;
}

export function prepareOutline(
    transformer: Transformer,
    content: string,
    options: PrepareOptions
): PreparedOutline {
    const {
        root: parsedRoot,
        features,
        frontmatter
    } = transformer.transform(content);
    const sourceRoot = liftEmptyNodes(parsedRoot);
    const headingDetails = extractHeadingDetails(content, (md) =>
        transformer.md.render(md)
    );
    const attached = options.autoFix
        ? attachQuoteItems(sourceRoot, headingDetails)
        : [];
    const moved = options.autoFix
        ? splitHeavyLabels(sourceRoot, headingDetails)
        : [];
    const { root, warnings } = enhanceTree(sourceRoot, { headingDetails });
    const lost = findLostBlocks(
        transformer.md.parse(
            blankFrontMatter(content),
            {}
        ) as unknown as Parameters<typeof findLostBlocks>[0]
    );
    return {
        sourceRoot,
        root,
        features,
        frontmatter: frontmatter as Record<string, unknown> | undefined,
        attached,
        moved,
        lost,
        warnings
    };
}

/** The gate's findings for a prepared outline. */
export function qualityOf(
    prepared: PreparedOutline,
    content: string,
    today?: Date
): QualityReport {
    const meta = prepared.frontmatter;
    return analyzeQuality(prepared.root, {
        hasHeader: Boolean(meta?.title || meta?.description),
        source: content,
        metaDate: meta?.date,
        today,
        moved: prepared.moved,
        attached: prepared.attached,
        lost: prepared.lost
    });
}
