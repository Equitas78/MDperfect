import readline from 'node:readline';
import { runGatesForBundle } from './gateRunner';
import { loadHarnessWorkspace } from './loader';
import { resolvePlanBundle } from './resolver';
import { completePlanTask } from './taskUpdater';
import type { GateTrigger } from './types';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const MCP_TOOLS = [
  {
    name: 'plan_resolve',
    description:
      'Resolve the active implementation plan, requirements, scope boundaries, capability-sliced skills, and gates for a target agent profile.',
    inputSchema: {
      type: 'object',
      properties: {
        profile_id: { type: 'string', description: 'Agent profile ID (e.g. frontier, standard, legacy)' },
        plan_id: { type: 'string', description: 'Optional plan or subplan ID' },
        phase_id: { type: 'string', description: 'Optional phase ID override' },
        touched_files: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional relative file paths to match glob-scoped skills',
        },
      },
    },
  },
  {
    name: 'skills_resolve',
    description:
      'Return only the portable skills matching the active plan and touched files, sliced strictly to the active profile layers.',
    inputSchema: {
      type: 'object',
      properties: {
        profile_id: { type: 'string' },
        plan_id: { type: 'string' },
        touched_files: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'gate_run',
    description:
      'Execute all applicable verification gates (command, path_boundary, diff_budget, human_approval, custom) and record signed receipts.',
    inputSchema: {
      type: 'object',
      required: ['when'],
      properties: {
        when: { type: 'string', enum: ['on_edit', 'on_phase_complete', 'on_plan_complete'] },
        profile_id: { type: 'string' },
        plan_id: { type: 'string' },
        phase_id: { type: 'string' },
      },
    },
  },
  {
    name: 'task_complete',
    description:
      'Mark a plan task ([T#]) complete in Markdown only after all blocking gates have fresh passing receipts for the current working tree.',
    inputSchema: {
      type: 'object',
      required: ['task_id'],
      properties: {
        task_id: { type: 'string' },
        profile_id: { type: 'string' },
        plan_id: { type: 'string' },
      },
    },
  },
];

function toolJsonResult(payload: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

/**
 * Pure JSON-RPC 2.0 MCP request handler (testable directly without stdio plumbing).
 */
export function handleMcpRequest(req: JsonRpcRequest, repoRoot: string): JsonRpcResponse | null {
  const id = req.id ?? null;

  if (req.method === 'notifications/initialized') {
    return null;
  }

  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'portable-agent-harness', version: '1.0.0' },
        capabilities: { tools: {} },
      },
    };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS },
    };
  }

  if (req.method === 'tools/call') {
    const params = req.params ?? {};
    const name = typeof params.name === 'string' ? params.name : '';
    const args =
      params.arguments && typeof params.arguments === 'object'
        ? (params.arguments as Record<string, unknown>)
        : {};

    try {
      const workspace = loadHarnessWorkspace(repoRoot);
      const profileId = typeof args.profile_id === 'string' ? args.profile_id : undefined;
      const planId = typeof args.plan_id === 'string' ? args.plan_id : undefined;
      const phaseId = typeof args.phase_id === 'string' ? args.phase_id : undefined;
      const touchedFiles = Array.isArray(args.touched_files)
        ? args.touched_files.filter((f): f is string => typeof f === 'string')
        : [];

      if (name === 'plan_resolve') {
        const bundle = resolvePlanBundle(workspace, { profileId, planId, phaseId, touchedFiles });
        return { jsonrpc: '2.0', id, result: toolJsonResult(bundle) };
      }

      if (name === 'skills_resolve') {
        const bundle = resolvePlanBundle(workspace, { profileId, planId, touchedFiles });
        return {
          jsonrpc: '2.0',
          id,
          result: toolJsonResult({
            profile: bundle.profile.id,
            layers: bundle.profile.skill_layers,
            skills: bundle.skills,
          }),
        };
      }

      if (name === 'gate_run') {
        const when = (typeof args.when === 'string' ? args.when : 'on_phase_complete') as GateTrigger;
        const bundle = resolvePlanBundle(workspace, { profileId, planId, phaseId });
        const runResult = runGatesForBundle(workspace, bundle, { when });
        return {
          jsonrpc: '2.0',
          id,
          result: toolJsonResult(runResult, !runResult.pass),
        };
      }

      if (name === 'task_complete') {
        const taskId = typeof args.task_id === 'string' ? args.task_id : '';
        const res = completePlanTask(workspace, { taskId, planId, profileId });
        return { jsonrpc: '2.0', id, result: toolJsonResult(res, !res.ok) };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown MCP tool "${name}".` },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: toolJsonResult(
          { error: err instanceof Error ? err.message : String(err) },
          true,
        ),
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Unsupported MCP method "${req.method}".` },
  };
}

/**
 * Starts a line-delimited JSON-RPC 2.0 MCP stdio server for Cursor, Claude Code, Codex, or Windsurf.
 */
export function startMcpStdioServer(repoRoot: string): void {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const res = handleMcpRequest(req, repoRoot);
      if (res) {
        process.stdout.write(`${JSON.stringify(res)}\n`);
      }
    } catch (err) {
      const parseErr: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: `Invalid JSON-RPC payload: ${err instanceof Error ? err.message : String(err)}`,
        },
      };
      process.stdout.write(`${JSON.stringify(parseErr)}\n`);
    }
  });
}
