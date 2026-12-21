---
id: markdown-engine-safety
version: 1
summary: XSS-safe Markdown parsing, color sanitization, and line-offset parity invariants.
applies_to:
  - src/engine/**/*.ts
  - rust-engine/**/*.rs
tags: [markdown, security, parser]
gates: [unit-tests]
layers:
  invariants: "## Invariants"
  guidance: "## Guidance"
  scaffolding: "## Scaffolding"
---

## Invariants
- Never render raw unsanitized HTML strings from Markdown input; emit typed AST nodes only.
- Strip leading YAML frontmatter using exact line offsets so task toggles and heading jumps match 1-indexed source lines.
- Keep `rust-engine/` AST contracts in parity with `src/engine/types.ts`.

## Guidance
- Validate CSS colors strictly against an allowlist of hex, RGB/HSL, and safe named tokens before binding inline styles.
- Preserve exact character lengths in editor syntax tokenizers so transparent-text overlays never drift horizontally.

## Scaffolding
1. Check `src/engine/types.ts` and `rust-engine/src/ast.rs` side by side before changing AST shapes.
2. Add a regression test in `src/tests/markdownParser.test.ts` verifying 1-indexed line offsets.
3. Verify `sanitizeHref` and `sanitizeCssColor` reject `javascript:` and `url(...)` payloads.
