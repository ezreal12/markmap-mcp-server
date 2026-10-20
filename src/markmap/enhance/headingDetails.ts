/**
 * markmap-lib drops block content that follows a heading, so a blockquote
 * placed under a heading (directly or after blank lines) would be lost. Read
 * those blockquotes from the source Markdown instead, keyed by the heading's
 * 0-based line index
 * (the same value markmap-lib stores in `payload.lines`).
 */

interface HeadingQuote {
    /** 0-based line of the heading. */
    heading: number;
    /** 0-based first and last line of its blockquote (inclusive). */
    from: number;
    to: number;
    /** The quote with its "> " markers removed. */
    text: string;
}

function findHeadingQuotes(markdown: string): HeadingQuote[] {
    const found: HeadingQuote[] = [];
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
        let end = start - 1;
        for (
            let j = start;
            j < lines.length && /^ {0,3}>/.test(lines[j]);
            j++
        ) {
            quote.push(lines[j].replace(/^ {0,3}> ?/, ""));
            end = j;
        }
        if (quote.length) {
            found.push({
                heading: i,
                from: start,
                to: end,
                text: quote.join("\n")
            });
        }
    }
    return found;
}

export function extractHeadingDetails(
    markdown: string,
    render: (markdown: string) => string
): Map<number, string> {
    const details = new Map<number, string>();
    for (const quote of findHeadingQuotes(markdown)) {
        details.set(quote.heading, render(quote.text));
    }
    return details;
}

/** Front matter lines become blank lines, so line numbers stay the same. */
export function blankFrontMatter(markdown: string): string {
    const lines = markdown.split(/(\r?\n)/);
    if (!/^---\s*$/.test(lines[0] ?? "")) return markdown;
    for (let line = 1; line * 2 < lines.length; line++) {
        if (/^(---|\.\.\.)\s*$/.test(lines[line * 2])) {
            for (let k = 0; k <= line; k++) lines[k * 2] = "";
            return lines.join("");
        }
    }
    return markdown;
}
