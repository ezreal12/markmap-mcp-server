import { promises as fs } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { Transformer, builtInPlugins } from "markmap-lib";
import { afterAll, describe, expect, it } from "vitest";

import { createMarkmap } from "../../src/markmap/createMarkmap.js";
import { extractHeadingDetails } from "../../src/markmap/enhance/headingDetails.js";
import {
    attachQuoteItems,
    splitHeavyLabels
} from "../../src/markmap/enhance/labels.js";
import { analyzeQuality } from "../../src/markmap/enhance/quality.js";
import { enhanceTree } from "../../src/markmap/enhance/tree.js";

const EXPLANATION =
    "this explanation is deliberately long so that the label counts as heavy";

function run(markdown: string) {
    const transformer = new Transformer([...builtInPlugins]);
    const { root: source } = transformer.transform(markdown);
    const headingDetails = extractHeadingDetails(markdown, (md) =>
        transformer.md.render(md)
    );
    const attached = attachQuoteItems(source, headingDetails);
    const moved = splitHeavyLabels(source, headingDetails);
    const { root } = enhanceTree(source, { headingDetails });
    return {
        moved,
        attached,
        root,
        report: analyzeQuality(root, { source: markdown, moved, attached })
    };
}

function find(
    node: { content: string; children?: unknown[] },
    text: string
): { content: string; payload?: Record<string, unknown> } | undefined {
    if (node.content.includes(text)) {
        return node as { content: string; payload?: Record<string, unknown> };
    }
    for (const child of node.children ?? []) {
        const hit = find(child as typeof node, text);
        if (hit) return hit;
    }
    return undefined;
}

describe("splitHeavyLabels", () => {
    it("keeps the label and turns the explanation into the detail", () => {
        const { moved, root, report } = run(
            `# T\n\n- \`file.ts\` — ${EXPLANATION}\n- plain`
        );
        expect(moved).toHaveLength(1);
        expect(moved[0].line).toBe(2);
        const node = find(root, "file.ts");
        expect(node?.content).not.toContain("explanation");
        expect(String(node?.payload?.detail)).toContain(EXPLANATION);
        expect(report.stats.heavyLabels).toBe(0);
        expect(report.stats.details).toBe(1);
        expect(report.hints.join(" ")).toContain("1 long label(s)");
        expect(report.hints.join(" ")).toContain("L3");
    });

    it("puts the moved explanation in front of an existing detail", () => {
        const { root } = run(
            `# T\n\n- name — ${EXPLANATION}\n  > - one\n  > - two`
        );
        const detail = String(find(root, "name")?.payload?.detail);
        expect(detail.indexOf(EXPLANATION)).toBeLessThan(detail.indexOf("one"));
        expect(detail).toContain("<li");
    });

    it("works on headings, with or without a quote under them", () => {
        const plain = run(`# T\n\n## Sec — ${EXPLANATION}\n\n- a`);
        expect(String(find(plain.root, "Sec")?.payload?.detail)).toContain(
            EXPLANATION
        );
        const quoted = run(
            `# T\n\n## Sec — ${EXPLANATION}\n> - x\n> - y\n\n- a`
        );
        const detail = String(find(quoted.root, "Sec")?.payload?.detail);
        expect(detail).toContain(EXPLANATION);
        expect(detail).toContain("<li");
    });

    it("keeps the checkbox on a task whose label is split", () => {
        const { root } = run(`# T\n\n- [ ] do it — ${EXPLANATION}\n- [x] done`);
        const node = find(root, "do it");
        expect(node?.payload?.task).toBe("todo");
        expect(String(node?.payload?.detail)).toContain(EXPLANATION);
    });

    it("also splits at the first colon or parenthesis of a heavy label", () => {
        const colon = run(`# T\n\n- DISCLAIMER: ${EXPLANATION}\n- b`);
        expect(find(colon.root, "DISCLAIMER")?.content).not.toContain(
            "explanation"
        );
        expect(
            String(find(colon.root, "DISCLAIMER")?.payload?.detail)
        ).toContain(EXPLANATION);
        const paren = run(
            `# T\n\n- release (${EXPLANATION}, and some more words after it)\n- b`
        );
        const node = find(paren.root, "release");
        expect(node?.content).not.toContain("explanation");
        expect(String(node?.payload?.detail)).toContain(`(${EXPLANATION}`);
    });

    it("does not split a colon without a space after it", () => {
        const { moved } = run(
            `# T\n\n- src/file.ts:12 ${"long ".repeat(20)}\n- b`
        );
        expect(moved).toHaveLength(0);
    });

    it("leaves labels alone when the cut would break inline markup", () => {
        const { moved } = run(
            `# T\n\n- [text — ${EXPLANATION}](https://example.com)\n- b`
        );
        expect(moved).toHaveLength(0);
    });

    it("leaves a short explanation and a long label without a dash", () => {
        const { moved } = run(
            `# T\n\n- name — short\n- ${"long ".repeat(30)}\n- c`
        );
        expect(moved).toHaveLength(0);
    });

    it("does not block on a moved explanation that is a long paragraph, but advises", () => {
        const long = "word ".repeat(40);
        const items = Array.from(
            { length: 25 },
            (_, i) => `- item${i} — ${long}`
        ).join("\n");
        const { report } = run(`# T\n\n${items}`);
        expect(report.problems).toEqual([]);
        expect(report.stats.proseDetails).toBe(0);
        const hint = report.hints.join(" ");
        expect(hint).toContain("25 moved explanation(s) are plain paragraphs");
        expect(hint).toContain("not blocking");
        expect(hint).toContain("do not turn it into child nodes");
    });

    it("still blocks a long paragraph the author wrote as a detail", () => {
        const long = "word ".repeat(40);
        const items = Array.from(
            { length: 25 },
            (_, i) => `- item${i}\n  > ${long}`
        ).join("\n");
        const { report } = run(`# T\n\n${items}`);
        expect(report.problems.map((p) => p.code)).toEqual(["prose-details"]);
    });
});

describe("createMarkmap label splitting", () => {
    const dir = join(tmpdir(), `markmap-labels-${process.pid}`);
    afterAll(async () => {
        await fs.rm(dir, { recursive: true, force: true });
    });
    const items = Array.from(
        { length: 25 },
        (_, i) => `- item${i} — ${EXPLANATION}`
    ).join("\n");

    it("accepts a map whose only flaw was dash labels and reports the move", async () => {
        await fs.mkdir(dir, { recursive: true });
        const result = await createMarkmap({
            content: `---\ntitle: T\n---\n# T\n\n${items}`,
            output: join(dir, "a.html"),
            offline: true,
            quality: "enforce"
        });
        expect(result.quality.stats.heavyLabels).toBe(0);
        expect(result.quality.stats.details).toBe(25);
        expect(result.quality.hints.join(" ")).toContain("25 long label(s)");
        expect(result.content).not.toContain(`item0 &#x2014;`);
    });

    it("leaves the labels as written when the check is off", async () => {
        await fs.mkdir(dir, { recursive: true });
        const result = await createMarkmap({
            content: `# T\n\n${items}`,
            output: join(dir, "b.html"),
            offline: true,
            quality: "off"
        });
        expect(result.quality.stats.heavyLabels).toBe(25);
        expect(result.quality.stats.details).toBe(0);
    });
});

describe("attachQuoteItems", () => {
    const long = "word ".repeat(30);

    it("attaches one '- > text' item to its parent as the detail", () => {
        const { root, attached, report } = run(
            `# T\n\n- parent\n  - > ${long}\n- other`
        );
        const parent = find(root, "parent");
        expect(String(parent?.payload?.detail)).toContain("word word");
        expect(
            (parent as { children?: unknown[] }).children ?? []
        ).toHaveLength(0);
        expect(attached).toEqual([3]);
        expect(report.stats.nodes).toBe(3);
        expect(report.hints.join(" ")).toContain('"- > text"');
        expect(report.hints.join(" ")).toContain("L4");
    });

    it("turns several such items into a list, which counts as structure", () => {
        const { root, report } = run(
            `# T\n\n- parent\n  - > ${long}\n  - > ${long}\n  - > ${long}`
        );
        const detail = String(find(root, "parent")?.payload?.detail);
        expect(detail.match(/<li>/g)).toHaveLength(3);
        expect(report.stats.structuredDetails).toBe(1);
        expect(report.stats.proseDetails).toBe(0);
    });

    it("keeps the parent's own detail in front of the attached items", () => {
        const { root } = run(
            `# T\n\n- parent\n  > own detail\n  - > first\n  - > second`
        );
        const detail = String(find(root, "parent")?.payload?.detail);
        expect(detail.indexOf("own detail")).toBeLessThan(
            detail.indexOf("first")
        );
        expect(detail).toContain("<li>first</li>");
    });

    it("works under a heading", () => {
        const { root } = run(`# T\n\n## Sec\n\n- > one\n- > two\n\n- real`);
        const detail = String(find(root, "Sec")?.payload?.detail);
        expect(detail).toContain("<li>one</li>");
        expect(detail).toContain("<li>two</li>");
        expect(find(root, "real")).toBeDefined();
    });

    it("leaves an item with a label, or with children, as it is", () => {
        const labelled = run(`# T\n\n- parent\n  - child\n    > its detail`);
        expect(labelled.attached).toEqual([]);
        const withKids = run(`# T\n\n- parent\n  - > quote\n    - kid`);
        expect(withKids.attached).toEqual([]);
    });
});
