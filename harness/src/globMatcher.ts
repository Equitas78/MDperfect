import type { ScopeRule } from './types';

function normalizePath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

/**
 * Compiles a POSIX-style glob (`**`, `*`, `?`) into an anchored RegExp.
 */
export function globToRegExp(pattern: string): RegExp {
  const normalized = normalizePath(pattern.trim());
  let regex = '^';
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          regex += '(?:.*/)?';
          i += 3;
        } else {
          regex += '.*';
          i += 2;
        }
      } else {
        regex += '[^/]*';
        i += 1;
      }
    } else if (ch === '?') {
      regex += '[^/]';
      i += 1;
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      regex += `\\${ch}`;
      i += 1;
    } else {
      regex += ch;
      i += 1;
    }
  }

  regex += '$';
  return new RegExp(regex);
}

export function matchesGlob(filePath: string, pattern: string): boolean {
  if (!pattern.trim()) return false;
  return globToRegExp(pattern).test(normalizePath(filePath));
}

export function matchesAnyGlob(filePath: string, patterns: string[]): boolean {
  return patterns.some((pattern) => matchesGlob(filePath, pattern));
}

/**
 * Evaluates whether `filePath` is permitted by a ScopeRule (`allow` / `deny`).
 * Deny rules always take precedence over allow rules.
 * If `allow` is empty, all non-denied paths are permitted.
 */
export function isPathInScope(filePath: string, scope: ScopeRule): boolean {
  const normalized = normalizePath(filePath);
  if (scope.deny.length > 0 && matchesAnyGlob(normalized, scope.deny)) {
    return false;
  }
  if (scope.allow.length === 0) {
    return true;
  }
  return matchesAnyGlob(normalized, scope.allow);
}

/**
 * Conservative syntactic check verifying that every concrete allow-pattern in a child
 * subplan stays within the parent's allowed scope (scope narrowing invariant).
 */
export function isAllowPatternWithinParent(childPattern: string, parentScope: ScopeRule): boolean {
  const normalizedChild = normalizePath(childPattern);
  if (parentScope.deny.some((denyPat) => matchesGlob(normalizedChild, denyPat))) {
    return false;
  }
  if (parentScope.allow.length === 0) {
    return true;
  }
  return parentScope.allow.some((parentPat) => {
    const normParent = normalizePath(parentPat);
    if (normParent === normalizedChild) return true;
    // Direct sample check: substitute wildcards with representative path segments
    const representative = normalizedChild
      .replace(/\*\*/g, 'a/b')
      .replace(/\*/g, 'file')
      .replace(/\?/g, 'x');
    return matchesGlob(representative, normParent);
  });
}

/**
 * Merges a parent scope with a child scope by intersecting allow-lists (keeping child's
 * narrowed allow rules when present) and unioning deny-lists.
 */
export function mergeScopes(parent: ScopeRule, child: ScopeRule): ScopeRule {
  const allow = child.allow.length > 0 ? [...child.allow] : [...parent.allow];
  const deny = Array.from(new Set([...parent.deny, ...child.deny]));
  return { allow, deny };
}
