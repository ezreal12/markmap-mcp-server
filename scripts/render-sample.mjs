// Dev helper: render a Markdown file to a standalone mind map HTML file.
// Usage: node scripts/render-sample.mjs <input.md> <output.html> [--offline]
import { promises as fs } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

import { createMarkmap } from "../build/markmap/createMarkmap.js";

const [input, output, ...flags] = process.argv.slice(2);
if (!input || !output) {
    console.error(
        "usage: render-sample.mjs <input.md> <output.html> [--offline]"
    );
    process.exit(1);
}
const content = await fs.readFile(resolve(input), "utf8");
const { filePath } = await createMarkmap({
    content,
    output: resolve(output),
    offline: flags.includes("--offline")
});
console.log(filePath);
