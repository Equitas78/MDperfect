import fs from 'node:fs';
import path from 'node:path';
import { compileEnabledAdapters, type GeneratedAdapterFile } from './adapterCompiler';
import type { HarnessWorkspace, ResolvedPlanBundle } from './types';

export {
  compileAgentInstructionMarkdown,
  compileCursorRules,
  compileEnabledAdapters,
  type GeneratedAdapterFile,
} from './adapterCompiler';

/**
 * Writes compiled adapter files to the repository root.
 */
export function syncAdaptersToDisk(
  workspace: HarnessWorkspace,
  bundle: ResolvedPlanBundle,
): GeneratedAdapterFile[] {
  const files = compileEnabledAdapters(workspace, bundle);
  for (const file of files) {
    const absPath = path.join(workspace.repoRoot, file.relativePath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, file.content, 'utf8');
  }
  return files;
}
