import { promises as fs } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { afterAll, describe, expect, it } from "vitest";

import { createMarkmap } from "../../src/markmap/createMarkmap.js";

const dir = join(tmpdir(), `markmap-test-${process.pid}`);

async function render(markdown: string): Promise<string> {
    await fs.mkdir(dir, { recursive: true });
    const { content } = await createMarkmap({
        content: markdown,
        output: join(dir, "out.html")
    });
    return content;
}

afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
});

describe("createMarkmap", () => {
    it("injects the enhancement layer and export API", async () => {
        const html = await render("# Root\n- a\n- b");
        expect(html).toContain('id="mme-style"');
        expect(html).toContain('id="mme-client"');
        expect(html).toContain("window.mmExport");
        expect(html).not.toContain("mm-export-toolbar");
    });

    it("uses the front matter title for <title> and the header", async () => {
        const html = await render(
            "---\ntitle: My Map\ndescription: About it\n---\n# Root\n- a"
        );
        expect(html).toContain("<title>My Map</title>");
        expect(html).toContain('"title":"My Map"');
        expect(html).toContain('"description":"About it"');
    });

    it("falls back to the root text for the title, without badges", async () => {
        const html = await render("# Root text\n- a\n- b");
        expect(html).toContain("<title>Root text</title>");
    });

    it("escapes hostile front matter so it cannot break out of scripts", async () => {
        const html = await render(
            '---\ntitle: "</script><script>window.__x=1</script>"\n---\n# R\n- a'
        );
        expect(html).not.toContain("<script>window.__x=1</script>");
        expect(html).toContain("<title>&lt;/script&gt;");
    });

    it("lets front matter override view defaults", async () => {
        const html = await render(
            "---\nmarkmap:\n  maxWidth: 500\n  initialExpandLevel: 3\n---\n# R\n- a"
        );
        expect(html).toContain('"maxWidth":500');
        expect(html).toContain('"initialExpandLevel":3');
        expect(html).toContain('"mobileLevel":null');
    });

    it("keeps the original markdown for copy", async () => {
        const html = await render("# Root\n- keep me");
        expect(html).toContain('id="original-markdown"');
        expect(html).toContain("keep me");
    });
});
