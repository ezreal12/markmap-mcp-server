// Copies non-TypeScript runtime assets (browser CSS/JS) next to the compiled output.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("build/markmap/enhance", { recursive: true });
cpSync("src/markmap/enhance/assets", "build/markmap/enhance/assets", {
    recursive: true
});
