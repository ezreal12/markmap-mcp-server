import { describe, expect, it } from "vitest";

import type { MarkmapMcpContext } from "../../src/mcp/tools/context.js";
import {
    EVALUATE_MARKDOWN_DESCRIPTION,
    INPUT_PATH_DESCRIPTION,
    MARKDOWN_PARAM_DESCRIPTION,
    SERVER_INSTRUCTIONS,
    SKIP_QUALITY_DESCRIPTION,
    buildMarkdownToolDescription,
    buildOrganizePrompt,
    buildUsageGuide
} from "../../src/mcp/tools/descriptions.js";

// Claude Code truncates tool descriptions at about 2,048 characters.
const TOOL_DESCRIPTION_LIMIT = 2000;

const contexts: MarkmapMcpContext[] = [];
for (const returnMode of ["path", "content", "both"] as const) {
    for (const open of ["always", "never", "agent"] as const) {
        for (const offline of [true, false]) {
            contexts.push({ output: "/tmp", open, returnMode, offline });
        }
    }
}

describe("markdown_to_mindmap description", () => {
    it.each(contexts.map((c) => [JSON.stringify(c), c] as const))(
        "fits the client limit for %s",
        (_name, context) => {
            expect(
                buildMarkdownToolDescription(context).length
            ).toBeLessThanOrEqual(TOOL_DESCRIPTION_LIMIT);
        }
    );

    it("sends the agent to the usage field instead of listing controls", () => {
        const text = buildMarkdownToolDescription(contexts[0]);
        expect(text).toContain("usage field");
        expect(text).toContain("invent no others");
    });

    it("points to the syntax reference", () => {
        const text = buildMarkdownToolDescription(contexts[0]);
        expect(text).toContain("markdown parameter");
    });

    it("states the authoring rules the quality check enforces", () => {
        const text = buildMarkdownToolDescription(contexts[0]);
        for (const phrase of [
            "short phrases",
            "node detail",
            "structure you design",
            "never a paragraph",
            "even if the user says to include everything",
            "rejected"
        ]) {
            expect(text).toContain(phrase);
        }
    });

    it("states the network requirement of the HTML", () => {
        const online = buildMarkdownToolDescription({
            output: "/tmp",
            open: "never",
            returnMode: "path",
            offline: false
        });
        const offline = buildMarkdownToolDescription({
            output: "/tmp",
            open: "never",
            returnMode: "path",
            offline: true
        });
        expect(online).toContain("needs network access");
        expect(offline).toContain("works offline");
    });
});

describe("markdown parameter description", () => {
    it("covers every Markdown feature with its exact syntax", () => {
        for (const token of [
            '"  > ..."',
            "- [x]",
            "- [ ]",
            "![alt text](url)",
            '"+N more"',
            "initialExpandLevel",
            "maxWidth",
            "title: Page title",
            "Detail rule",
            "at least two parts",
            "is a paragraph and is rejected",
            "table",
            "2+ bold labels",
            'No "label — explanation"',
            "even when the user asks to include everything"
        ]) {
            expect(MARKDOWN_PARAM_DESCRIPTION).toContain(token);
        }
    });

    it("shows no concrete date an agent could copy as today's date", () => {
        expect(MARKDOWN_PARAM_DESCRIPTION).not.toMatch(/\d{4}-\d{2}-\d{2}/);
        expect(MARKDOWN_PARAM_DESCRIPTION).toContain("<today, YYYY-MM-DD>");
    });

    it("tells agents that inputPath needs an existing file", () => {
        expect(INPUT_PATH_DESCRIPTION).toContain("EXISTING");
        expect(INPUT_PATH_DESCRIPTION).toContain("pass markdown");
    });

    it("stays readable as a single schema description", () => {
        expect(MARKDOWN_PARAM_DESCRIPTION.length).toBeLessThanOrEqual(2000);
    });

    it("warns against using the bypass to get past a rejection", () => {
        expect(SKIP_QUALITY_DESCRIPTION).toContain("ONLY");
        expect(SKIP_QUALITY_DESCRIPTION).toContain("fix the Markdown");
    });
});

describe("server instructions", () => {
    it("stays under the client limit and points to the tool", () => {
        expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(
            TOOL_DESCRIPTION_LIMIT
        );
        expect(SERVER_INSTRUCTIONS).toContain("markdown_to_mindmap");
    });
});

describe("mindmap_from_content prompt", () => {
    it("embeds the topic and the structuring rules", () => {
        const text = buildOrganizePrompt("회의 메모 원문");
        expect(text).toContain("회의 메모 원문");
        expect(text).toContain("- [ ]");
        expect(text).toContain("alt text");
        expect(text).toContain("htmlFilePath");
        expect(text).toContain("Do not write the detail as a paragraph");
    });
});

describe("usage guide", () => {
    const stats = {
        nodes: 50,
        details: 10,
        structuredDetails: 10,
        proseDetails: 0,
        heavyLabels: 0,
        tasks: 3,
        links: 2,
        images: 1
    };

    it("names every control the user really has", () => {
        const text = buildUsageGuide(stats);
        for (const phrase of [
            "Ctrl/Cmd+K to search node labels and details",
            "Level menu",
            "open tasks only",
            "Export menu",
            "fold or unfold",
            "Ctrl/Cmd+click does the whole subtree",
            "side panel",
            "enlarge",
            "links open in a new tab",
            "arrow keys",
            "bottom right zoom in, zoom out and fit"
        ]) {
            expect(text).toContain(phrase);
        }
    });

    it("says checkboxes are display-only", () => {
        expect(buildUsageGuide(stats)).toContain("only display status");
    });

    it("leaves out controls the map has no use for", () => {
        const text = buildUsageGuide({
            ...stats,
            details: 0,
            tasks: 0,
            links: 0,
            images: 0
        });
        for (const phrase of [
            "open tasks only",
            "side panel",
            "enlarge",
            "links open",
            "Checkboxes"
        ]) {
            expect(text).not.toContain(phrase);
        }
    });
});

describe("evaluate_markdown description", () => {
    it("fits the client limit", () => {
        expect(EVALUATE_MARKDOWN_DESCRIPTION.length).toBeLessThanOrEqual(
            TOOL_DESCRIPTION_LIMIT
        );
    });

    it("explains the areas, the advice-only nature and how to act", () => {
        for (const word of [
            "details",
            "detailStructure",
            "labels",
            "shape",
            "header",
            "hygiene",
            "improvements",
            "qualityCheck",
            "advice",
            "Never add padding"
        ]) {
            expect(EVALUATE_MARKDOWN_DESCRIPTION).toContain(word);
        }
    });

    it("is mentioned by the conversion tool and the server instructions", () => {
        expect(buildMarkdownToolDescription(contexts[0])).toContain(
            "evaluate_markdown"
        );
        expect(SERVER_INSTRUCTIONS).toContain("evaluate_markdown");
    });
});
