import { describe, expect, it } from "vitest";

import type { MarkmapMcpContext } from "../../src/mcp/tools/context.js";
import {
    INPUT_PATH_DESCRIPTION,
    MARKDOWN_PARAM_DESCRIPTION,
    SERVER_INSTRUCTIONS,
    SKIP_QUALITY_DESCRIPTION,
    buildMarkdownToolDescription,
    buildOrganizePrompt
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

    it("names every interactive feature an agent must relay to the user", () => {
        const text = buildMarkdownToolDescription(contexts[0]);
        for (const phrase of [
            "searches node labels and details",
            "Level menu",
            "open tasks",
            "Export menu",
            "fold",
            "side-panel",
            "arrow keys"
        ]) {
            expect(text).toContain(phrase);
        }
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
            "Detail structure",
            "do not write a paragraph",
            "table",
            "labelled lines",
            "even when the user asks to include everything"
        ]) {
            expect(MARKDOWN_PARAM_DESCRIPTION).toContain(token);
        }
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
