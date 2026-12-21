import type { MarkdownDocument } from '../../engine/types';

export const ARCHITECTURE_RFC_DOC: MarkdownDocument = {
  id: 'doc-rust-cursor-rfc',
  title: 'Rust Engine & Cursor Plugin RFC',
  filename: 'architecture-rfc.md',
  updatedAt: 1766260800000,
  content: `---
status: Active RFC
owner: Core Architecture
target: Windows Desktop & Cursor Plugin
updated: 2026-12-21
tags: [rust-wasm, wide-screen, mermaid, local-files]
---

# MD Perfect: Rust Markdown Engine & Cursor Architecture

MD Perfect is built to solve two daily frustrations when reading technical specifications: cramped narrow preview panes on wide monitors and brittle Mermaid chart rendering that breaks while you type.

> [!NOTE]
> Use the **Standard / Wide / Full** width controls in the reader bar above to compare comfortable prose measure against full-bleed technical specifications on wide displays.

## System Pipeline

The parsing core lives in a standalone Rust crate (\`rust-engine/\`) powered by \`pulldown-cmark\` and compiled to WebAssembly via \`wasm-bindgen\`. Both this standalone web workbench and the upcoming Cursor extension consume the exact same JSON AST contract[^ast].

\`\`\`mermaid
flowchart LR
  subgraph Input["Authoring"]
    Source[Markdown Document]:::blue
  end
  subgraph Core["Rust Engine"]
    Engine[Rust WASM Core]:::emerald
    AST[Structured Document AST]:::emerald
    Outline[Heading Outline Tree]:::emerald
  end
  subgraph Output["Wide-Screen Canvas"]
    Reader[Wide-Screen Reader]:::amber
    Tables[Responsive Wide Tables]:::violet
    Diagrams[Interactive Mermaid View]:::amber
  end
  Source --> Engine
  Engine --> AST
  Engine --> Outline
  AST --> Reader
  AST --> Tables
  AST --> Diagrams
  Reader -.->|Checkbox Toggle| Source
  style Input fill:#EFF6FF,stroke:#3B82F6
  style Core fill:#ECFDF5,stroke:#10B981
  style Output fill:#FFFBEB,stroke:#F59E0B
  classDef blue fill:#DBEAFE,stroke:#2563EB,color:#1E3A8A
  classDef emerald fill:#D1FAE5,stroke:#059669,color:#064E3B
  classDef amber fill:#FEF3C7,stroke:#D97706,color:#78350F
  classDef violet fill:#EDE9FE,stroke:#7C3AED,color:#4C1D95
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

  rect rgba(59, 130, 246, 0.12)
    Note right of User: Sync & Parse Phase
    User->>Host: Edits markdown or AI applies diff
    Host->>View: postMessage({ type: "sync", text })
    View->>Wasm: parse_markdown_json(text)
    Wasm-->>View: DocumentAst + Outline + Stats
    View-->>User: Live preview & Mermaid SVG update
  end
  rect rgba(16, 185, 129, 0.14)
    Note right of View: Interactive Edit Roundtrip
    User->>View: Clicks task checkbox in preview
    View->>Host: postMessage({ type: "toggleTask", line })
    Host-->>User: Applies native WorkspaceEdit (undo-safe)
  end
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
};
