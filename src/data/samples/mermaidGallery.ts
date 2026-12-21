import type { MarkdownDocument } from '../../engine/types';

export const MERMAID_GALLERY_DOC: MarkdownDocument = {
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
};
