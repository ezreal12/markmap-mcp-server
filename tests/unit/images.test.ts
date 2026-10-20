import { promises as fs } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { pathToFileURL } from "url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createMarkmap } from "../../src/markmap/createMarkmap.js";

// 1x1 transparent PNG
const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64"
);
const dir = join(tmpdir(), `markmap-images-${process.pid}`);
const docs = join(dir, "docs");

async function build(content: string, baseDir?: string) {
    const result = await createMarkmap({
        content,
        output: join(dir, `out-${Math.random().toString(36).slice(2)}.html`),
        offline: true,
        baseDir
    });
    return { html: result.content, hints: result.quality.hints };
}

beforeAll(async () => {
    await fs.mkdir(docs, { recursive: true });
    await fs.writeFile(join(docs, "shot.png"), PNG);
    await fs.writeFile(join(docs, "note.txt"), "not an image");
});
afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
});

describe("local images", () => {
    it("embeds an image given relative to the Markdown file", async () => {
        const { html, hints } = await build("# T\n- ![shot](shot.png)", docs);
        expect(html).toContain("data:image/png;base64,");
        expect(html).not.toContain('src="shot.png"');
        expect(hints.join(" ")).not.toContain("not found");
    });

    it("tries the working directory when the Markdown file's folder fails", async () => {
        const cwd = process.cwd();
        process.chdir(dir);
        try {
            const { html } = await build("# T\n- ![shot](docs/shot.png)", docs);
            expect(html).toContain("data:image/png;base64,");
        } finally {
            process.chdir(cwd);
        }
    });

    it("embeds absolute paths and file URLs", async () => {
        const abs = join(docs, "shot.png");
        const first = await build(`# T\n- ![a](${abs})`);
        expect(first.html).toContain("data:image/png;base64,");
        const second = await build(`# T\n- ![a](${pathToFileURL(abs).href})`);
        expect(second.html).toContain("data:image/png;base64,");
    });

    it("embeds images inside node details too", async () => {
        const { html } = await build(
            "# T\n- item\n  > ![in detail](docs/shot.png)\n  >\n  > - x",
            dir
        );
        expect(html).toContain("data:image/png;base64,");
    });

    it("leaves http(s) URLs alone", async () => {
        const { html } = await build(
            "# T\n- ![remote](https://example.com/a.png)"
        );
        expect(html).toContain("https://example.com/a.png");
    });

    it("tells the agent when an image cannot be found", async () => {
        const { html, hints } = await build(
            "# T\n- ![gone](missing/none.png)",
            docs
        );
        expect(html).toContain("missing/none.png");
        expect(hints.join(" ")).toContain(
            'Image "missing/none.png" was not found'
        );
        expect(hints.join(" ")).toContain("absolute path");
    });

    it("does not read files that are not images", async () => {
        const { html, hints } = await build("# T\n- ![t](note.txt)", docs);
        expect(html).not.toContain("data:text");
        expect(hints.join(" ")).toContain("not a png, jpg, gif, webp or svg");
    });

    it("skips images over the size limit and says so", async () => {
        await fs.writeFile(
            join(docs, "big.png"),
            Buffer.alloc(3 * 1024 * 1024 + 1)
        );
        const { html, hints } = await build("# T\n- ![big](big.png)", docs);
        expect(html).not.toContain("data:image/png;base64,AAAA");
        expect(hints.join(" ")).toContain("too large to embed");
    });
});
