# Markmap MCP Server

![Sample Mindmap](./docs/markmap.svg)

[![NPM Version](https://img.shields.io/npm/v/@jinzcdev/markmap-mcp-server.svg)](https://www.npmjs.com/package/@jinzcdev/markmap-mcp-server)
[![NPM Downloads](https://img.shields.io/npm/dm/@jinzcdev/markmap-mcp-server.svg)](https://www.npmjs.com/package/@jinzcdev/markmap-mcp-server)
[![GitHub License](https://img.shields.io/github/license/jinzcdev/markmap-mcp-server.svg)](LICENSE)
[![中文文档](https://img.shields.io/badge/简体中文-查看-blue)](README_zh-CN.md)
[![Stars](https://img.shields.io/github/stars/jinzcdev/markmap-mcp-server)](https://github.com/jinzcdev/markmap-mcp-server)

Markmap MCP Server is based on the [Model Context Protocol (MCP)](https://modelcontextprotocol.io/introduction). It converts Markdown into interactive mind maps using [markmap](https://github.com/markmap/markmap), and can optionally export **PNG / JPG / SVG on the server** for Agent-friendly delivery. Generation runs **locally** — no third-party API keys required.

## Features

- **Markdown → Mind Map**: Convert Markdown (headings + nested lists) to interactive HTML mind maps
- **Agent-friendly returns**: Return a file path, inline HTML, and/or image content (configured at startup)
- **Server-side export**: Export PNG / JPG / SVG via Playwright for chat/inline preview
- **Browser preview**: Configurable open behavior — always, never, or agent-decided (startup setting)
- **Browser export menu**: When viewing HTML, also export PNG/JPG/SVG or copy Markdown from the page UI
- **Enhanced template**: Depth-aware typography, wrapped long text, readable code/tables/images, hover cards, a node detail panel, search, level controls and keyboard/screen-reader navigation (see below)
- **Offline HTML**: Startup `--offline` inlines assets so the page works without CDN access
- **Completeness score**: `evaluate_markdown` scores a Markdown outline with fixed rules (no AI); conversions return the same score as advice
- **File workflows**: Read from `inputPath`, list recent outputs, clean up old files
- **Privacy-first**: Fully local conversion; no cloud mind-map API

## Enhanced template

The generated HTML adds the following on top of stock markmap. Everything is optional and degrades to a plain mind map when the Markdown does not use it.

| Markdown                                                                        | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Indented blockquote under a list item, or a blockquote directly under a heading | Node **details**: hover card, `ⓘ` marker, and the side panel (bottom sheet on phones). Click a label to select it; click the circle to fold/unfold                                                                                                                                                                                                                                                                                                                          |
| `- [x] done` / `- [ ] todo`                                                     | Checkboxes, per-branch progress (`2/3`), and an "Open tasks only" filter in the **Level** menu (shown when the map has tasks)                                                                                                                                                                                                                                                                                                                                               |
| More than 8 siblings                                                            | The first 6 stay visible and a dashed "+N more" button (a leaf next to its siblings, never a parent) reveals the rest in the same column; a matching "N fewer" button folds them again. Search and panel links expand the group automatically                                                                                                                                                                                                                               |
| Folded branch                                                                   | `+N` badge with the number of hidden descendants; hover shows a preview                                                                                                                                                                                                                                                                                                                                                                                                     |
| Front matter `title` / `description` / `author` / `date`                        | `title` sets the page `<title>`. With `title` or `description`, a header card shows them with `author` and `date`                                                                                                                                                                                                                                                                                                                                                           |
| Front matter `markmap:` (e.g. `maxWidth`, `initialExpandLevel`)                 | Overrides the defaults (`maxWidth: 320`, `initialExpandLevel: 6`)                                                                                                                                                                                                                                                                                                                                                                                                           |
| Links / images                                                                  | Links open in a new tab; images are capped in size, click to enlarge in the side panel, `alt` becomes a caption (a warning is logged when `alt` is missing). Local image files (absolute, relative to the Markdown file, or relative to the server's working directory) are embedded in the HTML as data URIs (png, jpg, gif, webp, svg; up to 3 MB each, 12 MB in total), so the page shows them wherever it is opened. A path that cannot be found is reported in `hints` |

Menus (top right): **Level** shows 1–4 levels, expands all, or filters to open tasks; **Export** saves PNG/JPG/SVG or copies the Markdown. Search (`/` or `Ctrl/Cmd+K`) matches node labels and details, not checkbox status.

The HTML loads d3 and markmap from a CDN, so viewing needs network access, unless the server runs with `--offline` (assets are inlined).

Keyboard: `Enter`/`Shift+Enter` next/previous match, arrow keys move through the tree (`→` expand/enter, `←` collapse/parent), `Enter` opens the panel, `Space` folds, `Esc` closes. Nodes are exposed as an ARIA `tree`. On phones (≤640px) only the first two levels are shown initially.

Development: `npm run build` copies the browser assets (`src/markmap/enhance/assets`) next to the compiled output, and `node scripts/render-sample.mjs tests/fixtures/showcase.md out.html` renders a sample page without running the MCP server.

## Quality check: details are required

Agents tend to write a report for reading, put every fact in a node label and skip every feature above. The server therefore checks the Markdown before it creates a map. Maps of 20+ nodes are **rejected** (`isError: true`, nothing written) with a guide on what to rewrite when they have:

| Problem       | Rule                                                                                                                                                                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No details    | A map of 20+ nodes needs at least one node detail                                                                                                                                                                                                                                                           |
| Heavy labels  | Labels over 80 characters, or `label — explanation` with an explanation over 50 characters, are tolerated for at most 10% of nodes. A label joined to its explanation with a dash, `: ` or ` (` is split automatically: the label stays and the explanation becomes the node's detail (reported in `hints`) |
| Prose details | A detail longer than 100 characters must be made of at least two parts: a list with 2+ items, a table, a code block or 2+ bold labels (`**Role**: …`; bold words inside a sentence do not count). One sentence, one labelled line or a one-item list is still a paragraph                                   |

The server never prescribes a detail format. It only requires that the agent organises each detail in a structure it designs to fit the content: a table, labelled lines, a numbered list, a code block, or a combination. The rejection states the rules and lists **every** offending node as `L<line> | <label> ▸ <detail as written>` (1-based lines of the submitted Markdown, front matter included; from the end of the file to the start, so fixing in that order keeps the other line numbers valid; up to 60 entries plus the remaining line numbers). It also tells the agent to fix exactly those lines instead of bulk-converting the file with a regex, and that a document accepted by an older version is checked by the same rules. It says that this holds even when the user asks to "include everything": the content moves from the label into a detail, nothing is dropped.

**What the server fixes for you** (each case is reported in `hints`, and none of it happens when the check is `off`):

- `- label — explanation`, `- label: explanation` and `- label (…)` with a heavy label: the label stays short and the explanation becomes the node's detail.
- `- > text` (a quote inside a list item): attached to the parent node as its detail, several of them as a list.
- A list, table, code block or image directly under a heading that also has sub-headings. markmap itself drops these silently (a node keeps either sub-headings or its own list, never both); the server keeps them. This one also applies with the check `off`.

What the server cannot fix, it reports: blocks above the first heading, and text paragraphs outside list items (markmap drops both).

A successful result also reports what the map uses (`quality`: nodes, details, structured details, tasks, links, images), advisory `hints` (a missing front matter title, an image that was not found, checkboxes used for facts instead of work items, a front matter `date` that is not today's date) and `usage`: the controls the user really has, for the agent to relay instead of describing features from memory.

- `--quality enforce|warn|off` / `MARKMAP_QUALITY` sets the server behaviour (default `enforce`; `warn` creates the map and reports the problems in `warnings`).
- While enforcing, the tool accepts `skipQualityCheck: true`. Its description limits it to users who explicitly ask for a plain conversion.

Details are written as an indented blockquote under the node. Tables, lists, code blocks, bold, inline code and links render in the hover preview and the side panel:

```markdown
- Authentication
  > | Item   | Value            |
  > | ------ | ---------------- |
  > | Method | capability token |
  >
  > - **Basis**: `SECURITY.md:12`
```

## Prerequisites

1. Node.js **v20 or above**
2. For **server-side image export** (`format: png|jpg|svg`): install Playwright and Chromium

```bash
npm install playwright
npx playwright install chromium
```

(`playwright` is an optional dependency of this package.)

## Installation

```bash
# Install from npm
npm install @jinzcdev/markmap-mcp-server -g

# Basic run
npx -y @jinzcdev/markmap-mcp-server

# Specify output directory and auto-open in browser
npx -y @jinzcdev/markmap-mcp-server --output /path/to/output/directory --open always
```

### Docker

```bash
docker build -t markmap-mcp-server .
docker run --rm -i \
  -v /path/to/output:/data/markmap \
  -e MARKMAP_DIR=/data/markmap \
  markmap-mcp-server
```

Or clone and run locally:

```bash
git clone https://github.com/jinzcdev/markmap-mcp-server.git
cd markmap-mcp-server
npm install && npm run build
# Optional: enable server-side image export
npx playwright install chromium
node build/index.js
```

## Usage

Add the following configuration to your MCP client (Cursor / Claude Desktop / etc.):

```json
{
  "mcpServers": {
    "markmap": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@jinzcdev/markmap-mcp-server"],
      "env": {
        "MARKMAP_DIR": "/path/to/output/directory",
        "MARKMAP_OPEN": "never",
        "MARKMAP_RETURN_MODE": "path"
      }
    }
  }
}
```

### Server preferences (CLI / env)

These are decided when the server starts — **not** tool arguments:

| Preference       | CLI               | Env                   | Values                                                    | Default          |
| ---------------- | ----------------- | --------------------- | --------------------------------------------------------- | ---------------- |
| Output directory | `--output` / `-o` | `MARKMAP_DIR`         | any directory path                                        | `~/.markmap-mcp` |
| Open in browser  | `--open [mode]`   | `MARKMAP_OPEN`        | `always` \| `never` \| `agent` (bare `--open` = `always`) | `never`          |
| Return mode      | `--return-mode`   | `MARKMAP_RETURN_MODE` | `path` \| `content` \| `both`                             | `path`           |
| Offline HTML     | `--offline`       | `MARKMAP_OFFLINE`     | `true` \| `false` (CLI: pass `--offline` to enable)       | `false`          |
| Quality check    | `--quality`       | `MARKMAP_QUALITY`     | `enforce` \| `warn` \| `off`                              | `enforce`        |

CLI flags override environment variables. `--output` overrides `MARKMAP_DIR`.

**`--open`:** bare `--open` means `always`. You may also pass `--open always|never|agent`. An invalid value exits with an error. Without the flag, `MARKMAP_OPEN` is used (default `never`).

**Return mode:**

| Mode      | Meaning                                                                 |
| --------- | ----------------------------------------------------------------------- |
| `path`    | Paths JSON only (`htmlFilePath` + `filePath`)                           |
| `content` | Inline content only (raw HTML text, or a base64 image block) — no paths |
| `both`    | Paths JSON plus inline content                                          |

Generated HTML always includes the markmap toolbar, English export labels, and fully expanded nodes.

### Example prompts

- “Summarize this design doc as a mind map.”
- “Convert `./notes/architecture.md` to a mind map.”
- “Generate a PNG mind map of this outline for the chat.”

## Recommended: use with Superpowers

This server works on its own. When you drive it from an LLM coding agent (Claude Code, OpenAI Codex, OpenCode, ...) we **recommend** also installing [obra/superpowers](https://github.com/obra/superpowers) (MIT), a skills framework that guides agents through brainstorming, planning, test-driven development and review. Those workflows produce structured outlines and plans, which is exactly the kind of content this server turns into mind maps (see [Enhanced template](#enhanced-template) for the Markdown extras that make the maps richer).

Superpowers is **optional** and is **not bundled** with this project; install it separately in each agent you use:

| Agent        | Install                                                                                                                                                                       |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code  | `/plugin install superpowers@claude-plugins-official` (or `/plugin marketplace add obra/superpowers-marketplace`, then `/plugin install superpowers@superpowers-marketplace`) |
| OpenAI Codex | Codex app: Plugins → Coding → Superpowers → `+`. Codex CLI: run `/plugins`, search `superpowers`, choose **Install Plugin**                                                   |
| OpenCode     | Tell OpenCode: `Fetch and follow instructions from https://raw.githubusercontent.com/obra/superpowers/refs/heads/main/.opencode/INSTALL.md`                                   |

Other agents (Cursor, Gemini CLI, GitHub Copilot CLI, ...) are covered in the [Superpowers installation guide](https://github.com/obra/superpowers#installation). Install methods change over time, so treat that guide as the source of truth.

## Troubleshooting: an agent says the MCP is unavailable

Agents sometimes report that this server is "not loaded" when the real cause is how they called it. Check these first:

- **Call tools by their native name** — `markmap-dev_markdown_to_mindmap` (server name + `_` + tool name). In OpenCode, `skill_mcp` only reaches MCP servers declared by loaded skills, so it returns `MCP server "markmap-dev" not found` even when this server is connected. Disable it for a project with the OpenCode config `"tools": { "skill_mcp": false }`.
- **`list_mcp_resources` → "does not support resources"** is expected. This server exposes tools and prompts only, not resources.
- **Check the connection** with `claude mcp get markmap-dev` (Claude Code) or `opencode mcp list` (OpenCode), not with an unrelated tool's error.
- **Pass one input source** — `inputPath` for a file, or `markdown` for inline text. If both are given, `markdown` wins and the file is ignored.

Example OpenCode project config (`opencode.json`) that also keeps agents on the native tool:

```json
{
  "mcp": {
    "markmap-dev": {
      "type": "local",
      "command": [
        "node",
        "/absolute/path/to/markmap-mcp-server/build/index.js"
      ],
      "enabled": true,
      "timeout": 30000
    }
  },
  "tools": { "skill_mcp": false },
  "instructions": ["markmap-mcp-usage.md"]
}
```

`instructions` loads an extra file alongside `AGENTS.md`; put the tool-usage rules above in that file.

## Available Tools

### `markdown_to_mindmap`

Convert Markdown into an interactive mind map (and optionally an image).

| Parameter          | Type                              | Default | Description                                                                                                                           |
| ------------------ | --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `markdown`         | string                            | —       | Markdown content (required unless `inputPath` is set). Wins when both are provided.                                                   |
| `inputPath`        | string                            | —       | Absolute path to an **existing** local `.md` file. For new content pass `markdown` instead                                            |
| `format`           | `html` \| `png` \| `svg` \| `jpg` | `html`  | Output format. Image formats need Playwright                                                                                          |
| `filename`         | string                            | auto    | Output base name (sanitized; prefixed with `markmap-` if needed; reusing overwrites)                                                  |
| `skipQualityCheck` | boolean                           | `false` | Skips the quality check. Only for users who explicitly want a plain conversion. **Only exposed while the server enforces the check.** |
| `open`             | boolean                           | `false` | Whether to open the result in browser. **Only exposed when server open mode is `agent`** (`--open agent` / `MARKMAP_OPEN=agent`).     |

**Return (`returnMode=path`):**

```json
{
  "htmlFilePath": "/path/to/markmap-….html",
  "filePath": "/path/to/markmap-….html"
}
```

For image formats, `filePath` is the image path and `htmlFilePath` is still the HTML source.

**Return (`returnMode=content`):** Raw HTML text block, or an MCP `image` content block (base64) for png/jpg/svg — no paths JSON. Oversized HTML (≥200KB) falls back to paths JSON.

**Return (`returnMode=both`):** Paths JSON plus the inline content above.

> **Note:** Zoom, fold/unfold, search, the Level menu and the Export menu are part of the **HTML viewer**. Server-side `format: png|jpg|svg` is what agents can consume directly without a manual browser click.

### `evaluate_markdown`

Score a Markdown outline for completeness with fixed rules. No model is involved, so the same Markdown always gets the same result. Read-only: nothing is converted or written. The score is **advice**: it never rejects a map and no score is required.

| Parameter   | Type   | Description                                             |
| ----------- | ------ | ------------------------------------------------------- |
| `markdown`  | string | Markdown text to evaluate (wins when both are provided) |
| `inputPath` | string | Absolute path to a local `.md` file to evaluate         |

The result has an overall `score` (0-100) and `grade` (A 90+, B 75+, C 60+, D below), six scored `areas`, unscored `info`, `improvements` ordered by the points they would gain, `qualityCheck` and `hints`:

| Area              | Weight | What is measured                                                                                                                                |
| ----------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `details`         | 25     | Share of nodes that have a detail (full points at 35%, 15% for maps under 20 nodes) and of nodes with children that have one (30%)              |
| `detailStructure` | 20     | Share of details over 100 characters made of 2+ parts (list of 2+ items, table, code, 2+ bold labels); not applicable when no node has a detail |
| `labels`          | 15     | Labels that carry an explanation (`label — explanation`, over 80 characters), labels over 60 characters, repeated sibling labels                |
| `shape`           | 15     | Depth (3-6 levels is best), nodes with more than 12 children, nodes with a single child; not judged under 8 nodes                               |
| `header`          | 10     | Front matter `title` and `description` (100 with both, 60 with one); not judged under 10 nodes                                                  |
| `hygiene`         | 15     | Blocks markmap drops, paragraphs outside list items, bare URLs, empty labels, images without alt text, a front matter `date` that is not today  |

An area that does not apply is `null` and leaves the overall score. Tasks, links and images are reported in `info` but never scored, because whether a map needs them depends on its content. Every improvement lists the 1-based lines to look at. `qualityCheck.passes: false` means `markdown_to_mindmap` would reject this Markdown.

`markdown_to_mindmap` runs the same evaluation on what it converts and adds a compact `evaluation` to its response: grade, area scores, key statistics and the five largest improvements with up to eight lines each. Call `evaluate_markdown` for the complete report. The tool description tells the agent to report the grade and the main weakness, to fix only the listed lines, and not to pad the document to raise the score.

### `list_mindmaps`

List recent generated files in the output directory (newest first). Only files whose names start with `markmap` are included.

| Parameter | Type   | Default | Description                 |
| --------- | ------ | ------- | --------------------------- |
| `limit`   | number | `20`    | Max files to return (1–200) |

Returns `{outputDir, files: [{name, filePath, size, mtimeMs, mtime}]}`.

### `get_mindmap`

Retrieve a generated mind map file by its absolute path. Path must stay inside the configured output directory (path traversal denied).

| Parameter  | Type   | Default | Description                                        |
| ---------- | ------ | ------- | -------------------------------------------------- |
| `filePath` | string | —       | Absolute path to the mind map file (HTML or image) |

Returns JSON `{filePath, mimeType, size}`. For HTML/SVG under 200KB, also appends a text content block. PNG/JPG return metadata only (no image block) — re-export via `markdown_to_mindmap` with `format=png\|jpg` if pixels are needed.

### `cleanup_mindmaps`

Delete old (or all) generated mind map files.

| Parameter    | Type    | Default | Description                            |
| ------------ | ------- | ------- | -------------------------------------- |
| `maxAgeDays` | number  | `7`     | Delete files older than this many days |
| `all`        | boolean | `false` | If true, delete all markmap files      |
| `dryRun`     | boolean | `false` | If true, preview without deleting      |

### Prompt: `mindmap_from_content`

Helper prompt that asks the model to structure notes as Markdown, then call `markdown_to_mindmap`.

| Parameter | Type   | Default | Description                             |
| --------- | ------ | ------- | --------------------------------------- |
| `topic`   | string | —       | Topic or raw notes to organize as a map |

## Related Projects

| Project                                                                         | Description                                                                        |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **[MarkXMind Online](https://github.com/jinzcdev/markxmind)**                   | Create XMind mind maps with Markdown online. [Try it →](https://markxmind.js.org/) |
| **[Obsidian MarkXMind Plugin](https://github.com/jinzcdev/obsidian-markxmind)** | Render XMindMark syntax as XMind mind maps inside Obsidian.                        |

## License

This project is licensed under the [MIT](./LICENSE) License.
