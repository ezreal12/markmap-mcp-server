import { Transformer, builtInPlugins } from "markmap-lib";
import { describe, expect, it } from "vitest";

import { extractHeadingDetails } from "../../src/markmap/enhance/headingDetails.js";
import {
    GATE_MIN_NODES,
    analyzeQuality,
    describeRejection,
    findDroppedParagraphs,
    findLostBlocks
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
        hasHeader: Boolean(meta?.title || meta?.description),
        source: markdown,
        lost: findLostBlocks(
            transformer.md.parse(markdown, {}) as unknown as Parameters<
                typeof findLostBlocks
            >[0]
        )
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
        expect(heavy?.offenders).toHaveLength(GATE_MIN_NODES);
        expect(heavy?.offendersTotal).toBe(GATE_MIN_NODES);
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
            "This is a plain paragraph that simply explains the node in one long sentence, adding words until it clearly passes one hundred characters.";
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

describe("offenders point at the exact source lines", () => {
    const prose =
        "This is a plain paragraph that simply explains the node in one long sentence, adding words until it clearly passes one hundred characters.";

    it("lists every offender with its 1-based line and the detail as written", () => {
        const markdown = outline(
            GATE_MIN_NODES,
            (i) => `- item ${i}\n  > ${prose} #${i}`
        );
        const lines = markdown.split("\n");
        const report = analyze(markdown);
        const found = report.problems.find((p) => p.code === "prose-details");
        expect(found?.offendersTotal).toBe(GATE_MIN_NODES);
        expect(found?.offenders).toHaveLength(GATE_MIN_NODES);
        for (const entry of found?.offenders ?? []) {
            const line = Number(/^L(\d+) \|/.exec(entry)?.[1]);
            expect(lines[line - 1]).toMatch(/^- item \d+$/);
            expect(entry).toContain(prose);
        }
    });

    it("counts front matter in the line numbers", () => {
        const markdown = `---\ntitle: T\n---\n${outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > ${prose}`)}`;
        const lines = markdown.split("\n");
        const found = analyze(markdown).problems.find(
            (p) => p.code === "prose-details"
        );
        const first = Number(
            /^L(\d+) \|/.exec(found?.offenders.at(-1) ?? "")?.[1]
        );
        expect(lines[first - 1]).toBe("- item 0");
    });

    it("finds deeply nested details and shows their markup", () => {
        const items = Array.from(
            { length: GATE_MIN_NODES },
            (_, i) =>
                `- group ${i}\n  - child ${i}\n      > evidence.ts, residualUnknown.ts, evidenceBundle.ts, analysisProfile.ts, relationshipCoverage.ts, knownAnswerEvaluation.ts`
        );
        const markdown = `# T\n${items.join("\n")}`;
        const found = analyze(markdown).problems.find(
            (p) => p.code === "prose-details"
        );
        expect(found?.offendersTotal).toBe(GATE_MIN_NODES);
        expect(found?.offenders.at(-1)).toMatch(
            /^L3 \| child 0 ▸ evidence\.ts, residualUnknown\.ts/
        );
    });

    it("caps the list and still reports the lines that did not fit", () => {
        const markdown = outline(80, (i) => `- item ${i}\n  > ${prose} #${i}`);
        const found = analyze(markdown).problems.find(
            (p) => p.code === "prose-details"
        );
        expect(found?.offenders).toHaveLength(60);
        expect(found?.offendersTotal).toBe(80);
        expect(found?.moreLines).toHaveLength(20);
    });

    it("suggests which part of a heavy label to keep", () => {
        const long = "explanation ".repeat(6);
        const markdown = outline(
            GATE_MIN_NODES,
            (i) => `- \`f${i}.ts\` — ${long}\n  > - d`
        );
        const heavy = analyze(markdown).problems.find(
            (p) => p.code === "heavy-labels"
        );
        const first = heavy?.offenders.at(-1);
        expect(first).toContain('keep "f0.ts"');
        expect(first).toContain("explanation");
        expect(first).toMatch(/chars > 50/);
        expect(first).toMatch(/^L3 \|/);
    });
});

describe("offender reasons", () => {
    const long = "alpha, ".repeat(30);

    it("says why a long single labelled line is still a paragraph", () => {
        const found = analyze(
            outline(
                GATE_MIN_NODES,
                (i) => `- item ${i}\n  > **Files**: ${long}`
            )
        ).problems.find((p) => p.code === "prose-details");
        expect(found?.offenders[0]).toMatch(
            /\[one labelled line, \d+ chars > 100; needs 2\+ labels or items\]/
        );
    });

    it("says why a one-item list is not enough", () => {
        const found = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > - ${long}`)
        ).problems.find((p) => p.code === "prose-details");
        expect(found?.offenders[0]).toMatch(
            /\[list of one item, \d+ chars > 100; needs 2\+ items\]/
        );
    });

    it("gives the measured size of a plain paragraph", () => {
        const found = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > ${long}`)
        ).problems.find((p) => p.code === "prose-details");
        expect(found?.offenders[0]).toMatch(/\[paragraph \d+ chars > 100\]/);
    });
});

describe("a table that does not parse", () => {
    it("is explained instead of being called a paragraph", () => {
        const text = "x".repeat(40);
        const broken = `  > | 필드 | 메커니즘 |\n  > |---|---|---|\n  > | ${text} | ${text} |`;
        const found = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n${broken}`)
        ).problems.find((p) => p.code === "prose-details");
        expect(found?.offenders[0]).toContain("table that did not parse");
        expect(found?.offenders[0]).toContain("as many columns as the header");
    });

    it("accepts the same table once the columns agree", () => {
        const text = "x".repeat(40);
        const good = `  > | a | b |\n  > |---|---|\n  > | ${text} | ${text} |`;
        const report = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n${good}`)
        );
        expect(report.stats.proseDetails).toBe(0);
    });
});

describe("what counts as structure", () => {
    const long = "alpha, ".repeat(30);
    const proseCount = (detail: string) =>
        analyze(outline(GATE_MIN_NODES, (i) => `- item ${i}\n${detail}`)).stats
            .proseDetails;

    it("lets a one-line fact of up to 100 characters through as it is", () => {
        expect(proseCount("  > " + "x".repeat(100))).toBe(0);
        expect(proseCount("  > " + "x".repeat(101))).toBe(GATE_MIN_NODES);
    });

    it("does not accept one bold label or one bullet as structure", () => {
        expect(proseCount(`  > **Basis**: ${long}`)).toBe(GATE_MIN_NODES);
        expect(proseCount(`  > - ${long}`)).toBe(GATE_MIN_NODES);
        expect(proseCount(`  > 1. ${long}`)).toBe(GATE_MIN_NODES);
    });

    it("accepts two parts: two items, two labels, a table or code", () => {
        expect(proseCount(`  > - ${long}\n  > - ${long}`)).toBe(0);
        expect(proseCount(`  > 1. ${long}\n  > 2. ${long}`)).toBe(0);
        expect(proseCount(`  > **A**: ${long}\n  >\n  > **B**: ${long}`)).toBe(
            0
        );
        expect(
            proseCount(`  > | a | b |\n  > |---|---|\n  > | ${long} | y |`)
        ).toBe(0);
        expect(proseCount("  > ```\n  > " + long + "\n  > ```")).toBe(0);
    });

    it("counts non-ASCII labels, which are serialised as entities", () => {
        const body = "evidence.ts, residualUnknown.ts, ".repeat(4);
        const lines = `  > **핵심 페이지 목록**: ${body}\n  > **헤더 주석 발췌 내용**: ${body}`;
        expect(proseCount(lines)).toBe(0);
        const long = "**핵심 정책 (L152-168) 전체 내용**: " + body;
        expect(proseCount(`  > ${long}\n  > **이름**: ${body}`)).toBe(0);
    });

    it("counts a label that wraps inline code, and the colon inside the bold", () => {
        const body = "alpha, ".repeat(20);
        expect(
            proseCount(`  > **\`code\`**: ${body}\n  > **Role:** ${body}`)
        ).toBe(0);
    });

    it("does not count bold words inside a sentence as labels", () => {
        const sentence = `The **first** thing and the **second** thing are explained ${"here, ".repeat(20)}`;
        expect(proseCount(`  > ${sentence}`)).toBe(GATE_MIN_NODES);
    });

    it("counts labels on consecutive quote lines", () => {
        expect(
            proseCount(`  > **Role**: ${long}\n  > **Basis**: ${long}`)
        ).toBe(0);
    });

    it("does not accept a label that appears later in the text", () => {
        expect(proseCount(`  > ${long} **Note**: x`)).toBe(GATE_MIN_NODES);
    });
});

describe("rejection content", () => {
    const report = analyze(
        outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > ${"word ".repeat(20)}`)
    );
    const text = JSON.stringify(describeRejection(report));

    it("states the rules the check applies", () => {
        expect(text).toContain("at least two parts");
        expect(text).toContain("one-item list");
        expect(text).toContain("at most 80 characters");
    });

    it("explains how to read the offenders", () => {
        expect(text).toContain("L<line>");
        expect(text).toContain("front matter included");
    });

    it("warns against bulk conversion and against trusting old documents", () => {
        expect(text).toContain("Do not bulk-convert");
        expect(text).toContain("removing indentation or list markers");
        expect(text).toContain("checked by the same rules");
        expect(text).toContain("edit that file in place");
    });
});

describe("checkbox overuse hint", () => {
    it("warns when a third of the nodes or more are checkboxes", () => {
        const items = Array.from(
            { length: 20 },
            (_, i) => `- [x] fact ${i}`
        ).join("\n");
        const report = analyze(`# T\n${items}`);
        expect(report.stats.tasks).toBe(20);
        expect(report.hints.join(" ")).toContain(
            "20 of 21 nodes are checkboxes"
        );
        expect(report.hints.join(" ")).toContain("20 done");
        expect(report.hints.join(" ")).toContain("instead of inventing them");
    });

    it("stays quiet for a normal share of work items", () => {
        const items = Array.from({ length: 40 }, (_, i) =>
            i < 10 ? `- [ ] task ${i}` : `- item ${i}`
        ).join("\n");
        expect(analyze(`# T\n${items}`).hints.join(" ")).not.toContain(
            "are checkboxes"
        );
    });
});

describe("offender order", () => {
    it("lists the end of the file first so bottom-up edits stay valid", () => {
        const prose = "word ".repeat(30);
        const found = analyze(
            outline(GATE_MIN_NODES, (i) => `- item ${i}\n  > ${prose}`)
        ).problems.find((p) => p.code === "prose-details");
        const lines = (found?.offenders ?? []).map((o) =>
            Number(/^L(\d+)/.exec(o)?.[1])
        );
        expect(lines).toEqual([...lines].sort((a, b) => b - a));
        expect(lines[0]).toBeGreaterThan(lines[lines.length - 1]);
        const text = JSON.stringify(
            describeRejection(analyze(outline(GATE_MIN_NODES, (i) => `- ${i}`)))
        );
        expect(text).toContain("from the end of the file to the start");
    });
});

describe("stale date hint", () => {
    const body = outline(12, (i) => `- item ${i}`);
    const today = new Date(2026, 9, 20); // local 2026-10-20
    const run = (date: string | undefined) => {
        const markdown = `---\ntitle: T\n${date ? `date: ${date}\n` : ""}---\n${body}`;
        const transformer = new Transformer([...builtInPlugins]);
        const { root, frontmatter } = transformer.transform(markdown);
        const meta = frontmatter as Record<string, unknown> | undefined;
        return analyzeQuality(enhanceTree(root).root, {
            hasHeader: true,
            metaDate: meta?.date,
            today
        }).hints.join(" ");
    };

    it("names today's date when the front matter date differs", () => {
        const hint = run("2026-10-19");
        expect(hint).toContain("front matter date is 2026-10-19");
        expect(hint).toContain("today is 2026-10-20");
    });

    it("says nothing when the date is today or absent", () => {
        expect(run("2026-10-20")).not.toContain("front matter date");
        expect(run(undefined)).not.toContain("front matter date");
    });
});

describe("dropped paragraphs", () => {
    const dropped = (md: string) =>
        findDroppedParagraphs(md).map((i) => md.split("\n")[i]);

    it("finds a sentence between the front matter and the title", () => {
        expect(
            dropped("---\ntitle: T\n---\n\nStray sentence.\n\n# T\n- a")
        ).toEqual(["Stray sentence."]);
    });

    it("leaves an image on its own line to findLostBlocks", () => {
        expect(dropped("# T\n\n![shot](a.png)\n\n- a")).toEqual([]);
    });

    it("finds a sentence under a heading, with or without a blank line", () => {
        expect(
            dropped("# T\nSentence right after.\n\n## S\n\nAnother one.")
        ).toEqual(["Sentence right after.", "Another one."]);
    });

    it("leaves what markmap keeps: headings, lists, quotes, tables, code, html", () => {
        const md = [
            "# T",
            "",
            "- a",
            "  continued text",
            "lazy continuation of the item",
            "  - nested",
            "    > detail",
            "",
            "> quote under a heading",
            "",
            "| a | b |",
            "|---|---|",
            "",
            "```",
            "code line",
            "```",
            "",
            "<div>html</div>",
            "",
            "---",
            "1. numbered",
            "2) other"
        ].join("\n");
        expect(dropped(md)).toEqual([]);
    });

    it("turns up as a hint with the lines, not as a rejection", () => {
        const report = analyze(
            `# T\n\nA stray sentence.\n${outline(5, (i) => `- ${i}`)}`
        );
        expect(report.problems).toEqual([]);
        expect(report.hints.join(" ")).toContain(
            "1 paragraph(s) outside a heading or list item"
        );
        expect(report.hints.join(" ")).toContain("swallow the list");
        expect(report.hints.join(" ")).toContain("L3");
    });
});

describe("blocks before the first heading", () => {
    const transformer = new Transformer([...builtInPlugins]);
    const lost = (md: string) =>
        findLostBlocks(
            transformer.md.parse(md, {}) as unknown as Parameters<
                typeof findLostBlocks
            >[0]
        ).map((b) => `${b.kind}@${b.line + 1}:${b.heading}`);

    it("finds an image, list, table or code block above the first heading", () => {
        expect(lost("![shot](a.png)\n\n# T\n- a")).toEqual(["image@1:"]);
        expect(lost("- stray\n\n# T\n- a")).toEqual(["list@1:"]);
    });

    it("finds nothing when the blocks sit under a heading", () => {
        expect(lost("# T\n\n- a\n\n| a |\n|---|\n\n![i](a.png)")).toEqual([]);
        // a heading's own list next to sub-headings is rescued, not lost
        expect(lost("# T\n\n- a\n\n## S\n- x")).toEqual([]);
    });

    it("tells the agent which lines are not in the map", () => {
        const md = `![shot](a.png)\n\n# T\n${Array.from({ length: 25 }, (_, i) => `- item ${i}\n  > - d${i}\n  > - e${i}`).join("\n")}`;
        const hint = analyze(md).hints.join(" ");
        expect(hint).toContain("1 block(s) are NOT in the map");
        expect(hint).toContain("L1 (image before the first heading)");
    });
});
