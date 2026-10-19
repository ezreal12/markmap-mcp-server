import { Transformer, builtInPlugins } from "markmap-lib";
import { describe, expect, it } from "vitest";

import { enhanceTree } from "../../src/markmap/enhance/tree.js";

const transformer = new Transformer([...builtInPlugins]);

function enhance(markdown: string, options = {}) {
    const { root } = transformer.transform(markdown);
    return enhanceTree(root, options);
}

type Node = {
    content: string;
    payload?: Record<string, unknown>;
    children: Node[];
};

describe("enhanceTree", () => {
    it("does not mutate the input tree", () => {
        const { root } = transformer.transform("# a\n- b\n  - c");
        const before = JSON.stringify(root);
        enhanceTree(root);
        expect(JSON.stringify(root)).toBe(before);
    });

    it("counts descendants and adds a count badge", () => {
        const { root } = enhance("# a\n- b\n  - c\n  - d\n- e");
        const [b, e] = (root as Node).children;
        expect(root.payload?.count).toBe(4);
        expect(b.payload?.count).toBe(2);
        expect(b.content).toContain('class="mme-count"');
        expect(b.content).toContain("+2");
        expect(e.payload?.count).toBeUndefined();
        expect(e.content).not.toContain("mme-count");
    });

    it("moves a trailing blockquote into payload.detail", () => {
        const { root } = enhance("# a\n- b\n  > detail **text**\n  - c");
        const b = (root as Node).children[0];
        expect(b.payload?.detail).toContain("detail <strong>text</strong>");
        expect(b.payload?.detail).not.toContain("blockquote");
        expect(b.payload?.detail).not.toContain("data-lines");
        expect(b.content).not.toContain("blockquote");
        expect(b.content).toContain("mme-info");
    });

    it("attaches heading details from the source", () => {
        const { root } = enhance("# a\n## h\n> about h\n- x", {
            headingDetails: new Map([[1, "<p>about h</p>"]])
        });
        const h = (root as Node).children[0];
        expect(h.payload?.detail).toBe("<p>about h</p>");
        expect(h.content).toContain("mme-info");
    });

    it("replaces task icons and aggregates progress", () => {
        const { root } = enhance("# a\n- [x] one\n- [ ] two\n- [x] three");
        const tasks = (root as Node).children;
        expect(tasks.map((t) => t.payload?.task)).toEqual([
            "done",
            "todo",
            "done"
        ]);
        expect(tasks[0].content).toContain("mme-task-done");
        expect(tasks[0].content).not.toContain("<svg");
        expect(root.payload?.tasks).toEqual({ done: 2, total: 3 });
        expect(root.content).toContain("2/3");
    });

    it("opens links in a new tab with rel=noopener", () => {
        const { root } = enhance("# a\n- [x](https://example.com)");
        const link = (root as Node).children[0].content;
        expect(link).toContain('target="_blank"');
        expect(link).toContain('rel="noopener noreferrer"');
    });

    it("captions images with alt text and warns when alt is missing", () => {
        const { root, warnings } = enhance(
            "# a\n- ![logo](https://e.x/a.png)\n- ![](https://e.x/b.png)"
        );
        const [withAlt, withoutAlt] = (root as Node).children;
        expect(withAlt.content).toContain("<figcaption>logo</figcaption>");
        expect(withoutAlt.content).not.toContain("figcaption");
        expect(warnings).toHaveLength(1);
    });

    it("puts a leaf 'more' button after the visible siblings, not a parent node", () => {
        const items = Array.from({ length: 10 }, (_, i) => `- n${i}`).join(
            "\n"
        );
        const { root } = enhance(`# a\n${items}`, {
            maxSiblings: 8,
            visibleSiblings: 6
        });
        const kids = (root as Node).children;
        // 6 visible, "more", 4 hidden siblings, "less"
        expect(kids).toHaveLength(12);
        const more = kids[6];
        const less = kids[11];
        expect(more.payload).toMatchObject({ more: true, count: 4 });
        expect(more.children).toEqual([]);
        expect(more.content).toContain('class="mme-more"');
        expect(more.content).toContain('data-n="4"');
        expect(less.payload).toMatchObject({ less: true, count: 4 });
        expect(less.children).toEqual([]);
        // hidden nodes stay real siblings of the visible ones
        expect(kids.slice(7, 11).map((k) => k.content)).toEqual([
            "n6",
            "n7",
            "n8",
            "n9"
        ]);
        // buttons are not counted as content
        expect(root.payload?.count).toBe(10);
    });

    it("keeps sibling lists at or below the limit untouched", () => {
        const items = Array.from({ length: 8 }, (_, i) => `- n${i}`).join("\n");
        const { root } = enhance(`# a\n${items}`);
        expect((root as Node).children).toHaveLength(8);
    });
});
