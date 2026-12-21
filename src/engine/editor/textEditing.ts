export interface TextEditResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

export function wrapSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  before: string,
  after: string,
  placeholder: string,
): TextEditResult {
  const selected = content.slice(selectionStart, selectionEnd);
  const inner = selected || placeholder;
  const replacement = `${before}${inner}${after}`;
  const nextContent = content.slice(0, selectionStart) + replacement + content.slice(selectionEnd);
  const nextStart = selectionStart + before.length;
  const nextEnd = nextStart + inner.length;
  return { content: nextContent, selectionStart: nextStart, selectionEnd: nextEnd };
}

export function insertLinePrefix(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
): TextEditResult {
  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineEndIdx = content.indexOf('\n', selectionEnd);
  const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
  const selectedBlock = content.slice(lineStart, lineEnd);
  const updatedBlock = selectedBlock
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');

  const nextContent = content.slice(0, lineStart) + updatedBlock + content.slice(lineEnd);
  return {
    content: nextContent,
    selectionStart: selectionStart + prefix.length,
    selectionEnd: selectionEnd + (updatedBlock.length - selectedBlock.length),
  };
}

export function insertBlockSnippet(
  content: string,
  cursorPos: number,
  snippet: string,
): TextEditResult {
  const before = content.slice(0, cursorPos);
  const after = content.slice(cursorPos);
  const needsLeadingNewline =
    before.length > 0 && !before.endsWith('\n\n')
      ? before.endsWith('\n')
        ? '\n'
        : '\n\n'
      : '';
  const needsTrailingNewline = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '\n';
  const insertion = `${needsLeadingNewline}${snippet}${needsTrailingNewline}`;
  const nextContent = before + insertion + after;
  const nextCursor = before.length + insertion.length;
  return {
    content: nextContent,
    selectionStart: nextCursor,
    selectionEnd: nextCursor,
  };
}

export function indentSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  outdent: boolean,
): TextEditResult {
  if (!outdent && selectionStart === selectionEnd) {
    const nextContent = content.slice(0, selectionStart) + '  ' + content.slice(selectionEnd);
    return {
      content: nextContent,
      selectionStart: selectionStart + 2,
      selectionEnd: selectionStart + 2,
    };
  }

  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineEndIdx = content.indexOf('\n', selectionEnd);
  const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
  const block = content.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  let firstLineDelta = 0;
  let totalDelta = 0;
  const nextLines = lines.map((line, index) => {
    if (outdent) {
      if (line.startsWith('  ')) {
        if (index === 0) firstLineDelta = -2;
        totalDelta -= 2;
        return line.slice(2);
      }
      if (line.startsWith('\t') || line.startsWith(' ')) {
        if (index === 0) firstLineDelta = -1;
        totalDelta -= 1;
        return line.slice(1);
      }
      return line;
    }
    if (index === 0) firstLineDelta = 2;
    totalDelta += 2;
    return `  ${line}`;
  });

  const nextContent = content.slice(0, lineStart) + nextLines.join('\n') + content.slice(lineEnd);
  return {
    content: nextContent,
    selectionStart: Math.max(lineStart, selectionStart + firstLineDelta),
    selectionEnd: Math.max(lineStart, selectionEnd + totalDelta),
  };
}
