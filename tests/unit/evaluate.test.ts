import { describe, expect, it } from "vitest";

import { createMarkmap } from "../../src/markmap/createMarkmap.js";
import {
    AREA_WEIGHTS,
    evaluateMarkdown,
    formatEvaluation
} from "../../src/markmap/evaluate.js";
import { qualityFeedback } from "../../src/mcp/tools/markmap-tools.js";

const TODAY = new Date(2026, 9, 20);

function evaluate(markdown: string) {
    return evaluateMarkdown(markdown, { today: TODAY });
}

/** A map that follows every rule: header, short labels, structured details. */
function goodMap(): string {
    const lines = [
        "---",
        "title: Sample",
        "description: A well formed map",
        "date: 2026-10-20",
        "---",
        "",
        "# Sample"
    ];
    for (let s = 1; s <= 4; s++) {
        lines.push(`## Section ${s}`);
        lines.push(
            "  > **Role**: groups the items below",
            "  > **Basis**: the source document"
        );
        for (let i = 1; i <= 4; i++) {
            lines.push(`- Item ${s}.${i}`);
            lines.push(`  > Short note ${s}.${i}`);
            lines.push(`  - Part ${s}.${i}.a`);
            lines.push(`  - Part ${s}.${i}.b`);
        }
    }
    return lines.join("\n");
}

describe("evaluateMarkdown", () => {
    it("gives the same result for the same Markdown", () => {
        expect(evaluate(goodMap())).toEqual(evaluate(goodMap()));
    });

    it("grades a map that follows the rules A", () => {
        const result = evaluate(goodMap());
        expect(result.grade).toBe("A");
        expect(result.score).toBeGreaterThanOrEqual(90);
        expect(result.qualityCheck.passes).toBe(true);
    });

    it("scores every area between 0 and 100 or marks it not applicable", () => {
        const result = evaluate(goodMap());
        for (const area of Object.values(result.areas)) {
            if (area.score !== null) {
                expect(area.score).toBeGreaterThanOrEqual(0);
                expect(area.score).toBeLessThanOrEqual(100);
            }
        }
        expect(Object.keys(result.areas).sort()).toEqual(
            Object.keys(AREA_WEIGHTS).sort()
        );
    });

    it("handles an empty document", () => {
        const result = evaluate("");
        expect(result.score).toBe(0);
        expect(result.improvements).toEqual([]);
        expect(result.areas.details.score).toBeNull();
    });

    it("leaves shape and header unscored for a tiny map", () => {
        const result = evaluate("# T\n- a\n- b");
        expect(result.areas.shape.score).toBeNull();
        expect(result.areas.header.score).toBeNull();
    });
});

describe("details area", () => {
    it("reports a map without details with the sections to start from", () => {
        const lines = ["# Big"];
        for (let s = 1; s <= 5; s++) {
            lines.push(`## Section ${s}`);
            for (let i = 1; i <= 5; i++) lines.push(`- Item ${s}.${i}`);
        }
        const result = evaluate(lines.join("\n"));
        expect(result.areas.details.score).toBe(0);
        const improvement = result.improvements.find(
            (i) => i.area === "details"
        );
        expect(improvement?.lines).toContain(2);
        expect(improvement?.message).toContain("0 of");
    });

    it("scores more details higher", () => {
        const bare = evaluate(
            "# T\n## A\n- a1\n- a2\n- a3\n## B\n- b1\n- b2\n- b3"
        );
        const described = evaluate(
            "# T\n## A\n  > about A\n- a1\n  > note\n- a2\n  > note\n- a3\n## B\n  > about B\n- b1\n  > note\n- b2\n- b3"
        );
        expect(described.areas.details.score as number).toBeGreaterThan(
            bare.areas.details.score as number
        );
    });
});

describe("detailStructure area", () => {
    const paragraph = "x".repeat(40) + " " + "word ".repeat(20);

    it("flags long paragraph details with their lines", () => {
        const result = evaluate(
            `# T\n## A\n- one\n  > ${paragraph}\n- two\n  > **Role**: a\n  > **Basis**: b\n  > ${paragraph}\n- three`
        );
        const improvement = result.improvements.find(
            (i) => i.area === "detailStructure"
        );
        expect(result.areas.detailStructure.score).toBeLessThan(100);
        expect(improvement?.lines).toEqual([3]);
    });

    it("is not applicable when no node has a detail", () => {
        const result = evaluate("# T\n- a\n- b\n- c");
        expect(result.areas.detailStructure.score).toBeNull();
    });
});

describe("labels area", () => {
    it("flags labels that carry an explanation", () => {
        const heavy = `- Cache — ${"explains how the cache works in great detail ".repeat(3)}`;
        const result = evaluateMarkdown(`# T\n## A\n${heavy}\n- plain`, {
            autoFix: false,
            today: TODAY
        });
        const improvement = result.improvements.find(
            (i) => i.area === "labels"
        );
        expect(result.areas.labels.metrics.heavyLabels).toBe(1);
        expect(improvement?.lines).toEqual([3]);
    });

    it("notes that the converter splits such labels when it can fix them", () => {
        const heavy = `- Cache — ${"explains how the cache works in great detail ".repeat(3)}`;
        const result = evaluate(`# T\n## A\n${heavy}\n- plain`);
        expect(result.areas.labels.metrics.heavyLabels).toBe(0);
        expect(result.hints.join(" ")).toContain("were split");
    });

    it("flags repeated sibling labels", () => {
        const result = evaluate("# T\n## A\n- same\n- same\n- other");
        expect(result.areas.labels.metrics.duplicateSiblings).toBe(1);
    });
});

describe("shape area", () => {
    it("penalises a flat map", () => {
        const flat = evaluate(
            "# T\n" +
                Array.from({ length: 12 }, (_, i) => `- item ${i}`).join("\n")
        );
        const nested = evaluate(goodMap());
        expect(flat.areas.shape.score as number).toBeLessThan(
            nested.areas.shape.score as number
        );
    });

    it("penalises chains of single children", () => {
        const chain = evaluate(
            "# T\n## A\n- a\n  - b\n    - c\n      - d\n## B\n- e\n  - f\n    - g\n## C\n- h\n- i"
        );
        expect(chain.areas.shape.metrics.singleChildParents).toBeGreaterThan(2);
    });

    it("flags nodes with more than 12 children", () => {
        const wide = evaluate(
            "# T\n## A\n" +
                Array.from({ length: 14 }, (_, i) => `- item ${i}`).join("\n")
        );
        expect(wide.areas.shape.metrics.wideParents).toBe(1);
    });
});

describe("header area", () => {
    const body = Array.from({ length: 12 }, (_, i) => `- item ${i}`).join("\n");

    it("scores full, half and no header", () => {
        const none = evaluate(`# T\n## A\n${body}`);
        const half = evaluate(`---\ntitle: T\n---\n# T\n## A\n${body}`);
        const full = evaluate(
            `---\ntitle: T\ndescription: D\n---\n# T\n## A\n${body}`
        );
        expect(none.areas.header.score).toBe(0);
        expect(half.areas.header.score).toBe(60);
        expect(full.areas.header.score).toBe(100);
    });
});

describe("hygiene area", () => {
    it("flags paragraphs the renderer drops", () => {
        const result = evaluate("# T\n\nA loose paragraph.\n\n## A\n- a\n- b");
        expect(result.areas.hygiene.metrics.droppedParagraphs).toBe(1);
        expect(
            result.improvements.find((i) => i.area === "hygiene")?.lines
        ).toEqual([3]);
    });

    it("flags a stale front matter date", () => {
        const result = evaluate(
            "---\ntitle: T\ndescription: D\ndate: 2020-01-01\n---\n# T\n- a\n- b"
        );
        expect(result.areas.hygiene.score).toBeLessThan(100);
    });

    it("flags bare URLs", () => {
        const result = evaluate("# T\n- see https://example.com/x\n- b");
        expect(result.areas.hygiene.metrics.bareUrls).toBe(1);
    });
});

describe("feature use", () => {
    it("reports tasks, links and images without scoring them", () => {
        const plain = evaluate(goodMap());
        const featured = evaluate(
            goodMap() +
                "\n- [ ] open task\n- [x] done task\n- [link](https://example.com)"
        );
        expect(featured.info.tasks).toBe(2);
        expect(featured.info.links).toBeGreaterThanOrEqual(1);
        expect(featured.score).toBeGreaterThanOrEqual(plain.score - 2);
    });
});

describe("qualityCheck", () => {
    it("says a large map without details would be rejected", () => {
        const lines = ["# Big", "## S"];
        for (let i = 0; i < 25; i++) lines.push(`- item ${i}`);
        const result = evaluate(lines.join("\n"));
        expect(result.qualityCheck.passes).toBe(false);
        expect(result.qualityCheck.problems[0].code).toBe("no-details");
    });
});

describe("formatEvaluation", () => {
    it("keeps the compact form small and the full form complete", () => {
        const lines = ["# Big"];
        for (let s = 1; s <= 8; s++) {
            lines.push(`## Section ${s}`);
            for (let i = 1; i <= 8; i++) lines.push(`- Item ${s}.${i}`);
        }
        const result = evaluate(lines.join("\n"));
        const compact = formatEvaluation(result, "compact");
        const full = formatEvaluation(result, "full");
        expect(JSON.stringify(compact).length).toBeLessThan(2500);
        expect(compact.areaScores).toBeDefined();
        expect((compact.improvements as unknown[]).length).toBeLessThanOrEqual(
            5
        );
        expect(full.areas).toBeDefined();
        expect(full.hints).toBeDefined();
    });

    it("is advice: the text says so", () => {
        expect(evaluate(goodMap()).advisory).toContain("not requirements");
    });
});

describe("conversion", () => {
    it("attaches the evaluation to a converted map and to the feedback", async () => {
        const result = await createMarkmap({
            content: goodMap(),
            quality: "enforce"
        });
        expect(result.evaluation.grade).toBe("A");
        const feedback = qualityFeedback(
            result.quality,
            "enforce",
            result.evaluation
        );
        expect((feedback.evaluation as { score: number }).score).toBe(
            result.evaluation.score
        );
    });
});
