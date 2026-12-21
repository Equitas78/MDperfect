import type { DocumentAst } from './types';
import { parseMarkdown as parseTsParity, toggleTaskLine as toggleTsParity } from './markdownEngine';

interface RustWasmExports {
  default: () => Promise<void>;
  parse_markdown_json: (source: string) => string;
  toggle_task_line: (source: string, targetLine: number) => string;
}

let wasmEngine: RustWasmExports | null = null;
let wasmInitAttempted = false;

const wasmModules = import.meta.glob('./wasm-pkg/md_perfect_engine.js');

/**
 * Attempts to load a compiled Rust/WASM engine artifact if the user
 * has run `wasm-pack build --target web --out-dir ../src/engine/wasm-pkg`.
 * Uses Vite's compile-time glob so unbuilt environments emit zero 404 requests.
 */
export async function initMarkdownEngine(): Promise<'rust-wasm' | 'ts-parity'> {
  if (wasmEngine) return 'rust-wasm';
  if (wasmInitAttempted) return 'ts-parity';
  wasmInitAttempted = true;

  const loader = wasmModules['./wasm-pkg/md_perfect_engine.js'];
  if (!loader) {
    return 'ts-parity';
  }

  try {
    const mod = (await loader()) as RustWasmExports;
    if (typeof mod?.default === 'function' && typeof mod?.parse_markdown_json === 'function') {
      await mod.default();
      wasmEngine = mod;
      return 'rust-wasm';
    }
  } catch {
    // Fall back to TS parity engine if WASM fails to instantiate
  }
  return 'ts-parity';
}

export function parseDocument(source: string): DocumentAst {
  if (wasmEngine) {
    try {
      const json = wasmEngine.parse_markdown_json(source);
      return JSON.parse(json) as DocumentAst;
    } catch {
      // Fall back to TS parity on any unexpected bridge error
    }
  }
  return parseTsParity(source);
}

export function toggleDocumentTask(source: string, targetLine: number): string {
  if (wasmEngine) {
    try {
      return wasmEngine.toggle_task_line(source, targetLine);
    } catch {
      // Fall back to TS parity
    }
  }
  return toggleTsParity(source, targetLine);
}

export function getActiveEngineKind(): 'rust-wasm' | 'ts-parity' {
  return wasmEngine ? 'rust-wasm' : 'ts-parity';
}
