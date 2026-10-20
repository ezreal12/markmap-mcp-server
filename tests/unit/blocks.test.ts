import { Transformer, builtInPlugins } from "markmap-lib";
import { describe, expect, it } from "vitest";

import {
    installOwnBlockRescue,
    liftEmptyNodes,
    type MarkdownEngine
} from "../../src/markmap/enhance/blocks.js";

interface Node {
    content: string;
    children: Node[];
}

function labels(node: Node, depth = 0, out: string[] = []): string[] {
    out.push(
        `${"  ".repeat(depth)}${node.content
            .replace(/<[^>]+>/g, "")
            .replace(/\s+/g, " ")
            .trim()}`
    );
    for (const child of node.children) labels(child, depth + 1, out);
    return out;
}

function parse(markdown: string, rescue = true): Node {
    const transformer = new Transformer([...builtInPlugins]);
    if (rescue)
        installOwnBlockRescue(transformer.md as unknown as MarkdownEngine);
    const { root } = transformer.transform(markdown);
    return (rescue ? liftEmptyNodes(root) : root) as unknown as Node;
}

describe("markmap without the rescue (the behaviour being worked around)", () => {
    it("drops a heading's own list when it also has sub-headings", () => {
        expect(labels(parse("# T\n\n- a\n- b\n\n## S\n- x", false))).toEqual([
            "T",
            "  S",
            "    x"
        ]);
    });
});

describe("rescueOwnBlocks and liftEmptyNodes", () => {
    it("keeps a list that comes before a sub-heading, in source order", () => {
        expect(labels(parse("# T\n\n- a\n- b\n\n## S\n- x"))).toEqual([
            "T",
            "  a",
            "  b",
            "  S",
            "    x"
        ]);
    });

    it("keeps tables, code blocks and images next to sub-headings", () => {
        const tree = labels(
            parse(
                "# T\n\n| h |\n|---|\n| cell |\n\n```\ncode\n```\n\n![alt](a.png)\n\n## S\n- x"
            )
        );
        expect(tree[0]).toBe("T");
        expect(tree.join("|")).toContain("cell");
        expect(tree.join("|")).toContain("code");
        expect(tree[tree.length - 2]).toBe("  S");
    });

    it("leaves no empty node behind", () => {
        const empty = (node: Node): number =>
            (node.content.trim() === "" ? 1 : 0) +
            node.children.reduce((n, child) => n + empty(child), 0);
        expect(empty(parse("# T\n\n- a\n\n## S\n- x\n\n## U\n- y"))).toBe(0);
        expect(empty(parse("# T\n- a\n  - b\n  - c"))).toBe(0);
    });

    it("works on every level, with several lists and with skipped levels", () => {
        const tree = labels(
            parse(
                "# T\n\n## A\n\n- a1\n\n### A1\n- z\n\n## B\n- b1\n\n#### Deep\n- d"
            )
        );
        expect(tree).toContain("    a1");
        expect(tree).toContain("      z");
        expect(tree).toContain("  B");
        expect(tree).toContain("    b1");
    });

    it("changes nothing for a plain outline", () => {
        const md = "# T\n\n## S\n- a\n  - b\n- c\n\n## U\n- d";
        expect(labels(parse(md))).toEqual(labels(parse(md, false)));
    });

    it("keeps list items that sit under nested lists", () => {
        expect(labels(parse("# T\n- a\n  - a1\n  - a2\n## S\n- x"))).toEqual([
            "T",
            "  a",
            "    a1",
            "    a2",
            "  S",
            "    x"
        ]);
    });
});
