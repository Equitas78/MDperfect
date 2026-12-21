# MD Perfect

**MD Perfect** is a wide-screen Markdown reader and editor designed for technical specifications, engineering RFCs, and Mermaid-heavy documentation.

It pairs a syntax-highlighted Markdown editor with a spacious preview canvas, safe text and diagram colors, YAML frontmatter summaries, interactive task lists, local disk file auto-saving, and a modular Rust/WebAssembly parser core.

---

## Features

- **Wide-Screen Reading Layouts**: Switch between **Standard** (`74ch`), **Wide** (`1160px`), and **Full** (`100%`) reading widths, **Sans / Serif** typography, and **Split**, **Read**, or **Write** view modes with a resizable split pane and optional synchronized scrolling.
- **Syntax-Highlighted Markdown Editor**: Real-time Markdown syntax highlighting aligned over the native text editor (frontmatter, headings, fenced code and Mermaid blocks, callouts, lists, task checkboxes, tables, inline code, links, emphasis, and safe color spans), plus formatting toolbar, word-wrap/line-number toggle, and find & replace.
- **YAML Frontmatter Summary Header**: Parses leading `---` YAML frontmatter (scalars, quoted values, inline arrays, multi-line lists, and comments) into a collapsible **Properties** card at the top of the preview while preserving exact source-line offsets for headings and checkboxes.
- **Pinned Right-Hand Table of Contents**: Displays a live scrollspy **On this page** rail on wide viewports with click-to-jump heading navigation and a `TOC` toggle in the reader bar.
- **Interactive Mermaid Diagrams (v13)**: Renders flowcharts, sequence diagrams, Gantt charts, class/state/ER diagrams, and more with 4 selectable diagram palettes (**Cobalt**, **Forest**, **Warm**, **Vivid**), automatic contrast adjustment for custom box/section fills, zoom controls, source inspection, SVG copy/download, and a fullscreen lightbox.
- **Safe Text & Highlight Colors**: Supports `==highlight==`, `<mark>`, and sanitized `<span style="color: ...; background-color: ...">` spans via the editor color picker while blocking unsafe CSS or HTML injection.
- **Local Disk Open & Auto-Save**: Uses the browser File System Access API (`showOpenFilePicker` / `showSaveFilePicker`) to open local `.md` files and automatically save edits back to disk (`Ctrl/Cmd + S` or debounced auto-save), with graceful fallback for browsers without native file handle support.
- **Interactive Checklists & Export**: Click checkboxes directly in the preview to toggle the exact underlying Markdown line, and export documents as `.md`, standalone `.html` (with frontmatter and styles), or print-ready PDF.
- **Light & Dark Themes**: Full light and dark workspace themes persisted across sessions alongside user preferences and local workspace documents.

---

## Quick Start

### Prerequisites

- Node.js 18+ (or Bun)

### Install & Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npx tsx --test src/tests/*.test.ts` | Run the unit test suite (`node:test`) |

---

## Project Structure

```text
.
├── src/
│   ├── components/
│   │   ├── editor/          # MarkdownEditor, SyntaxOverlay, EditorToolbar, ColorPicker, FindReplaceBar
│   │   ├── layout/          # TopBar and ExportMenu
│   │   ├── mermaid/         # MermaidBlock, DiagramToolbar, MermaidLightbox
│   │   ├── preview/         # MarkdownPreview, FrontmatterCard, TableOfContentsRail, ReaderControlBar, block & inline renderers
│   │   └── sidebar/         # WorkspaceSidebar, DocumentListItem, DocumentOutlineList
│   ├── data/                # Built-in sample documents and colored templates
│   ├── engine/
│   │   ├── colors/          # Safe color sanitizer, contrast helpers, and palettes
│   │   ├── editor/          # Text editing helpers, search/replace, and Markdown syntax tokenizer
│   │   ├── mermaid/         # Mermaid theme builder, zoom clamping, and custom fill contrast enhancer
│   │   ├── parser/          # Block parser, inline parser, YAML frontmatter parser, tables, task toggler
│   │   ├── engineBridge.ts  # Bridge supporting Rust WASM core with deterministic TS fallback
│   │   ├── htmlExport.ts    # Standalone HTML exporter
│   │   └── types.ts         # Shared DocumentAst, frontmatter, and workspace types
│   ├── hooks/               # Workspace state, auto-save timers, scroll sync, split-pane resize
│   ├── tests/               # Unit tests for parser, frontmatter, highlighter, colors, Mermaid, and storage
│   └── utils/               # Local File System Access bridge, storage sanitization, export helpers
└── rust-engine/             # Standalone Rust crate mirroring the JSON DocumentAst contract
    ├── Cargo.toml
    └── src/                 # ast.rs, frontmatter.rs, inline.rs, lib.rs, parser.rs, sanitize.rs, tasks.rs
```

---

## Rust / WebAssembly Core (`rust-engine/`)

`rust-engine/` contains a standalone Rust crate built around `pulldown-cmark`, `serde`, and `wasm-bindgen` that mirrors the TypeScript `DocumentAst` contract (including YAML frontmatter parsing, line-accurate heading outlines, task toggling, and URL/color sanitization).

To compile the crate to WebAssembly when a Rust toolchain and `wasm-pack` are installed:

```bash
cd rust-engine
wasm-pack build --target web --release
```

When the compiled WASM module is not present, `src/engine/engineBridge.ts` automatically falls back to the deterministic TypeScript parser with identical AST output.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + S` | Save current document to its linked local file (or prompt Save As) |
| `Ctrl/Cmd + B` | Bold selection |
| `Ctrl/Cmd + I` | Italicize selection |
| `Ctrl/Cmd + K` | Insert Markdown link |
| `Ctrl/Cmd + F` | Open editor find & replace |
| `Tab` / `Shift + Tab` | Indent / outdent selected lines |

---

## Packaging for Desktop & Cursor

- **Windows Desktop Editor**: Because MD Perfect is a self-contained static Vite bundle (`dist/`) with a Rust core (`rust-engine/`), it can be wrapped with [Tauri v2](https://v2.tauri.app/) to ship a lightweight native `.exe`/`.msi` installer with `.md` file-type association and native filesystem access.
- **Cursor / VS Code Extension**: The UI and AST engine can also be hosted inside a VS Code `CustomTextEditorProvider` webview, bridging `TextDocument` updates and checkbox toggles over `postMessage` without duplicating Markdown parsing logic.

---

## Portable Agent Harness (`harness/` & `.harness/`)

This repository also includes a standalone, headless **Portable Agent Harness** (`harness/`) with zero UI or IDE dependencies. It manages extensible plans & typed subplans (`epic`, `feature`, `bugfix`, `spike`, `migration`, or custom types), capability-layered skills (`invariants`, `guidance`, `scaffolding`), executable verification gates, agent capability profiles (`frontier`, `standard`, `legacy`), IDE adapter compilers (`.cursor/rules/*.mdc`, `AGENTS.md`, `CLAUDE.md`), and a stdio MCP server.

- Usage, CLI, and MCP guide: **[`harness/README.md`](./harness/README.md)**
- Complete v1 Schema Reference: **[`harness/SCHEMA.md`](./harness/SCHEMA.md)**

