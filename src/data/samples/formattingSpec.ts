import type { MarkdownDocument } from '../../engine/types';

export const FORMATTING_SPEC_DOC: MarkdownDocument = {
  id: 'doc-formatting-spec',
  title: 'Markdown Formatting Spec',
  filename: 'formatting-spec.md',
  updatedAt: 1766253600000,
  content: `# Markdown Typography & Edge Cases

Use this document to verify inline formatting, nested lists, code blocks, callouts, and edge-case parsing.

## Heading Hierarchy

### Third-Level Subsection
#### Fourth-Level Technical Detail

Regular body prose balances comfortable line-height with crisp hierarchy. You can combine **bold emphasis**, *italic phrasing*, ***bold italics***, ~~strikethrough edits~~, ==default highlights==, and \`inline_code_tokens\` without triggering accidental formatting on \`snake_case_identifiers\` or plain words like parse_markdown_json.

## Text Colors & Highlights

Use the **Palette** button in the editor toolbar or write safe inline styles directly:

- Status indicators: <span style="color: #059669">**Passing**</span> · <span style="color: #D97706">**In Review**</span> · <span style="color: #DC2626">**Blocked**</span> · <span style="color: #2563EB">**Scheduled**</span>
- Highlights: ==standard yellow highlight==, <mark style="background: #DBEAFE; color: #1E3A8A">cobalt callout mark</mark>, <mark style="background: #DCFCE7; color: #14532D">emerald approval mark</mark>, and <mark style="background: #FFE4E6; color: #881337">rose alert mark</mark>.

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
};
