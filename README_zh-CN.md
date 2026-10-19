# Markmap MCP 服务器

![Sample Mindmap](./docs/markmap_zh.svg)

[![NPM Version](https://img.shields.io/npm/v/@jinzcdev/markmap-mcp-server.svg)](https://www.npmjs.com/package/@jinzcdev/markmap-mcp-server)
[![NPM Downloads](https://img.shields.io/npm/dm/@jinzcdev/markmap-mcp-server.svg)](https://www.npmjs.com/package/@jinzcdev/markmap-mcp-server)
[![GitHub License](https://img.shields.io/github/license/jinzcdev/markmap-mcp-server.svg)](LICENSE)
[![English Doc](https://img.shields.io/badge/English-View-blue)](README.md)
[![Stars](https://img.shields.io/github/stars/jinzcdev/markmap-mcp-server)](https://github.com/jinzcdev/markmap-mcp-server)

Markmap MCP Server 基于 [模型上下文协议 (MCP)](https://modelcontextprotocol.io/introduction)，使用开源项目 [markmap](https://github.com/markmap/markmap) 将 Markdown 转为交互式思维导图，并支持在**服务端**导出 PNG / JPG / SVG，便于 Agent 在对话中直接消费。转换过程在**本地完成**，无需第三方 API Key。

## 特性

- **Markdown 转思维导图**：标题与嵌套列表 → 交互式 HTML 导图
- **Agent 友好返回**：可返回文件路径、内联 HTML 和/或图片内容（启动时配置）
- **服务端导出**：通过 Playwright 导出 PNG / JPG / SVG，供聊天内预览
- **浏览器预览**：可配置的打开行为 — 始终打开、始终不打开、或由 Agent 决策（启动时配置）
- **页面导出工具栏**：在浏览器中也可一键导出图片或复制 Markdown
- **离线 HTML**：启动参数 `--offline` 内联资源，无需访问 CDN
- **文件工作流**：支持 `inputPath`、列出近期文件、清理旧文件
- **隐私优先**：纯本地生成，无云端导图 API

## 增强模板

生成的 HTML 在标准 markmap 之上增加了以下功能。都是可选的：不使用这些语法时，仍是普通思维导图。

| Markdown 写法                                                     | 效果                                                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 列表项下的缩进引用（`  > 文字`），或标题下紧接的引用              | 节点**详情**：悬停卡片、`ⓘ` 标记，以及侧边面板（手机上为底部面板）。点击文字选中；点击圆圈折叠/展开   |
| `- [x] 完成` / `- [ ] 未完成`                                     | 复选框、每个分支的进度（如 `2/3`），以及菜单中的"仅显示未完成任务"筛选（地图含任务时出现）            |
| 同级节点超过 8 个                                                 | 先显示前 6 个，其余由虚线"+N 更多"按钮展开；"N 收起"按钮可再次收起。搜索和面板链接会自动展开该组      |
| 已折叠的分支                                                      | `+N` 徽标，显示被隐藏的后代数量；悬停可预览                                                           |
| front matter 的 `title` / `description` / `author` / `date`       | `title` 设置页面 `<title>`；有 `title` 或 `description` 时，页眉卡片会显示它们以及 `author` 和 `date` |
| front matter 的 `markmap:`（如 `maxWidth`、`initialExpandLevel`） | 覆盖默认值（`maxWidth: 320`、`initialExpandLevel: 6`）                                                |
| 链接 / 图片                                                       | 链接在新标签页打开；图片有大小限制，点击放大；`alt` 会成为图注（缺少 `alt` 时记录警告）               |

菜单（右上角）：**Level** 可选 1–4 级、全部展开，或筛选未完成任务；**Export** 可保存 PNG/JPG/SVG 或复制 Markdown。搜索（`/` 或 `Ctrl/Cmd+K`）匹配节点文字和详情，不匹配复选框状态。

HTML 从 CDN 加载 d3 和 markmap，因此查看时需要网络连接；使用 `--offline` 启动服务器时资源会内联，无需网络。

键盘操作：`/` 或 `Ctrl/Cmd+K` 搜索，`Enter`/`Shift+Enter` 切换上一个/下一个结果，方向键在树中移动（`→` 展开/进入，`←` 收起/返回父级），`Enter` 打开面板，`Space` 折叠，`Esc` 关闭。节点以 ARIA `tree` 形式暴露。手机（≤640px）首次只显示前两级。

## 质量检查：必须使用节点详情

智能体常常把所有事实都写进节点标签，写成“供阅读的报告”，而不使用上述任何功能。因此服务器在生成导图前会检查 Markdown。节点数不少于 20 且存在以下情况时，会**拒绝**生成（`isError: true`，不写入文件），并给出重写指南：

| 问题       | 规则                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------- |
| 没有详情   | 20 个以上节点的导图至少需要一个节点详情                                                     |
| 标签过重   | 超过 80 字符的标签，或 `标签 — 说明`（说明超过 50 字符）的数量最多容忍 10% 的节点           |
| 纯文本详情 | 超过 60 字符的详情必须包含列表、表格、代码块或带标签的行（`**角色**: …`），不能只是一个段落 |

服务器不规定详情的格式，只要求智能体根据内容自行设计结构：表格、带标签的行、编号列表、代码块或组合。即使用户要求“包含全部内容”，内容也应从标签移到详情中，而不是被删除。

成功时返回结果还会包含导图的使用情况（`quality`）和提示（`hints`）。

- `--quality enforce|warn|off` / `MARKMAP_QUALITY` 设置服务器行为（默认 `enforce`；`warn` 会生成导图并在 `warnings` 中报告问题）。
- 强制模式下，工具接受 `skipQualityCheck: true`，其说明限定仅在用户明确要求“纯转换”时使用。

详情写成节点下缩进的引用块。表格、列表、代码块、加粗、行内代码和链接都会在悬停预览和侧边面板中渲染。

## 前提条件

1. Node.js **v20 或以上**
2. 使用**服务端图片导出**（`format: png|jpg|svg`）时需安装 Playwright 与 Chromium：

```bash
npm install playwright
npx playwright install chromium
```

（`playwright` 为本包的可选依赖。）

## 安装

```bash
# 从 npm 安装
npm install @jinzcdev/markmap-mcp-server -g

# 基本运行
npx -y @jinzcdev/markmap-mcp-server

# 指定输出目录并自动打开浏览器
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

或克隆仓库本地运行：

```bash
git clone https://github.com/jinzcdev/markmap-mcp-server.git
cd markmap-mcp-server
npm install && npm run build
# 可选：启用服务端图片导出
npx playwright install chromium
node build/index.js
```

## 使用方法

将以下配置添加到 MCP 客户端（Cursor / Claude Desktop 等）：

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

### 服务启动偏好（CLI / 环境变量）

以下选项在**服务启动时**决定，**不是**工具入参：

| 偏好       | CLI               | 环境变量              | 可选值                                                   | 默认值           |
| ---------- | ----------------- | --------------------- | -------------------------------------------------------- | ---------------- |
| 输出目录   | `--output` / `-o` | `MARKMAP_DIR`         | 任意目录路径                                             | `~/.markmap-mcp` |
| 打开浏览器 | `--open [mode]`   | `MARKMAP_OPEN`        | `always` \| `never` \| `agent`（裸 `--open` = `always`） | `never`          |
| 返回模式   | `--return-mode`   | `MARKMAP_RETURN_MODE` | `path` \| `content` \| `both`                            | `path`           |
| 离线 HTML  | `--offline`       | `MARKMAP_OFFLINE`     | `true` \| `false`（CLI 仅需加 `--offline` 表示开启）     | `false`          |
| 质量检查   | `--quality`       | `MARKMAP_QUALITY`     | `enforce` \| `warn` \| `off`                             | `enforce`        |

命令行参数优先于环境变量；`--output` 优先于 `MARKMAP_DIR`。

**`--open`：** 裸写 `--open` 等同于 `always`；也可显式传 `--open always|never|agent`。非法值会报错退出。未写 flag 时使用 `MARKMAP_OPEN`（默认 `never`）。

**返回模式：**

| 模式      | 含义                                                     |
| --------- | -------------------------------------------------------- |
| `path`    | 仅路径 JSON（`htmlFilePath` + `filePath`）               |
| `content` | 仅内联内容（原始 HTML 文本，或 base64 图片块）— 不含路径 |
| `both`    | 路径 JSON + 内联内容                                     |

生成的 HTML 固定包含 markmap 工具栏、英文导出按钮文案，并默认展开全部节点。

### 示例提示词

- 「把这篇设计文档整理成思维导图。」
- 「将 `./notes/architecture.md` 转成导图。」
- 「根据下面大纲生成 PNG 思维导图，直接在对话里展示。」

## 推荐搭配：Superpowers

本服务器可以独立使用。如果你通过 LLM 编码智能体（Claude Code、OpenAI Codex、OpenCode 等）来调用它，**推荐**同时安装 [obra/superpowers](https://github.com/obra/superpowers)（MIT 许可）。它是一套技能框架，引导智能体完成头脑风暴、方案规划、测试驱动开发和代码审查。这些流程会产出结构化的大纲与计划，正是本服务器擅长转换为思维导图的内容。

Superpowers 是**可选项**，**不随本项目一起分发**；请在你使用的每个智能体中分别安装：

| 智能体       | 安装方式                                                                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code  | `/plugin install superpowers@claude-plugins-official`（或先执行 `/plugin marketplace add obra/superpowers-marketplace`，再执行 `/plugin install superpowers@superpowers-marketplace`） |
| OpenAI Codex | Codex 应用：Plugins → Coding → Superpowers → `+`。Codex CLI：运行 `/plugins`，搜索 `superpowers`，选择 **Install Plugin**                                                              |
| OpenCode     | 对 OpenCode 说：`Fetch and follow instructions from https://raw.githubusercontent.com/obra/superpowers/refs/heads/main/.opencode/INSTALL.md`                                           |

其他智能体（Cursor、Gemini CLI、GitHub Copilot CLI 等）请参阅 [Superpowers 安装指南](https://github.com/obra/superpowers#installation)。安装方式可能随版本变化，请以该指南为准。

## 故障排查：智能体称 MCP 不可用

智能体有时会报告本服务器"未加载"，而真正的原因是调用方式有误。请先检查：

- **使用原生工具名调用**：`markmap-dev_markdown_to_mindmap`（服务器名 + `_` + 工具名）。在 OpenCode 中，`skill_mcp` 只能访问已加载技能声明的 MCP 服务器，即使本服务器已连接，它也会返回 `MCP server "markmap-dev" not found`。可在项目的 OpenCode 配置中设置 `"tools": { "skill_mcp": false }` 将其禁用。
- **`list_mcp_resources` 返回 "does not support resources"** 属于正常现象。本服务器只提供工具和提示词，不提供资源。
- **检查连接状态**：使用 `claude mcp get markmap-dev`（Claude Code）或 `opencode mcp list`（OpenCode），而不是依据其他工具的错误信息。
- **只传一个输入来源**：文件用 `inputPath`，内联文本用 `markdown`。两者同时传入时以 `markdown` 为准，文件会被忽略。

## 可用工具

### `markdown_to_mindmap`

将 Markdown 转为交互式思维导图（可选导出图片）。

| 参数               | 类型                              | 默认值  | 说明                                                                                                                     |
| ------------------ | --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
| `markdown`         | string                            | —       | Markdown 内容（与 `inputPath` 至少提供一个；两者都给时以 markdown 为准）                                                 |
| `inputPath`        | string                            | —       | 已存在的本地 Markdown 文件绝对路径；新内容请使用 `markdown`                                                              |
| `format`           | `html` \| `png` \| `svg` \| `jpg` | `html`  | 输出格式；图片格式需 Playwright                                                                                          |
| `filename`         | string                            | 自动    | 输出文件名（会清洗；必要时加 `markmap-` 前缀；同名覆盖）                                                                 |
| `skipQualityCheck` | boolean                           | `false` | 跳过质量检查，仅在用户明确要求“纯转换”时使用。**仅在服务器强制检查时出现在工具入参中**。                                 |
| `open`             | boolean                           | `false` | 是否在浏览器中打开结果。**仅当服务器 open 模式为 `agent` 时出现在工具入参中**（`--open agent` / `MARKMAP_OPEN=agent`）。 |

**返回值（`returnMode=path`）：**

```json
{
  "htmlFilePath": "/path/to/markmap-….html",
  "filePath": "/path/to/markmap-….html"
}
```

图片格式下 `filePath` 为图片路径，`htmlFilePath` 仍为 HTML 源文件。

**返回值（`returnMode=content`）：** 原始 HTML 文本块，或 PNG/JPG/SVG 的 MCP `image`（base64）内容块 — 不含路径 JSON。HTML ≥200KB 时回退为路径 JSON。

**返回值（`returnMode=both`）：** 路径 JSON + 上述内联内容。

> **说明：** 页面内的缩放/折叠与「Export PNG/JPG/SVG」按钮属于 **HTML 预览体验**。Agent 若要直接拿到图片，请使用工具参数 `format: png|jpg|svg`。

### `list_mindmaps`

列出输出目录中近期生成的导图文件（最新优先）。仅包含文件名以 `markmap` 开头的文件。

| 参数    | 类型   | 默认值 | 说明                  |
| ------- | ------ | ------ | --------------------- |
| `limit` | number | `20`   | 最多返回条数（1–200） |

返回 `{outputDir, files: [{name, filePath, size, mtimeMs, mtime}]}`。

### `get_mindmap`

按绝对路径获取已生成的导图文件。路径必须位于配置的输出目录内（禁止路径穿越）。

| 参数       | 类型   | 默认值 | 说明                              |
| ---------- | ------ | ------ | --------------------------------- |
| `filePath` | string | —      | 导图文件（HTML 或图片）的绝对路径 |

返回 JSON `{filePath, mimeType, size}`。HTML/SVG 且小于 200KB 时另附文本内容块；PNG/JPG 仅返回元数据（无 image 块）— 需要像素时请用 `markdown_to_mindmap` 的 `format=png|jpg` 重新导出。

### `cleanup_mindmaps`

按天数清理（或清空）输出目录中的导图文件。

| 参数         | 类型    | 默认值  | 说明                                       |
| ------------ | ------- | ------- | ------------------------------------------ |
| `maxAgeDays` | number  | `7`     | 删除超过指定天数的文件                     |
| `all`        | boolean | `false` | 为 true 时删除全部导图文件                 |
| `dryRun`     | boolean | `false` | 为 true 时仅预览将被删除的文件，不实际删除 |

### Prompt：`mindmap_from_content`

辅助 Prompt：先将内容整理为层级 Markdown，再调用 `markdown_to_mindmap`。

| 参数    | 类型   | 默认值 | 说明                     |
| ------- | ------ | ------ | ------------------------ |
| `topic` | string | —      | 要整理成导图的主题或原文 |

## 相关项目

| 项目                                                                            | 说明                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **[MarkXMind Online](https://github.com/jinzcdev/markxmind)**                   | 用 Markdown 在线创建 XMind。[立即体验 →](https://markxmind.js.org/) |
| **[Obsidian MarkXMind Plugin](https://github.com/jinzcdev/obsidian-markxmind)** | 在 Obsidian 中渲染 XMindMark 思维导图。                             |

## 许可证

本项目采用 [MIT](./LICENSE) 许可证。
