const NAMED_ENTITIES: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " "
};

/**
 * Converts an HTML fragment (as produced by markmap-lib) to plain text.
 * Handles the named and numeric character references markmap emits.
 */
export function htmlToText(html: string): string {
    return html
        .replace(/<[^>]*>/g, " ")
        .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
            if (body[0] === "#") {
                const code =
                    body[1].toLowerCase() === "x"
                        ? parseInt(body.slice(2), 16)
                        : parseInt(body.slice(1), 10);
                return Number.isFinite(code)
                    ? String.fromCodePoint(code)
                    : match;
            }
            return NAMED_ENTITIES[body.toLowerCase()] ?? match;
        })
        .replace(/\s+/g, " ")
        .trim();
}
