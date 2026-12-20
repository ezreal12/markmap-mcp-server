# Markmap MCP Server

Last updated: 2026-12-20

> **Fork note**: 이 저장소는 [jinzcdev/markmap-mcp-server](https://github.com/jinzcdev/markmap-mcp-server) (MIT)의 포크로, 향상된 마인드맵 템플릿과 Markdown 품질 검사를 추가합니다. 원본 프로젝트의 구조와 attribution은 보존합니다.

![Sample Mindmap](./docs/markmap.svg)

[![NPM Version](https://img.shields.io/npm/v/@jinzcdev/markmap-mcp-server.svg)](https://www.npmjs.com/package/@jinzcdev/markmap-mcp-server)
[![NPM Downloads](https://img.shields.io/npm/dm/@jinzcdev/markmap-mcp-server.svg)](https://www.npmjs.com/package/@jinzcdev/markmap-mcp-server)
[![GitHub License](https://img.shields.io/github/license/jinzcdev/markmap-mcp-server.svg)](LICENSE)
[![中文文档](https://img.shields.io/badge/简体中文-查看-blue)](README_zh-CN.md)

[Model Context Protocol (MCP)](https://modelcontextprotocol.io/introduction) 기반 서버로, Markdown을 [markmap](https://github.com/markmap/markmap)을 이용해 인터랙티브 마인드맵 HTML로 변환한다. 서버 측에서 **PNG / JPG / SVG** 이미지로 내보낼 수도 있다. 변환은 **로컬**에서 실행되며 외부 API 키가 필요 없다.

## 주요 기능

- **Markdown → Mind Map**: 제목과 중첩 목록으로 구성된 Markdown을 인터랙티브 HTML 마인드맵으로 변환
- **Agent 친화적 반환**: 시작 설정에 따라 파일 경로, 인라인 HTML, 이미지 콘텐츠 반환
- **서버 측 이미지 내보내기**: Playwright로 PNG / JPG / SVG 생성
- **브라우저 미리보기**: `always`, `never`, `agent` 중 선택 가능한 열기 모드
- **브라우저 내보내기 메뉴**: HTML 뷰어에서 PNG/JPG/SVG 저장 또는 Markdown 복사
- **향상된 템플릿**: 깊이 기반 타이포그래피, 긴 텍스트 줄바꿈, 코드/표/이미지 가독성, 호버 카드, 노드 상세 패널, 검색, 레벨 조절, 키보드/스크린리더 탐색
- **오프라인 HTML**: `--offline`으로 시작하면 에셋을 인라인 처리해 CDN 없이 동작
- **파일 워크플로**: `inputPath`로 파일 읽기, 최근 출력 목록 조회, 오래된 파일 정리
- **로컬 우선**: 클라우드 마인드맵 API 없이 로컬에서 변환

## 향상된 템플릿

생성되는 HTML은 기본 markmap 위에 아래 동작을 추가한다. 모두 선택 사항이며, Markdown에서 쓰지 않으면 일반 마인드맵으로 동작한다.

| Markdown | 결과 |
| --- | --- |
| 목록 항목 아래 들여쓴 인용문, 또는 제목 바로 아래 인용문 | 노드 **상세(details)**: 호버 카드, `ⓘ` 표시, 사이드 패널(모바일에서는 하단 시트). 라벨 클릭으로 선택, 원 클릭으로 접기/펼치기 |
| `- [x] done` / `- [ ] todo` | 체크박스, 브랜치별 진행률(`2/3`), **Level** 메뉴의 "Open tasks only" 필터 |
| 형제 노드 8개 초과 | 처음 6개만 표시하고 점선 "+N more" 버튼으로 나머지를 같은 열에 펼침. 검색/패널 링크는 그룹을 자동으로 펼침 |
| 접힌 브랜치 | 숨겨진 하위 노드 개수를 `+N` 배지로 표시, 호버 시 미리보기 |
| Front matter `title` / `description` / `author` / `date` | `title`은 페이지 `<title>`을 설정. `title` 또는 `description`이 있으면 헤더 카드 표시 |
| Front matter `markmap:` (예: `maxWidth`, `initialExpandLevel`) | 기본값(`maxWidth: 320`, `initialExpandLevel: 6`) 덮어쓰기 |
| 링크 / 이미지 | 링크는 새 탭에서 열림, 이미지는 크기 제한 및 클릭 확대, `alt`는 캡션 (`alt` 누락 시 경고 로그) |

우측 상단 메뉴: **Level**은 1–4레벨 보기, 전체 펼치기, 열린 작업 필터를 제공하고 **Export**는 PNG/JPG/SVG 저장 또는 Markdown 복사를 제공한다. 검색(`/` 또는 `Ctrl/Cmd+K`)은 체크박스 상태가 아니라 노드 라벨과 상세 내용을 대상으로 한다.

HTML은 CDN에서 d3와 markmap을 불러오므로 보기에는 네트워크가 필요하다. 서버를 `--offline`으로 실행하면 에셋이 인라인된다.

키보드: `Enter`/`Shift+Enter`는 이전/다음 검색 결과 이동, 화살표 키는 트리 탐색(`→` 펼치기/진입, `←` 접기/부모), `Enter`는 패널 열기, `Space`는 접기/펼치기, `Esc`는 닫기. 노드는 ARIA `tree`로 노출된다. 모바일(≤640px)에서는 처음에 2레벨까지만 표시된다.

## 품질 검사: 상세(details) 필수

노드가 20개 이상인 맵은 아래 문제가 있으면 서버가 생성 전에 **거부**한다(`isError: true`, 파일 미작성). 거부 메시지는 다시 작성할 방법을 안내한다.

| 문제 | 규칙 |
| --- | --- |
| 상세 없음 | 20개 이상 노드 맵에는 최소 1개의 노드 상세가 필요 |
| 라벨 과다 | 80자 초과 라벨, 또는 `label — explanation` 형식에서 설명이 50자 초과인 라벨은 노드의 최대 10%까지만 허용 |
| 산문형 상세 | 60자 초과 상세에는 단순 문단이 아닌 목록, 표, 코드 블록, 라벨 라인(`**Role**: …`) 중 하나 이상이 포함되어야 함 |

상세 형식은 강제되지 않는다. 표, 라벨 라인, 번호 목록, 코드 블록 또는 조합 등 내용에 맞는 구조로 작성하면 된다.

- `--quality enforce|warn|off` / `MARKMAP_QUALITY`로 서버 동작을 설정한다(기본값 `enforce`; `warn`은 맵을 생성하고 문제를 `warnings`로 보고).
- `enforce` 모드에서도 도구 인자 `skipQualityCheck: true`를 사용할 수 있으며, 명시적으로 단순 변환을 요청한 사용자에게만 쓰도록 도구 설명에 제한되어 있다.
- 성공 결과는 맵이 사용한 요소(`quality`: nodes, details, structured details, tasks, links, images)와 권고 `hints`(예: front matter title 누락)를 함께 보고한다.

상세는 노드 아래 들여쓴 인용문으로 작성한다. 표, 목록, 코드 블록, 굵게, 인라인 코드, 링크가 호버 미리보기와 사이드 패널에 렌더링된다.

```markdown
- Authentication
  > | Item   | Value            |
  > | ------ | ---------------- |
  > | Method | capability token |
  >
  > - **Basis**: `SECURITY.md:12`
```

## 요구사항

1. Node.js **v20 이상** (`package.json`의 `engines.node: ">=20"`)
2. **서버 측 이미지 내보내기**(`format: png|jpg|svg`)를 쓰려면 Playwright와 Chromium 설치

```bash
npm install playwright
npx playwright install chromium
```

(`playwright`는 이 패키지의 optional dependency다.)

## 설치 및 실행

```bash
# npm에서 설치
npm install @jinzcdev/markmap-mcp-server -g

# 기본 실행
npx -y @jinzcdev/markmap-mcp-server

# 출력 디렉터리 지정 및 브라우저 자동 열기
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

Dockerfile은 `node:20-alpine` 기반이며 컨테이너 안에서 이미지 내보내기가 필요하면 주석 처리된 `npx playwright install --with-deps chromium` 라인을 활성화해야 한다.

### 로컬 클론 실행

```bash
git clone https://github.com/jinzcdev/markmap-mcp-server.git
cd markmap-mcp-server
npm install && npm run build
# 선택: 서버 측 이미지 내보내기 활성화
npx playwright install chromium
node build/index.js
```

개발 스크립트 (`package.json` 기준):

```bash
npm run build      # tsc 빌드 후 scripts/copy-assets.mjs로 에셋 복사
npm test           # vitest run
npm run test:watch # vitest watch
npm run dev        # tsc-watch + 자동 재시작
npm run format     # prettier --write
npm start          # node build/index.js
```

브라우저 에셋(`src/markmap/enhance/assets`)은 `npm run build` 시 컴파일 출력 옆으로 복사된다. MCP 서버 없이 샘플 페이지를 렌더링하려면:

```bash
node scripts/render-sample.mjs tests/fixtures/showcase.md out.html
# 오프라인 HTML: node scripts/render-sample.mjs <input.md> <output.html> --offline
```

## 사용법

MCP 클라이언트(Cursor / Claude Desktop 등) 설정 예시:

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

### 서버 설정 (CLI / 환경변수)

아래 설정은 서버 시작 시 결정되며 도구 인자가 아니다.

| 설정 | CLI | 환경변수 | 값 | 기본값 |
| --- | --- | --- | --- | --- |
| 출력 디렉터리 | `--output` / `-o` | `MARKMAP_DIR` | 디렉터리 경로 | `~/.markmap-mcp` |
| 브라우저 열기 | `--open [mode]` | `MARKMAP_OPEN` | `always` \| `never` \| `agent` (bare `--open` = `always`) | `never` |
| 반환 모드 | `--return-mode` | `MARKMAP_RETURN_MODE` | `path` \| `content` \| `both` | `path` |
| 오프라인 HTML | `--offline` | `MARKMAP_OFFLINE` | `true` \| `false` (CLI는 `--offline`로 활성화) | `false` |
| 품질 검사 | `--quality` | `MARKMAP_QUALITY` | `enforce` \| `warn` \| `off` | `enforce` |

CLI 플래그가 환경변수보다 우선한다. `--output`은 `MARKMAP_DIR`를 덮어쓴다. `--open`에 잘못된 값을 주면 오류로 종료한다.

반환 모드:

| 모드 | 의미 |
| --- | --- |
| `path` | 경로 JSON만 반환 (`htmlFilePath` + `filePath`) |
| `content` | 인라인 콘텐츠만 반환 (원시 HTML 텍스트 또는 base64 이미지 블록), 경로 없음 |
| `both` | 경로 JSON + 인라인 콘텐츠 |

생성된 HTML에는 항상 markmap 툴바, 영어 내보내기 라벨, 전체 펼침 노드가 포함된다.

### 예시 프롬프트

- "이 설계 문서를 마인드맵으로 요약해줘."
- "`./notes/architecture.md`를 마인드맵으로 변환해줘."
- "이 개요로 채팅에 보여줄 PNG 마인드맵을 만들어줘."

## 사용 가능한 도구

### `markdown_to_mindmap`

Markdown을 인터랙티브 마인드맵(및 선택적 이미지)으로 변환한다.

| 파라미터 | 타입 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `markdown` | string | — | Markdown 내용 (`inputPath`가 없으면 필수). 둘 다 주면 `markdown` 우선 |
| `inputPath` | string | — | **존재하는** 로컬 `.md` 파일의 절대 경로. 새 내용은 `markdown` 사용 |
| `format` | `html` \| `png` \| `svg` \| `jpg` | `html` | 출력 형식. 이미지 형식은 Playwright 필요 |
| `filename` | string | auto | 출력 기본 파일명 (정리 후 필요 시 `markmap-` 접두어, 같은 이름은 덮어씀) |
| `skipQualityCheck` | boolean | `false` | 품질 검사 건너뛰기. 명시적으로 단순 변환을 원하는 사용자용. **서버가 검사를 enforce할 때만 노출** |
| `open` | boolean | `false` | 결과를 브라우저에서 열지 여부. **서버 open 모드가 `agent`일 때만 노출** |

`returnMode=path` 반환 예시:

```json
{
  "htmlFilePath": "/path/to/markmap-….html",
  "filePath": "/path/to/markmap-….html"
}
```

이미지 형식에서는 `filePath`가 이미지 경로이고 `htmlFilePath`는 HTML 원본 경로다.

`returnMode=content`는 원시 HTML 텍스트 블록 또는 png/jpg/svg용 MCP `image` 콘텐츠 블록(base64)을 반환하며 경로 JSON은 없다. 200KB 이상의 HTML은 경로 JSON으로 폴백한다. `returnMode=both`는 경로 JSON과 위 인라인 콘텐츠를 함께 반환한다.

줌, 접기/펼치기, 검색, Level 메뉴, Export 메뉴는 **HTML 뷰어** 기능이다. 에이전트가 브라우저 클릭 없이 소비할 수 있는 것은 서버 측 `format: png|jpg|svg` 출력이다.

### `list_mindmaps`

출력 디렉터리의 최근 생성 파일을 최신순으로 나열한다. 이름이 `markmap`으로 시작하는 파일만 포함한다.

| 파라미터 | 타입 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `limit` | number | `20` | 최대 반환 파일 수 (1–200) |

반환: `{outputDir, files: [{name, filePath, size, mtimeMs, mtime}]}`.

### `get_mindmap`

절대 경로로 생성된 마인드맵 파일을 조회한다. 경로는 설정된 출력 디렉터리 안에 있어야 하며 경로 탈출(path traversal)은 거부된다.

| 파라미터 | 타입 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `filePath` | string | — | 마인드맵 파일(HTML 또는 이미지)의 절대 경로 |

반환: JSON `{filePath, mimeType, size}`. 200KB 미만의 HTML/SVG는 텍스트 콘텐츠 블록을 함께 붙인다. PNG/JPG는 메타데이터만 반환한다.

### `cleanup_mindmaps`

오래되었거나 모든 생성 마인드맵 파일을 삭제한다.

| 파라미터 | 타입 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `maxAgeDays` | number | `7` | 이 일수보다 오래된 파일 삭제 |
| `all` | boolean | `false` | true면 모든 markmap 파일 삭제 |
| `dryRun` | boolean | `false` | true면 삭제 없이 미리보기 |

### Prompt: `mindmap_from_content`

메모를 Markdown으로 구조화한 뒤 `markdown_to_mindmap`을 호출하도록 모델에 요청하는 도우미 프롬프트.

| 파라미터 | 타입 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `topic` | string | — | 마인드맵으로 정리할 주제 또는 원본 메모 |

## 저장소 구조

```text
.
├── src/
│   ├── index.ts                 # CLI/환경변수 파싱, MCP 서버 및 stdio 연결
│   ├── common/registry-base.ts
│   ├── mcp/tools/               # 도구 등록 (context, descriptions, markmap-tools, tool-registry)
│   ├── markmap/                 # createMarkmap, exportImage, lifecycle, escape, i18n
│   │   └── enhance/             # headingDetails, quality, text, tree, assets(client.js, style.css)
│   └── utils/logger.ts
├── scripts/                     # copy-assets.mjs, render-sample.mjs
├── tests/                       # unit, services, fixtures
├── docs/                        # markmap.svg, markmap_zh.svg
├── Dockerfile
├── package.json
├── README.md / README_zh-CN.md
└── AGENTS.md
```

## 주의사항

- 생성 파일은 이름이 `markmap-` 접두어로 시작하도록 관리되어 `list_mindmaps`/`cleanup_mindmaps`가 인식한다.
- HTML 뷰어는 기본적으로 CDN에서 d3/markmap을 불러온다. 오프라인 환경에서는 `--offline` 또는 `MARKMAP_OFFLINE=true`를 사용한다.
- 서버 측 이미지 내보내기는 `playwright`와 Chromium이 설치되어 있어야 한다.
- `--open agent`일 때만 도구에 `open` 파라미터가 노출되고, `--quality enforce`일 때만 `skipQualityCheck` 파라미터가 노출된다.
- MCP 서버 이름을 `markmap-dev` 등으로 등록했다면 도구는 `markmap-dev_markdown_to_mindmap`처럼 서버 이름 + `_` + 도구 이름으로 호출해야 한다. 이 서버는 리소스를 노출하지 않으므로 `list_mcp_resources`의 "does not support resources"는 정상이다.
- `inputPath`와 `markdown`을 동시에 주면 `markdown`이 우선하며 파일은 무시된다.

## Related Projects

| Project | Description |
| --- | --- |
| **[MarkXMind Online](https://github.com/jinzcdev/markxmind)** | Create XMind mind maps with Markdown online. [Try it →](https://markxmind.js.org/) |
| **[Obsidian MarkXMind Plugin](https://github.com/jinzcdev/obsidian-markxmind)** | Render XMindMark syntax as XMind mind maps inside Obsidian. |

## License

This project is licensed under the [MIT](./LICENSE) License.
