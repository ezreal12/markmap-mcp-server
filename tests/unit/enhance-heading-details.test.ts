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
