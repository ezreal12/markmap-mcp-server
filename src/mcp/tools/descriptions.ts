import type { MarkmapMcpContext } from "./context.js";

/**
 * Agent-facing text. Clients read these strings as the only guidance an agent
 * reliably gets, so they must explain every feature the generated HTML offers.
 *
 * Claude Code cuts a tool description at about 2,048 characters, so the tool
 * description stays short and the full Markdown syntax lives in the
 * `markdown` parameter description.
 */

/** Sent in the MCP initialize result; clients may or may not use it. */
export const SERVER_INSTRUCTIONS =
    "Markmap MCP server: turns Markdown outlines into interactive mind map HTML. " +
    "To visualize structured content call markdown_to_mindmap; its description and " +
    "the markdown parameter describe the syntax (details, tasks, front matter) and " +
    "the interactive features. Use mindmap_from_content to structure raw notes first.";

export const INPUT_PATH_DESCRIPTION =
    "Absolute path to an EXISTING local .md file. Use only when the file already exists (saves tokens for large content); it is not a place to write new content. For new content, pass markdown. Ignored when markdown is also provided.";

export const MARKDOWN_PARAM_DESCRIPTION = [
    "Full Markdown document (not a file path). Provide this or inputPath; if both are set, markdown wins.",
    'Structure: one "#" title, then "##" sections and nested "-" lists. 2-5 levels read best.',
    'Details: an indented quote under a list item ("  > text") or a quote directly under a heading becomes that node\'s detail, shown on hover and in the side panel. Bold, code and links work inside it.',
    'Tasks: "- [x] done" and "- [ ] open" show checkboxes, progress per branch (e.g. 2/3) and an "open tasks only" filter.',
    "Images: ![alt text](url). Alt text is required; it becomes the caption.",
    "Links open in a new tab.",
    'Sibling lists longer than 8 show the first 6 plus a "+N more" button that expands in place and folds back.',
    "Front matter (optional, first lines):",
    "---",
    "title: Page title",
    "description: One line about the map",
    "author: Name",
    "date: 2026-10-19",
    "markmap:",
    "  maxWidth: 320",
    "  initialExpandLevel: 6",
    "---",
    "title sets the page title; with title or description, the header shows title, description, then author and date. markmap options override the defaults (maxWidth 320; nodes at depth >= initialExpandLevel start folded)."
].join("\n");

export function buildMarkdownToolDescription(
    context: MarkmapMcpContext
): string {
    const { returnMode, open, offline } = context;
    const modeHint =
        returnMode === "path"
            ? "Paths JSON only — no inline content."
            : returnMode === "content"
              ? "Inline content only (raw HTML text <200KB, or base64 image block). No paths JSON; oversized HTML falls back to paths."
              : "Paths JSON plus inline content when eligible (HTML text <200KB, or base64 image block).";
    const openHint =
        open === "always"
            ? "The server always opens the result in the default browser."
            : open === "never"
              ? "The server never opens the browser."
              : "The server delegates to the agent — set the `open` parameter to control whether the browser opens.";
    const responseHint =
        returnMode === "content"
            ? "Inline content only (no paths JSON unless HTML is oversized)."
            : 'JSON {"htmlFilePath":"<path>","filePath":"<path>"} — htmlFilePath is always the HTML source; filePath is the primary artifact (HTML or image).';
    const network = offline
        ? "The HTML works offline (assets are inlined)."
        : "The HTML loads d3 and markmap from a CDN, so viewing needs network access (or run the server with --offline).";

    return `Convert a Markdown outline into an interactive mind map HTML file (optional PNG/JPG/SVG export).

Use for structured content (architecture, plans, notes, hierarchies) when the user asks to visualize, mindmap or diagram it. Not for flat text (restructure first), and not to list or read existing outputs (use list_mindmaps / get_mindmap).

Syntax (full reference in the markdown parameter): "#" title; "##" sections and nested "-" lists become branches; an indented "> " quote under an item is a hover and side-panel detail; "- [x]" and "- [ ]" add checkboxes and progress; front matter sets title and description; "markmap:" overrides view options.

Interactive HTML (tell the user how to use it): "/" or Ctrl/Cmd+K searches node labels and details (not checkbox status); the Level menu shows 1-4 levels, expands all, or filters to open tasks; the Export menu saves PNG/JPG/SVG or copies the Markdown; click a circle to fold or unfold, click a label for its details; arrow keys move through the tree. ${network}

Behavior: WRITES files under the output dir; reusing a filename overwrites. html is instant; png/svg/jpg need Playwright (npm install playwright && npx playwright install chromium). Local only, no API keys. Open mode=${open}: ${openHint}

Response: ${responseHint} Return mode=${returnMode}: ${modeHint} Errors: isError:true with {"error","message"}.`;
}

/** Prompt that asks the model to structure raw notes before rendering them. */
export function buildOrganizePrompt(topic: string): string {
    return `Organize the content below into a mind map source document, then call the markdown_to_mindmap tool with it.

Rules:
- One "#" title. Also set front matter title: and description:.
- Group items under "##" sections and nested "-" lists, 2-5 levels deep.
- Put longer explanations in an indented "> " quote under the item they belong to.
- Mark actionable items "- [ ]" (open) or "- [x]" (done) so progress shows.
- Give every image alt text.
- Keep every fact from the source; restructure it, do not drop content.

After the tool call, report the htmlFilePath and how to use the map: "/" searches, click a circle to fold, click a label for its details.

Content:
${topic}`;
}
