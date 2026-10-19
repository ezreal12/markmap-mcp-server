import { Transformer, builtInPlugins } from "markmap-lib";
import { describe, expect, it } from "vitest";

import { extractHeadingDetails } from "../../src/markmap/enhance/headingDetails.js";
import {
    GATE_MIN_NODES,
    analyzeQuality,
    describeRejection
} from "../../src/markmap/enhance/quality.js";
import { enhanceTree } from "../../src/markmap/enhance/tree.js";

function analyze(markdown: string) {
    const transformer = new Transformer([...builtInPlugins]);
    const { root, frontmatter } = transformer.transform(markdown);
    const enhanced = enhanceTree(root, {
        headingDetails: extractHeadingDetails(markdown, (md) =>
            transformer.md.render(md)
        )
    }).root;
    const meta = frontmatter as Record<string, unknown> | undefined;
    return analyzeQuality(enhanced, {
        hasHeader: Boolean(meta?.title || meta?.description)
    });
}

function outline(count: number, item: (i: number) => string): string {
    const lines = ["# Title", "## Section"];
    for (let i = 0; i < count; i++) lines.push(item(i));
    return lines.join("\n");
}

describe("analyzeQuality", () => {
    it("does not block small maps", () => {
        const report = analyze(outline(5, (i) => `- item ${i}`));
        expect(report.problems).toEqual([]);
    });

    it("rejects a map of the minimum size with no details", () => {
        const report = analyze(outline(GATE_MIN_NODES, (i) => `- item ${i}`));
        expect(report.problems.map((p) => p.code)).toEqual(["no-details"]);
    });

    it("accepts a map whose explanations sit in structured details", () => {
        const report = analyze(
            outline(
                GATE_MIN_NODES,
                (i) =>
                    `- item ${i}\n  > | a | b |\n  > |---|---|\n  > | x | y |\n`
            )
        );
        expect(report.problems).toEqual([]);
        expect(report.stats.details).toBe(GATE_MIN_NODES);
        expect(report.stats.structuredDetails).toBe(GATE_MIN_NODES);
    });

    it("treats labelled lines and lists as structured", () => {
        const report = analyze(
            outline(GATE_MIN_NODES, (i) =>
                i % 2
                    ? `- item ${i}\n  > **Role**: a\n  >\n  > **Basis**: b`
                    : `- item ${i}\n  > - one\n  > - two`
            )
        );
        expect(report.stats.structuredDetails).toBe(GATE_MIN_NODES);
        expect(report.problems).toEqual([]);
    });

    it("flags labels that carry an explanation", () => {
        const report = analyze(
            outline(
                GATE_MIN_NODES,
                (i) =>
                    `- \`file${i}.ts\` — ${"explanation ".repeat(6)}\n  > - detail`
            )
        );
        const heavy = report.problems.find((p) => p.code === "heavy-labels");
        expect(heavy).toBeDefined();
        expect(heavy?.examples).toHaveLength(12);
        expect(report.stats.heavyLabels).toBe(GATE_MIN_NODES);
    });

    it("tolerates a few heavy labels (at most 10% of nodes)", () => {
        const report = analyze(
            outline(GATE_MIN_NODES, (i) =>
                i < 2
                    ? `- long ${"x".repeat(90)}\n  > - d`
                    : `- item ${i}\n  > - d`
            )
        );
        expect(report.problems).toEqual([]);
    });

    it("flags prose details", () => {
        const prose =
            "This is a plain paragraph that simply explains the node in a sentence.";
        const report = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > ${prose}`)
        );
        expect(report.problems.map((p) => p.code)).toEqual(["prose-details"]);
        expect(report.stats.proseDetails).toBe(GATE_MIN_NODES);
    });

    it("lets short one-line details through", () => {
        const report = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > short note`)
        );
        expect(report.problems).toEqual([]);
    });

    it("counts a detail under the title even after a blank line", () => {
        const report = analyze("# T\n\n> - a\n> - b\n\n## S\n- x");
        expect(report.stats.details).toBe(1);
    });

    it("does not count more/less buttons or badges as nodes or text", () => {
        const report = analyze(outline(12, (i) => `- item ${i}\n  > - d`));
        expect(report.stats.nodes).toBe(14);
        expect(report.stats.heavyLabels).toBe(0);
    });

    it("counts tasks, links and images", () => {
        const report = analyze(
            "# T\n- [ ] open\n- [x] done\n- [site](https://a.example)\n- ![pic](https://a.example/p.png)"
        );
        expect(report.stats.tasks).toBe(2);
        expect(report.stats.links).toBe(1);
        expect(report.stats.images).toBe(1);
    });

    it("hints about a missing header and bare URLs without blocking", () => {
        const report = analyze(
            outline(10, (i) => `- see https://example.com/${i}`)
        );
        expect(report.problems).toEqual([]);
        expect(report.hints.join(" ")).toContain("front matter");
        expect(report.hints.join(" ")).toContain("bare URL");
    });

    it("gives no header hint when front matter has a title", () => {
        const report = analyze(
            `---\ntitle: X\n---\n${outline(12, (i) => `- item ${i}`)}`
        );
        expect(report.hints.join(" ")).not.toContain("front matter");
    });
});

describe("describeRejection", () => {
    it("tells the agent what to rewrite without fixing a detail format", () => {
        const report = analyze(outline(GATE_MIN_NODES, (i) => `- item ${i}`));
        const text = JSON.stringify(describeRejection(report));
        expect(text).toContain("quality_check_failed");
        expect(text).toContain("NOT created");
        expect(text).toContain("Design each detail");
        expect(text).toContain("skipQualityCheck");
        expect(text).toContain("illustrations");
    });
});

describe("heavy label tolerance", () => {
    it("allows up to 10% of the nodes", () => {
        const heavy = (i: number) =>
            i < 10
                ? `- long ${"x".repeat(90)}\n  > - d`
                : `- item ${i}\n  > - d`;
        // 100 items + title + section = 102 nodes, 10 heavy <= 10
        expect(analyze(outline(100, heavy)).problems).toEqual([]);
        const eleven = (i: number) =>
            i < 11
                ? `- long ${"x".repeat(90)}\n  > - d`
                : `- item ${i}\n  > - d`;
        expect(
            analyze(outline(100, eleven)).problems.map((p) => p.code)
        ).toEqual(["heavy-labels"]);
    });

    it("tells the agent to resend inline instead of writing a file", () => {
        const text = JSON.stringify(
            describeRejection(analyze(outline(GATE_MIN_NODES, (i) => `- ${i}`)))
        );
        expect(text).toContain("inline as `markdown`");
        expect(text).toContain("Do not write it to a file");
    });
});

describe("action list hint", () => {
    it("suggests checkboxes for action sections without tasks", () => {
        const report = analyze(
            "# T\n## 후속 작업 후보\n- 하나\n- 둘\n- 셋\n## 다른 섹션\n- a"
        );
        expect(report.hints.join(" ")).toContain("no checkboxes");
        expect(report.hints.join(" ")).toContain("후속 작업 후보");
    });

    it("stays quiet when the map already has tasks or the section is small", () => {
        expect(
            analyze("# T\n## 후속 작업\n- [ ] 하나\n- 둘\n- 셋").hints.join(" ")
        ).not.toContain("checkboxes");
        expect(
            analyze("# T\n## Next steps\n- a\n- b").hints.join(" ")
        ).not.toContain("checkboxes");
    });

    it("is included in the rejection so the rewrite can use it", () => {
        const report = analyze(
            `# T\n## Next steps\n- a\n- b\n- c\n${outline(GATE_MIN_NODES, (i) => `- item ${i}`).replace("# Title\n", "")}`
        );
        expect(JSON.stringify(describeRejection(report))).toContain(
            "no checkboxes"
        );
    });
});
