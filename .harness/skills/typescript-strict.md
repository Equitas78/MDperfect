---
id: typescript-strict
version: 1
summary: Strict TypeScript module boundaries, pure-logic separation, and zero-any discipline.
applies_to:
  - src/**/*.ts
  - src/**/*.tsx
  - harness/**/*.ts
tags: [typescript, architecture]
gates: [typecheck]
layers:
  invariants: "## Invariants"
  guidance: "## Guidance"
  scaffolding: "## Scaffolding"
---

## Invariants
- Never introduce `any` or `@ts-ignore` to silence type errors; narrow unions explicitly.
- Keep pure parsing, validation, and resolution modules free of React, DOM, or IDE APIs.
- Every exported pure function must have deterministic unit test coverage via `node:test`.

## Guidance
- Prefer discriminated unions (`{ ok: true, ... } | { ok: false, ... }`) for recoverable errors instead of throwing opaque strings.
- Keep modules focused on a single cohesive responsibility; split files cleanly when distinct domains emerge.

## Scaffolding
1. Inspect existing types in `types.ts` before adding new fields.
2. Write or update the pure helper first, without touching UI components.
3. Add a unit test covering both the happy path and an invalid-input edge case.
4. Run `npm run lint` and `npx tsx --test harness/tests/*.test.ts` immediately after editing.
