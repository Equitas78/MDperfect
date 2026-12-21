# MD Perfect Rust Markdown Engine (`md-perfect-engine`)

This crate is the core Rust Markdown parsing engine for **MD Perfect**, designed to compile to WebAssembly (`wasm32-unknown-unknown`) for both the browser workbench and a Cursor / VS Code Custom Text Editor webview extension.

## Capabilities
- GFM parsing via `pulldown-cmark` with SIMD acceleration
- Deterministic structured AST (`DocumentAst`) with source line numbers (`line`) for scroll sync
- Automatic heading slugification & outline extraction
- Dedicated `MermaidDiagram` block extraction for zero-regex diagram mounting
- Safe URL sanitization (strips `javascript:` / unsafe URI schemes)
- Exact line-based GFM task list toggling (`toggle_task_line`)
- Document metrics (words, characters, reading time, diagrams, tables, tasks)

## Building for WebAssembly

```bash
cd rust-engine
wasm-pack build --target web --release --out-dir ../src/engine/wasm-pkg
```

Once compiled into `src/engine/wasm-pkg`, `src/engine/engineBridge.ts` automatically loads the compiled Rust `.wasm` engine at startup. Until `wasm-pkg` is built, the workbench runs the spec-identical TypeScript parity engine (`src/engine/markdownEngine.ts`) so the editor and reader behave identically across every environment.

## Running Rust Unit Tests

```bash
cd rust-engine
cargo test
```

## Cursor Extension Wrapper Contract (Phase 2)
When packaging MD Perfect as a Cursor extension (VS Code `CustomTextEditorProvider`):
1. Bundle `src/engine/wasm-pkg` alongside the webview React bundle.
2. Subscribe to `vscode.workspace.onDidChangeTextDocument` and send incremental text updates to the webview via `webview.postMessage({ type: 'update', content })`.
3. Forward interactive edits (typing, toolbar inserts, preview checkbox toggles) back to `WorkspaceEdit` in the extension host so Cursor's undo stack, Git diff, and AI inline edits stay natively synced.
