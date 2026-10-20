import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import { createRequire } from "module";
import { tmpdir } from "os";
import { join } from "path";

import { config as markmapCliConfig } from "markmap-cli";
import {
    buildCSSItem,
    buildJSItem,
    mergeAssets,
    type CSSItem,
    type JSItem
} from "markmap-common";
import { builtInPlugins, Transformer } from "markmap-lib";
import { baseJsPaths, fillTemplate } from "markmap-render";
import open from "open";

import logger from "../utils/logger.js";
import {
    findLostBlocks,
    installOwnBlockRescue,
    liftEmptyNodes,
    type MarkdownEngine
} from "./enhance/blocks.js";
import {
    blankFrontMatter,
    extractHeadingDetails
} from "./enhance/headingDetails.js";
import { inlineLocalImages } from "./enhance/images.js";
import { attachQuoteItems, splitHeavyLabels } from "./enhance/labels.js";
import {
    analyzeQuality,
    QualityCheckError,
    type QualityMode,
    type QualityReport
} from "./enhance/quality.js";
import { htmlToText } from "./enhance/text.js";
import { enhanceTree } from "./enhance/tree.js";
import { escapeHtml, escapeTextareaContent } from "./escape.js";
import { getToolbarLabels } from "./i18n.js";

const require = createRequire(import.meta.url);

const TOOLBAR_VERSION = "0.18.10";
const TOOLBAR_CSS = `markmap-toolbar@${TOOLBAR_VERSION}/dist/style.css`;
const TOOLBAR_JS = `markmap-toolbar@${TOOLBAR_VERSION}/dist/index.js`;
const ASSETS_PREFIX = "/assets/";

export interface CreateMarkmapOptions {
    /** Markdown content to convert */
    content: string;
    /** Absolute output HTML path */
    output?: string;
    /** Open the HTML in the default browser */
    openIt?: boolean;
    /** Inline assets so the HTML works offline */
    offline?: boolean;
    /**
     * How to treat Markdown that does not use node details: "enforce" throws a
     * QualityCheckError before anything is written. Default: "off".
     */
    quality?: QualityMode;
    /**
     * Folder of the Markdown file, when the content came from one. Relative
     * image paths are tried against it, then against the working directory.
     */
    baseDir?: string;
}

export interface CreateMarkmapResult {
    filePath: string;
    content: string;
    quality: QualityReport;
}

/** Defaults for markmap-view; front matter `markmap:` options override them. */
const DEFAULT_VIEW_OPTIONS: Record<string, unknown> = {
    maxWidth: 320,
    initialExpandLevel: 6,
    maxInitialScale: 1.4,
    spacingVertical: 8,
    paddingX: 10
};

/** Levels below the root shown at first on small screens (unless overridden). */
const MOBILE_INITIAL_LEVEL = 2;

let enhanceAssetsPromise: Promise<{ css: string; js: string }> | undefined;

function loadEnhanceAssets(): Promise<{ css: string; js: string }> {
    enhanceAssetsPromise ??= Promise.all([
        fs.readFile(
            new URL("./enhance/assets/style.css", import.meta.url),
            "utf8"
        ),
        fs.readFile(
            new URL("./enhance/assets/client.js", import.meta.url),
            "utf8"
        )
    ]).then(([css, js]) => ({ css, js }));
    return enhanceAssetsPromise;
}

/** JSON for an inline <script>: keeps `</script>` and `<!--` inert. */
function serializeForScript(value: unknown): string {
    return JSON.stringify(value)
        .replace(/</g, "\\u003c")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}

function isDefined<T>(value: T | undefined): value is T {
    return value !== undefined;
}

function localProvider(path: string): string {
    return `${ASSETS_PREFIX}${path}`;
}

async function loadAssetText(path: string): Promise<string> {
    if (path.startsWith(ASSETS_PREFIX)) {
        const relpath = path.slice(ASSETS_PREFIX.length);
        const localPath = join(markmapCliConfig.assetsDir, relpath);
        try {
            return await fs.readFile(localPath, "utf8");
        } catch {
            // Fall back to jsDelivr when the CLI asset pack is missing a version
            const cdnUrl = `https://cdn.jsdelivr.net/npm/${relpath}`;
            const res = await fetch(cdnUrl);
            if (!res.ok) {
                throw new Error(
                    `Failed to load offline asset: ${relpath} (${res.status})`
                );
            }
            return res.text();
        }
    }
    if (path.startsWith("http://") || path.startsWith("https://")) {
        const res = await fetch(path);
        if (!res.ok) {
            throw new Error(`Failed to fetch asset: ${path} (${res.status})`);
        }
        return res.text();
    }
    return fs.readFile(path, "utf8");
}

async function inlineAssets(assets: {
    scripts?: JSItem[];
    styles?: CSSItem[];
}): Promise<{ scripts?: JSItem[]; styles?: CSSItem[] }> {
    const [scripts, styles] = await Promise.all([
        Promise.all(
            (assets.scripts || []).map(async (item) =>
                item.type === "script" &&
                item.data &&
                "src" in item.data &&
                item.data.src
                    ? {
                          type: "script" as const,
                          data: {
                              textContent: await loadAssetText(item.data.src)
                          }
                      }
                    : item
            )
        ),
        Promise.all(
            (assets.styles || []).map(async (item) =>
                item.type === "stylesheet" &&
                item.data &&
                "href" in item.data &&
                item.data.href
                    ? {
                          type: "style" as const,
                          data: await loadAssetText(item.data.href)
                      }
                    : item
            )
        )
    ]);
    return { scripts, styles };
}

function buildExportScript(
    labels: ReturnType<typeof getToolbarLabels>
): string {
    return `
    <script>
      (function() {
        const labels = ${JSON.stringify(labels)};
        const local = () => window.mmeT || {};
        const notify = (msg) => {
          if (window.mmeToast) window.mmeToast(msg);
          else alert(msg);
        };

        function copyOriginalMarkdown() {
          try {
            const markdownElement = document.getElementById('original-markdown');
            if (!markdownElement) throw new Error('Original Markdown content not found');
            navigator.clipboard.writeText(markdownElement.value)
              .then(() => notify(local().copied || labels.copied))
              .catch(() => notify(local().copyFailed || labels.copyFailed));
          } catch (e) {
            notify(labels.copyError + (e && e.message ? e.message : e));
          }
        }

        function exportToImage(format) {
          try {
            const node = window.mm.svg._groups[0][0];
            if (!node) throw new Error('Cannot find mind map SVG element');
            if (window.mmeBeforeExport) window.mmeBeforeExport();
            const finish = () => { if (window.mmeAfterExport) window.mmeAfterExport(); };
            window.mm.fit().then(() => {
              const options = {
                backgroundColor: '#ffffff',
                quality: 1.0,
                width: node.getBoundingClientRect().width,
                height: node.getBoundingClientRect().height
              };
              const exportPromise = format === 'svg'
                ? htmlToImage.toSvg(node, options)
                : format === 'jpeg'
                  ? htmlToImage.toJpeg(node, options)
                  : htmlToImage.toPng(node, options);
              exportPromise.then((dataUrl) => {
                const link = document.createElement('a');
                const timestamp = new Date().toISOString().slice(0, 10);
                const ext = format === 'jpeg' ? 'jpg' : format;
                link.download = 'markmap-' + timestamp + '.' + ext;
                link.href = dataUrl;
                link.click();
              }).catch((err) => {
                console.error('Export failed:', err);
                notify(labels.exportFailed + (err && err.message ? err.message : err));
              }).finally(finish);
            });
          } catch (e) {
            if (window.mmeAfterExport) window.mmeAfterExport();
            notify(labels.exportFailed + (e && e.message ? e.message : e));
          }
        }

        window.mmExport = {
          png: () => exportToImage('png'),
          jpg: () => exportToImage('jpeg'),
          svg: () => exportToImage('svg'),
          copy: copyOriginalMarkdown
        };
      })();
    </script>
  `;
}

async function resolveHtmlToImageTag(offline: boolean): Promise<string> {
    if (!offline) {
        return `<script src="https://cdnjs.cloudflare.com/ajax/libs/html-to-image/1.11.11/html-to-image.min.js"></script>`;
    }
    try {
        const pkgPath = require.resolve("html-to-image/dist/html-to-image.js");
        const source = await fs.readFile(pkgPath, "utf8");
        return `<script>${source}</script>`;
    } catch {
        return `<script src="https://cdnjs.cloudflare.com/ajax/libs/html-to-image/1.11.11/html-to-image.min.js"></script>`;
    }
}

/**
 * Creates an interactive mind map HTML file from Markdown.
 */
export async function createMarkmap(
    options: CreateMarkmapOptions
): Promise<CreateMarkmapResult> {
    const {
        content,
        output,
        openIt = false,
        offline = false,
        quality = "off",
        baseDir
    } = options;

    const filePath = output || join(tmpdir(), `markmap-${randomUUID()}.html`);
    const transformer = new Transformer([...builtInPlugins]);
    installOwnBlockRescue(transformer.md as unknown as MarkdownEngine);

    if (offline) {
        transformer.urlBuilder.setProvider("local", localProvider);
        transformer.urlBuilder.provider = "local";
    } else {
        try {
            await transformer.urlBuilder.findFastestProvider();
        } catch {
            // keep default CDN provider
        }
    }

    const {
        root: parsedRoot,
        features,
        frontmatter
    } = transformer.transform(content);
    const sourceRoot = liftEmptyNodes(parsedRoot);
    const headingDetails = extractHeadingDetails(content, (md) =>
        transformer.md.render(md)
    );
    // A plain conversion (quality "off") keeps the author's labels as written.
    const attached =
        quality === "off" ? [] : attachQuoteItems(sourceRoot, headingDetails);
    const moved =
        quality === "off" ? [] : splitHeavyLabels(sourceRoot, headingDetails);
    const { root, warnings } = enhanceTree(sourceRoot, { headingDetails });
    for (const warning of warnings) {
        logger.warn(warning);
    }

    const lost = findLostBlocks(
        transformer.md.parse(
            blankFrontMatter(content),
            {}
        ) as unknown as Parameters<typeof findLostBlocks>[0]
    );
    const sourceMeta = frontmatter as Record<string, unknown> | undefined;
    const report = analyzeQuality(root, {
        hasHeader: Boolean(sourceMeta?.title || sourceMeta?.description),
        source: content,
        metaDate: sourceMeta?.date,
        moved,
        attached,
        lost
    });
    if (quality === "enforce" && report.problems.length > 0) {
        throw new QualityCheckError(report);
    }

    const images = await inlineLocalImages(root, {
        baseDirs: [...new Set([baseDir, process.cwd()].filter(isDefined))]
    });
    report.hints.push(...images.problems);

    const renderToolbar = () => {
        // Serialized into HTML by fillTemplate; runs in the browser.

        const { markmap, mm } = window as any;
        const tb = new markmap.Toolbar();
        tb.attach(mm);
        const el = tb.render();
        el.classList.add("mme-zoombar");
        document.body.append(el);
    };

    const toolbarAssets = {
        styles: [buildCSSItem(TOOLBAR_CSS)],
        scripts: [
            buildJSItem(TOOLBAR_JS),
            {
                type: "iife" as const,
                data: {
                    fn: (...args: unknown[]) => {
                        const r = args[0] as () => void;
                        setTimeout(r);
                    },
                    getParams: () => [renderToolbar] as unknown[]
                }
            }
        ]
    };

    const otherAssets = mergeAssets(
        { scripts: baseJsPaths.map((p) => buildJSItem(p)) },
        toolbarAssets
    );

    let assets = mergeAssets(
        {
            scripts: otherAssets.scripts?.map((item) =>
                transformer.resolveJS(item)
            ),
            styles: otherAssets.styles?.map((item) =>
                transformer.resolveCSS(item)
            )
        },
        transformer.getUsedAssets(features)
    );

    if (offline) {
        assets = await inlineAssets(assets);
    }

    const frontmatterOptions =
        (frontmatter as { markmap?: Record<string, unknown> } | undefined)
            ?.markmap ?? {};

    const jsonOptions: Record<string, unknown> = {
        ...DEFAULT_VIEW_OPTIONS,
        ...frontmatterOptions
    };

    const meta = frontmatter as Record<string, unknown> | undefined;
    const frontTitle = meta?.title ? String(meta.title) : "";
    const description = meta?.description ? String(meta.description) : "";
    const byline = [meta?.author, meta?.date]
        .filter(Boolean)
        .map((v) =>
            v instanceof Date ? v.toISOString().slice(0, 10) : String(v)
        )
        .join(" · ");
    const title = frontTitle || htmlToText(sourceRoot.content) || "Markmap";

    const enhanceConfig = {
        title,
        header:
            frontTitle || description
                ? { title: frontTitle, description, meta: byline }
                : null,
        mobileLevel:
            frontmatterOptions.initialExpandLevel === undefined
                ? MOBILE_INITIAL_LEVEL
                : null,
        hasTasks: Boolean(
            (root.payload as { tasks?: unknown } | undefined)?.tasks
        )
    };

    const rendered = fillTemplate(root, assets, {
        baseJs: [],
        jsonOptions,
        urlBuilder: transformer.urlBuilder
    });
    const html = rendered.replace(
        /<title>[^<]*<\/title>/,
        () => `<title>${escapeHtml(title)}</title>`
    );

    const labels = getToolbarLabels();
    const htmlToImageTag = await resolveHtmlToImageTag(offline);
    const enhanceAssets = await loadEnhanceAssets();
    const additionalCode = `
    ${htmlToImageTag}
    <textarea id="original-markdown" style="display:none;">${escapeTextareaContent(content)}</textarea>
    <style id="mme-style">${enhanceAssets.css}</style>
    ${buildExportScript(labels)}
    <script>window.__MM_ENHANCE__ = ${serializeForScript(enhanceConfig)};</script>
    <script id="mme-client">${enhanceAssets.js}</script>
  `;

    const updatedContent = html.includes("</body>")
        ? html.replace("</body>", () => `${additionalCode}\n</body>`)
        : `${html}\n${additionalCode}`;

    await fs.writeFile(filePath, updatedContent, "utf8");

    if (openIt) {
        await open(filePath);
    }

    return {
        filePath,
        content: updatedContent,
        quality: report
    };
}
