/**
 * markmap-lib drops block content that follows a heading, so a blockquote
 * placed under a heading (directly or after blank lines) would be lost. Read
 * those blockquotes from the source Markdown instead, keyed by the heading's
 * 0-based line index
 * (the same value markmap-lib stores in `payload.lines`).
 */
export function extractHeadingDetails(
    markdown: string,
    render: (markdown: string) => string
): Map<number, string> {
    const details = new Map<number, string>();
    const lines = markdown.split(/\r?\n/);
    let inFence = false;

    for (let i = 0; i < lines.length; i++) {
        if (/^\s*(```|~~~)/.test(lines[i])) {
            inFence = !inFence;
            continue;
        }
        if (inFence || !/^ {0,3}#{1,6}\s/.test(lines[i])) continue;

        // Blank lines between a heading and its quote are common Markdown style.
        let start = i + 1;
        while (start < lines.length && lines[start].trim() === "") start++;

        const quote: string[] = [];
        for (
            let j = start;
            j < lines.length && /^ {0,3}>/.test(lines[j]);
            j++
        ) {
            quote.push(lines[j].replace(/^ {0,3}> ?/, ""));
        }
        if (quote.length) details.set(i, render(quote.join("\n")));
    }
    return details;
}
