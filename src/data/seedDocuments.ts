import type { MarkdownDocument } from '../engine/types';

export const SEED_DOCUMENTS: MarkdownDocument[] = [
  {
    id: 'doc-rust-cursor-rfc',
    title: 'Rust Engine & Cursor Plugin RFC',
    filename: 'architecture-rfc.md',
    updatedAt: 1766260800000,
    content: `# MD Perfect: Rust Markdown Engine & Cursor Architecture

MD Perfect is built to solve two daily frustrations when reading technical specifications: cramped narrow preview panes on wide monitors and brittle Mermaid chart rendering that breaks while you type.

> [!NOTE]
> Use the **Standard / Wide / Full** width controls in the reader bar above to compare comfortable prose measure against full-bleed technical specifications on wide displays.

## System Pipeline

The parsing core lives in a standalone Rust crate (\`rust-engine/\`) powered by \`pulldown-cmark\` and compiled to WebAssembly via \`wasm-bindgen\`. Both this standalone web workbench and the upcoming Cursor extension consume the exact same JSON AST contract[^ast].

\`\`\`mermaid
flowchart LR
  Source[Markdown Document] --> Engine[Rust WASM Core]
  Engine --> AST[Structured Document AST]
  Engine --> Outline[Heading Outline Tree]
  AST --> Reader[Wide-Screen Reader]
  AST --> Tables[Responsive Wide Tables]
  AST --> Diagrams[Interactive Mermaid View]
  Reader -.->|Checkbox Toggle| Source
\`\`\`

## Editor Verification Checklist

Click any checkbox directly in the preview pane to toggle the underlying Markdown line in real time:

- [x] Implement deterministic AST parser with source-line mapping
- [x] Support Standard, Wide, and Full-bleed reading widths
- [x] Render Mermaid diagrams with zoom, pan, and fullscreen lightbox
- [x] Preserve interactive GFM task toggling and safe link sanitization
- [ ] Stress-test long architecture RFCs and nested tables
- [ ] Package Cursor \`CustomTextEditorProvider\` webview wrapper

## Wide-Screen Layout Matrix

Wide technical tables remain legible without squeezing columns or breaking alignment:

| Layout Mode | Prose Measure | Diagram Handling | Ideal Screen Width | Target Workflow |
| :--- | :---: | :--- | ---: | :--- |
| **Standard** | \`74ch\` | Smart wide breakout | 1280px – 1440px | Long-form writing & essays |
| **Wide** | \`1160px\` | Full container span | 1440px – 2560px | Engineering RFCs & API docs |
| **Full** | \`100% fluid\` | Edge-to-edge canvas | 2560px+ ultrawide | Large matrices & system maps |

## Cursor Extension Sync Flow

Once the editor feels rock-solid, the Cursor plugin wrapper bridges VS Code's \`TextDocument\` buffer directly into this webview without duplicating parsing logic:

\`\`\`mermaid
sequenceDiagram
  participant User as Writer in Cursor
  participant Host as Extension Host (TS)
  participant Wasm as Rust Engine (WASM)
  participant View as MD Perfect Webview

  User->>Host: Edits markdown or AI applies diff
  Host->>View: postMessage({ type: "sync", text })
  View->>Wasm: parse_markdown_json(text)
  Wasm-->>View: DocumentAst + Outline + Stats
  View-->>User: Live preview & Mermaid SVG update
  User->>View: Clicks task checkbox in preview
  View->>Host: postMessage({ type: "toggleTask", line })
  Host-->>User: Applies native WorkspaceEdit (undo-safe)
\`\`\`

## Core Rust Engine Entry Point

The crate in \`rust-engine/src/lib.rs\` exposes minimal, zero-copy-friendly bindings so the host wrapper stays thin:

\`\`\`rust
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn parse_markdown_json(source: &str) -> String {
    let ast = parse_markdown_ast(source);
    serde_json::to_string(&ast).unwrap_or_else(|_| "{}".to_string())
}

#[wasm_bindgen]
pub fn toggle_task_line(source: &str, target_line: usize) -> String {
    // Toggles [ ] <-> [x] on the exact 1-indexed Markdown line
    toggle_line_marker(source, target_line)
}
\`\`\`

> [!TIP]
> Try hovering over any Mermaid diagram above to **Zoom**, inspect the **Source**, **Copy SVG**, or open it in the **Fullscreen Lightbox**.

[^ast]: Sharing a typed block AST rather than raw HTML eliminates XSS risks and lets React mount interactive Mermaid and code components directly.
`,
  },
  {
    id: 'doc-mermaid-gallery',
    title: 'Mermaid Diagram Gallery',
    filename: 'mermaid-gallery.md',
    updatedAt: 1766257200000,
    content: `# Mermaid Diagram Testbed

Switch to **Read** mode and choose **Wide** or **Full** width to evaluate how complex diagrams breathe on large displays. Every chart supports zoom controls, SVG export, and fullscreen inspection.

## 1. Service Architecture Flowchart

\`\`\`mermaid
flowchart TD
  Client[Browser / Cursor Webview] --> Router{Engine Bridge}
  Router -->|WASM Built| Rust[Rust pulldown-cmark]
  Router -->|Fallback| TS[TypeScript Parity Engine]
  Rust --> IR[DocumentAst JSON]
  TS --> IR
  IR --> Prose[Typography Renderer]
  IR --> Code[Syntax Highlighter]
  IR --> Charts[Mermaid SVG Queue]
  Charts --> Cache[(Last Valid SVG)]
\`\`\`

## 2. Data Model (Entity Relationship)

\`\`\`mermaid
erDiagram
  WORKSPACE ||--o{ DOCUMENT : manages
  DOCUMENT ||--o{ HEADING : indexes
  DOCUMENT ||--o{ MERMAID_BLOCK : embeds
  DOCUMENT ||--o{ TASK_ITEM : tracks
  WORKSPACE {
    string id
    string theme
    string readingWidth
  }
  DOCUMENT {
    string id
    string filename
    int updatedAt
  }
\`\`\`

## 3. Document Lifecycle (State Machine)

\`\`\`mermaid
stateDiagram-v2
  [*] --> Editing
  Editing --> Parsing : Keystroke
  Parsing --> Rendered : Valid AST
  Rendered --> DiagramError : Incomplete Mermaid syntax
  DiagramError --> Rendered : Syntax fixed
  Rendered --> Exported : Download MD or HTML
  Exported --> Editing
\`\`\`

## 4. Implementation Roadmap (Gantt)

\`\`\`mermaid
gantt
  title MD Perfect Build Phases
  dateFormat YYYY-MM-DD
  section Phase 1 — Core Editor
  Rust AST Crate & Spec      :done, p1, 2026-01-01, 7d
  Wide-Screen Reader UI      :done, p2, after p1, 6d
  Mermaid Zoom & Lightbox    :active, p3, after p2, 5d
  section Phase 2 — Cursor Plugin
  CustomTextEditorProvider   :p4, after p3, 6d
  VSIX Packaging & Tests     :p5, after p4, 4d
\`\`\`
`,
  },
  {
    id: 'doc-formatting-spec',
    title: 'Markdown Formatting Spec',
    filename: 'formatting-spec.md',
    updatedAt: 1766253600000,
    content: `# Markdown Typography & Edge Cases

Use this document to verify inline formatting, nested lists, code blocks, callouts, and edge-case parsing.

## Heading Hierarchy

### Third-Level Subsection
#### Fourth-Level Technical Detail

Regular body prose balances comfortable line-height with crisp hierarchy. You can combine **bold emphasis**, *italic phrasing*, ***bold italics***, ~~strikethrough edits~~, and \`inline_code_tokens\` without triggering accidental formatting on \`snake_case_identifiers\` or plain words like parse_markdown_json.

## Callout Variants

> [!IMPORTANT]
> Blockquotes and callouts use subtle surface contrast and crisp 1px borders rather than heavy vertical accent stripes.

> [!WARNING]
> Links with unsafe protocols like \`javascript:\` are automatically neutralized to \`#\` during AST parsing.

> Standard blockquotes remain quiet and editorial for citing architecture decisions or external specifications.

## Nested Lists & Checklists

1. First ordered step with a link to [Mermaid Documentation](https://mermaid.js.org)
2. Second ordered step containing nested sub-items:
   - Unordered child item with **strong text**
   - Unordered child item with \`inline code\`
3. Third ordered step verifying clean vertical rhythm

### Interactive Task List

- [x] Verify escaped pipes inside table cells
- [x] Verify inline code containing pipe characters
- [ ] Test Find & Replace (\`Cmd/Ctrl + F\`) inside editor
- [ ] Test switching between Sans and Serif reading typography

## Escaped Characters & Code Table

| Construct | Raw Syntax | Rendered Result |
| :--- | :--- | :--- |
| Escaped Pipe | \`A \\| B\` | A \| B |
| Inline Pipe | \`\\\`x \\| y\\\`\` | \`x | y\` |
| Autolink | \`<https://rust-lang.org>\` | <https://rust-lang.org> |
| Strikethrough | \`~~deprecated~~\` | ~~deprecated~~ |

## TypeScript & Shell Highlighting

\`\`\`typescript
export interface CursorMessage {
  type: 'sync' | 'toggleTask' | 'revealLine';
  content?: string;
  line?: number;
}
\`\`\`

\`\`\`bash
# Compile the Rust crate to WebAssembly
cd rust-engine && wasm-pack build --target web --release --out-dir ../src/engine/wasm-pkg
\`\`\`

---

End of formatting verification sheet.
`,
  },
];
