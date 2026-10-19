import { describe, expect, it } from "vitest";

import { htmlToText } from "../../src/markmap/enhance/text.js";

describe("htmlToText", () => {
    it("strips tags and collapses whitespace", () => {
        expect(htmlToText("<p>a  <b>b</b>\n c</p>")).toBe("a b c");
    });

    it("decodes numeric and named character references", () => {
        expect(htmlToText("&#xb8e8;&#xd2b8; &amp; &lt;x&gt; &#65;")).toBe(
            "루트 & <x> A"
        );
    });

    it("leaves unknown references untouched", () => {
        expect(htmlToText("&unknown;")).toBe("&unknown;");
    });
});
