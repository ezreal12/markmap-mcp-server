import { describe, expect, it } from "vitest";

import { extractHeadingDetails } from "../../src/markmap/enhance/headingDetails.js";

const render = (md: string) => `<p>${md}</p>`;

describe("extractHeadingDetails", () => {
    it("reads the blockquote that directly follows a heading", () => {
        const md = "# Title\n> first\n> second\n\n## Next\ntext";
        const details = extractHeadingDetails(md, render);
        expect(details.get(0)).toBe("<p>first\nsecond</p>");
        expect(details.has(4)).toBe(false);
    });

    it("reads the blockquote after blank lines below a heading", () => {
        const md = "# Title\n\n> intro\n\n## Next\n\n\n> more\n- item";
        const details = extractHeadingDetails(md, render);
        expect(details.get(0)).toBe("<p>intro</p>");
        expect(details.get(4)).toBe("<p>more</p>");
    });

    it("does not reach past text that follows the blank lines", () => {
        const md = "# Title\n\ntext\n> quote";
        expect(extractHeadingDetails(md, render).size).toBe(0);
    });

    it("keys by 0-based line index including front matter", () => {
        const md = "---\ntitle: x\n---\n# H\n> d";
        expect(extractHeadingDetails(md, render).get(3)).toBe("<p>d</p>");
    });

    it("ignores headings and quotes inside fenced code", () => {
        const md = "```\n# not a heading\n> not a quote\n```";
        expect(extractHeadingDetails(md, render).size).toBe(0);
    });

    it("ignores blockquotes that do not follow a heading", () => {
        expect(extractHeadingDetails("text\n> quote", render).size).toBe(0);
    });

    it("handles CRLF line endings", () => {
        const md = "# H\r\n> d\r\n";
        expect(extractHeadingDetails(md, render).get(0)).toBe("<p>d</p>");
    });
});
