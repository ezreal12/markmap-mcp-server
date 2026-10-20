import type { IPureNode } from "markmap-common";

/**
 * markmap keeps one kind of child per node: sub-headings win over the node's
 * own list, table, code block or image (in either order), and blocks before
 * the first heading go too. Nothing is reported, the content is just gone.
 * This module finds those blocks and rescues the ones that belong to a
 * heading by giving them a hidden sub-heading to live under.
 */

/** The few markdown-it token fields used here (its types are not a dependency). */
export interface Token {
    type: string;
    tag: string;
    level: number;
    map: [number, number] | null;
    content: string;
    markup: string;
    block: boolean;
    children: Token[] | null;
}

interface CoreState {
    tokens: Token[];
    Token: new (type: string, tag: string, nesting: 1 | 0 | -1) => Token;
}

export interface MarkdownEngine {
    core: {
        ruler: { push(name: string, rule: (state: CoreState) => void): void };
    };
}

export interface LostBlock {
    /** 0-based line where the block starts. */
    line: number;
    kind: "list" | "table" | "code" | "image";
    /** Text of the heading that owns the block, or "" before the first heading. */
    heading: string;
}

interface Owner {
    level: number;
    text: string;
    minChildLevel: number;
    firstBlockIndex: number;
    blocks: LostBlock[];
}

function blockKind(tokens: Token[], i: number): LostBlock["kind"] | undefined {
    const token = tokens[i];
    if (
        token.type === "bullet_list_open" ||
        token.type === "ordered_list_open"
    ) {
        return "list";
    }
    if (token.type === "table_open") return "table";
    if (token.type === "fence" || token.type === "code_block") return "code";
    if (token.type === "paragraph_open") {
        const kids = tokens[i + 1]?.children ?? [];
        if (kids.length === 1 && kids[0].type === "image") return "image";
    }
    return undefined;
}

function ownersOf(tokens: Token[]): Owner[] {
    const root: Owner = {
        level: 0,
        text: "",
        minChildLevel: 0,
        firstBlockIndex: -1,
        blocks: []
    };
    const owners = [root];
    const stack = [root];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token.level !== 0) continue;
        if (token.type === "heading_open") {
            const level = Number(token.tag.slice(1));
            while (stack.length > 1 && stack[stack.length - 1].level >= level) {
                stack.pop();
            }
            const parent = stack[stack.length - 1];
            parent.minChildLevel = parent.minChildLevel
                ? Math.min(parent.minChildLevel, level)
                : level;
            const owner: Owner = {
                level,
                text: tokens[i + 1]?.content ?? "",
                minChildLevel: 0,
                firstBlockIndex: -1,
                blocks: []
            };
            owners.push(owner);
            stack.push(owner);
            continue;
        }
        const kind = blockKind(tokens, i);
        if (kind && token.map) {
            const owner = stack[stack.length - 1];
            if (owner.firstBlockIndex < 0) owner.firstBlockIndex = i;
            owner.blocks.push({
                line: token.map[0],
                kind,
                heading: owner.text
            });
        }
    }
    return owners;
}

/**
 * Blocks the renderer drops. Run on the tokens of the Markdown as it is
 * parsed after rescueOwnBlocks: only blocks before the first heading remain.
 */
export function findLostBlocks(tokens: Token[]): LostBlock[] {
    const owners = ownersOf(tokens);
    const root = owners[0];
    return root.minChildLevel ? root.blocks : [];
}

/**
 * Inserts an empty heading in front of a heading's own blocks when the
 * heading also has sub-headings. The empty heading takes the blocks as its
 * children and liftEmptyNodes later hands them to the real heading.
 */
export function rescueOwnBlocks(
    tokens: Token[],
    makeToken: (type: string, tag: string, nesting: 1 | 0 | -1) => Token
): void {
    const inserts: Array<{ at: number; level: number }> = [];
    for (const owner of ownersOf(tokens).slice(1)) {
        if (owner.minChildLevel && owner.firstBlockIndex >= 0) {
            inserts.push({
                at: owner.firstBlockIndex,
                level: owner.minChildLevel
            });
        }
    }
    for (const { at, level } of inserts.sort((a, b) => b.at - a.at)) {
        const tag = `h${level}`;
        const open = makeToken("heading_open", tag, 1);
        open.markup = "#".repeat(level);
        open.block = true;
        const inline = makeToken("inline", "", 0);
        inline.content = "";
        inline.children = [];
        inline.block = true;
        const close = makeToken("heading_close", tag, -1);
        close.markup = open.markup;
        close.block = true;
        tokens.splice(at, 0, open, inline, close);
    }
}

export function installOwnBlockRescue(md: MarkdownEngine): void {
    md.core.ruler.push("mme-own-blocks", (state) => {
        rescueOwnBlocks(
            state.tokens,
            (type, tag, nesting) => new state.Token(type, tag, nesting)
        );
    });
}

/** Nodes without content (the rescue's hidden headings and their lists) give their children to the parent. */
export function liftEmptyNodes(node: IPureNode): IPureNode {
    const children: IPureNode[] = [];
    for (const child of node.children ?? []) {
        const cleaned = liftEmptyNodes(child);
        if (!cleaned.content.trim() && (cleaned.children ?? []).length > 0) {
            children.push(...(cleaned.children ?? []));
        } else {
            children.push(cleaned);
        }
    }
    return { ...node, children };
}
