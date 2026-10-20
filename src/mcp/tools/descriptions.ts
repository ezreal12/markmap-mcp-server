import type { QualityStats } from "../../markmap/enhance/quality.js";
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
    "the interactive features. Write labels as short phrases and put explanations in structured " +
    "node details; maps without details are rejected, and a rejection lists the exact lines to fix. " +
    "Every request for a map needs a new call: maps and sources made earlier were checked under earlier rules. " +
    "The success response has a usage field with the real controls; relay it instead of describing features from memory. " +
    "Use mindmap_from_content to structure raw notes first. " +
    "evaluate_markdown scores a Markdown outline for completeness with fixed rules (advice only, no conversion); " +
    "markdown_to_mindmap returns a compact version of the same score in its evaluation field.";

export const INPUT_PATH_DESCRIPTION =
    "Absolute path to an EXISTING local .md file that is already written for the mind map (short labels, details under '> ' quotes). A general report, an analysis document, or a map source made for an older version of this server is checked by the current rules and is usually rejected: rewrite it first. For new content, pass markdown. Ignored when markdown is also provided.";

export const EVALUATE_MARKDOWN_DESCRIPTION = `Score a Markdown outline for mind map completeness with fixed rules (no AI: the same input always gets the same result). Read-only: nothing is converted or written.

Use it to check a draft before markdown_to_mindmap, or to review an existing source file. markdown_to_mindmap already returns a compact "evaluation" for what it converted; call this tool for the full report. It is optional, not a required step.

Input: markdown (the text) or inputPath (absolute path of a .md file); markdown wins if both are given.

Output JSON:
- score 0-100 and grade (A 90+, B 75+, C 60+, D below) with a one-line summary.
- areas: each has score (0-100, or null when it does not apply) and the metrics behind it. details 25%: share of nodes with a detail (target 35%). detailStructure 20%: details over 100 characters built from 2+ parts. labels 15%: short phrases with no explanation inside. shape 15%: 3-6 levels, at most 12 children per node, no single-child chains. header 10%: front matter title and description. hygiene 15%: no lost blocks, dropped paragraphs, bare URLs or empty nodes.
- info: nodes, depth, tasks, links, images. Reported, not scored: use tasks, links and images only where the content has them.
- improvements: ordered by gain (points the overall score would rise), each with a message and the 1-based lines to look at.
- qualityCheck: passes=false means markdown_to_mindmap would reject this Markdown (its response lists the exact lines).
- hints: the converter's notes (auto-fixes it would apply, content it would lose).

How to use: fix the top improvements on their listed lines, in place; evaluate again only after a large change. This is advice: a B is fine. Never add padding, filler content or invented checkboxes to raise the score, and do not bulk-rewrite the file. Tell the user the grade and the main weakness in a sentence.`;

export const EVALUATE_MARKDOWN_PARAM_DESCRIPTION =
    "Markdown text to evaluate (not a file path). Provide this or inputPath; if both are set, markdown wins.";

export const EVALUATE_INPUT_PATH_DESCRIPTION =
    "Absolute path to a local .md file to evaluate. Ignored when markdown is also provided.";

export const SKIP_QUALITY_DESCRIPTION =
    "Set true ONLY when the user explicitly asked for a plain conversion without node details. Skips the quality check that rejects maps of 20+ nodes with no details, explanations inside labels, or prose details. Never set it just to get past a rejection; fix the Markdown instead.";

export const MARKDOWN_PARAM_DESCRIPTION = [
    "Full Markdown document (not a file path). Provide this or inputPath; if both are set, markdown wins.",
    'Structure: one "#" title, then "##" sections and nested "-" lists. 2-5 levels read best.',
    'Labels: a short phrase, at most 80 characters (aim for 60). No "label — explanation": whatever follows a dash or colon goes into the detail (the server moves it there if you forget).',
    'Details: an indented quote under a list item ("  > ...") or under a heading is that node\'s detail (hover preview, full text in the side panel). All explanation, evidence, numbers and file:line go here, even when the user asks to include everything.',
    'Detail rule: one line of up to 100 characters is fine. Anything longer needs at least two parts, in a structure you design to fit the content: a bullet or numbered list of 2+ items, a table, a code block, or 2+ bold labels (**Role**: ..., **Basis**: ...). One sentence, one bullet or one labelled line over 100 characters is a paragraph and is rejected. Start every quote line with "> "; separate blocks with a ">" line.',
    'Tasks: "- [x] done" and "- [ ] open" show checkboxes, progress per branch (e.g. 2/3) and an "open tasks only" filter. Use them only for work items whose status changes; never for facts, files or descriptions.',
    "Images: ![alt text](url). Alt text is required; it becomes the caption. url is http(s) or a local file (absolute, or relative to the Markdown file or the server's working directory); local images are embedded.",
    'Links open in a new tab. Sibling lists longer than 8 show the first 6 plus a "+N more" button.',
    "Front matter (optional, first lines):",
    "---",
    "title: Page title",
    "description: One line about the map",
    "author: Name",
    "date: <today, YYYY-MM-DD>",
    "markmap:",
    "  maxWidth: 320",
    "  initialExpandLevel: 6",
    "---",
    "With title or description the header shows title, description, then author and date. markmap options override the defaults (maxWidth 320; nodes at depth >= initialExpandLevel start folded)."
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
        : "The HTML loads d3 and markmap from a CDN, so viewing needs network access (or use --offline).";

    return `Convert a Markdown outline into an interactive mind map HTML file (optional PNG/JPG/SVG export).

Use for structured content (architecture, plans, notes) when the user asks to visualize or diagram it. Not for flat text, and not to list or read outputs (use list_mindmaps / get_mindmap).

Write Markdown made for the map, not a report. Labels stay short phrases (~60 chars). Put explanations, evidence, numbers and file:line in a node detail (an indented "> " quote under the node), organised in a structure you design (table, labelled lines, steps, list), never a paragraph, even if the user says to include everything. Use "- [ ]" / "- [x]" for actionable items, [text](url) for links, front matter for title/description. 20+ node maps with no details, explanations in labels or paragraph details are rejected with the rules and exact lines: fix only those lines (no regex bulk edits). Syntax: markdown parameter.

The response has "evaluation": a compact completeness score, advice only. Tell the user the grade and top improvement; evaluate_markdown gives the full report.

Interactive HTML: search, Level and Export menus, fold, detail hover and side panel, arrow keys. The response's usage field lists the real controls; relay it to the user and invent no others. ${network}

Behavior: WRITES files under the output dir; reusing a filename overwrites. html is instant; png/svg/jpg need Playwright (npm install playwright && npx playwright install chromium). Open mode=${open}: ${openHint}

Response: ${responseHint} Return mode=${returnMode}: ${modeHint} Errors: isError:true with {"error","message"}.`;
}

/**
 * What the user can really do with the page, for the agent to relay. Agents
 * otherwise describe controls from memory and invent some.
 */
export function buildUsageGuide(stats: QualityStats): string {
    const parts = [
        'press "/" or Ctrl/Cmd+K to search node labels and details',
        stats.tasks > 0
            ? "the Level menu shows 1-4 levels, expands all, or filters to open tasks only"
            : "the Level menu shows 1-4 levels or expands all",
        "the Export menu saves PNG/JPG/SVG or copies the Markdown",
        "click a circle to fold or unfold a branch (Ctrl/Cmd+click does the whole subtree)",
        stats.details > 0
            ? "hover a label for a preview of its detail, click it for the full detail in the side panel"
            : undefined,
        stats.images > 0
            ? "click an image in the side panel to enlarge it"
            : undefined,
        stats.links > 0 ? "links open in a new tab" : undefined,
        "arrow keys move through the tree",
        "the buttons at the bottom right zoom in, zoom out and fit the map to the window"
    ].filter((part): part is string => part !== undefined);
    const tasks =
        stats.tasks > 0
            ? " Checkboxes only display status; to change one, edit the Markdown and regenerate."
            : "";
    return `Relay to the user, and do not describe other controls: ${parts.join("; ")}.${tasks}`;
}

/** Prompt that asks the model to structure raw notes before rendering them. */
export function buildOrganizePrompt(topic: string): string {
    return `Organize the content below into a mind map source document, then call the markdown_to_mindmap tool with it.

Rules:
- One "#" title. Also set front matter title: and description:.
- Group items under "##" sections and nested "-" lists, 2-5 levels deep.
- Labels are short phrases (about 60 characters).
- Put every explanation, number and file:line reference in an indented "> " quote under the item it belongs to. Do not write the detail as a paragraph: design a structure that fits it (table, labelled lines such as **Role** / **Basis**, numbered steps, bullet list, code block).
- Mark actionable items "- [ ]" (open) or "- [x]" (done) so progress shows.
- Use [text](url) for links and give every image alt text.
- Keep every fact from the source; restructure it into label plus detail, do not drop content.

After the tool call, report the htmlFilePath and how to use the map: "/" searches, click a circle to fold, click a label for its details.

Content:
${topic}`;
}
