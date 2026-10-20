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

describe("createMarkmap quality check", () => {
    const flat = `# T\n${Array.from({ length: 25 }, (_, i) => `- item ${i}`).join("\n")}`;

    it("rejects before writing anything when enforcing", async () => {
        await fs.mkdir(dir, { recursive: true });
        const output = join(dir, "rejected.html");
        await expect(
            createMarkmap({ content: flat, output, quality: "enforce" })
        ).rejects.toMatchObject({ name: "QualityCheckError" });
        await expect(fs.access(output)).rejects.toThrow();
    });

    it("creates the map and still reports the problems otherwise", async () => {
        await fs.mkdir(dir, { recursive: true });
        for (const quality of ["warn", "off"] as const) {
            const output = join(dir, `${quality}.html`);
            const result = await createMarkmap({
                content: flat,
                output,
                quality
            });
            await fs.access(output);
            expect(result.quality.problems.map((p) => p.code)).toEqual([
                "no-details"
            ]);
        }
    });

    it("accepts a map whose details carry the explanations", async () => {
        await fs.mkdir(dir, { recursive: true });
        const content = `# T\n${Array.from({ length: 25 }, (_, i) => `- item ${i}\n  > **Role**: x\n  >\n  > - a\n  > - b`).join("\n")}`;
        const result = await createMarkmap({
            content,
            output: join(dir, "ok.html"),
            quality: "enforce"
        });
        expect(result.quality.problems).toEqual([]);
    });
});

describe("lists under a heading that has a quote", () => {
    it("keeps the list and the heading's detail", async () => {
        const html = await render(
            "# Title\n\n> - detail one\n> - detail two\n\n- first item\n  > ![shot](https://a.example/p.png)\n- second item\n- third item\n\n## Next\n- later"
        );
        for (const text of [
            "first item",
            "second item",
            "third item",
            "later"
        ]) {
            expect(html).toContain(text);
        }
        expect(html).toContain("detail one");
        expect(html).toContain("https://a.example/p.png");
    });
});
