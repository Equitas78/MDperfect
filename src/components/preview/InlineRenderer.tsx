import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { InlineNode } from '../../engine/types';
import { assertNever } from '../../utils/assertNever';

const ResilientImage: React.FC<{ src: string; alt: string; title?: string }> = ({
  src,
  alt,
  title,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src || src === '#') {
    return (
      <span className="my-4 inline-flex items-center gap-2.5 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-[#F4F4F2] dark:bg-[#141820] px-4 py-3 text-xs text-[#63635E] dark:text-[#94A3B8]">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>{alt || 'Image unavailable'}</span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      title={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="my-5 max-w-full rounded-xl border border-[#E5E5E1] dark:border-[#232936]"
    />
  );
};

export function renderInlines(
  nodes: InlineNode[],
  keyPrefix: string,
  inheritColor = false,
): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'strong':
        return (
          <strong
            key={key}
            className={
              inheritColor
                ? 'font-semibold'
                : 'font-semibold text-[#141413] dark:text-[#F8FAFC]'
            }
          >
            {renderInlines(node.children, key, inheritColor)}
          </strong>
        );
      case 'emphasis':
        return (
          <em key={key} className="italic">
            {renderInlines(node.children, key, inheritColor)}
          </em>
        );
      case 'strikethrough':
        return (
          <del key={key} className="line-through opacity-70">
            {renderInlines(node.children, key, inheritColor)}
          </del>
        );
      case 'highlight':
        return (
          <mark
            key={key}
            style={{
              backgroundColor: node.background,
              color: node.color,
            }}
            className={
              node.background
                ? 'px-1 py-0.5 rounded-sm'
                : 'px-1 py-0.5 rounded-sm bg-amber-200/80 text-[#141413] dark:bg-amber-400/25 dark:text-amber-100'
            }
          >
            {renderInlines(node.children, key, true)}
          </mark>
        );
      case 'styledText':
        return (
          <span
            key={key}
            style={{
              color: node.color,
              backgroundColor: node.background,
            }}
            className={node.background ? 'px-1 py-0.5 rounded-sm' : undefined}
          >
            {renderInlines(node.children, key, Boolean(node.color) || inheritColor)}
          </span>
        );
      case 'code':
        return (
          <code
            key={key}
            className="font-mono text-[0.86em] px-1.5 py-0.5 rounded-md bg-[#F0F0EC] dark:bg-[#1B2230] text-[#141413] dark:text-[#E2E8F0] border border-[#E5E5E1]/80 dark:border-[#2A3346]"
          >
            {node.value}
          </code>
        );
      case 'link': {
        const external = node.href.startsWith('http://') || node.href.startsWith('https://');
        return (
          <a
            key={key}
            href={node.href}
            title={node.title}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="text-[#2563EB] dark:text-[#60A5FA] underline decoration-[#2563EB]/35 dark:decoration-[#60A5FA]/40 underline-offset-3 hover:decoration-[#2563EB] dark:hover:decoration-[#60A5FA] transition-colors"
          >
            {renderInlines(node.children, key)}
          </a>
        );
      }
      case 'image':
        return <ResilientImage key={key} src={node.src} alt={node.alt} title={node.title} />;
      case 'footnoteRef':
        return (
          <sup key={key} className="ml-0.5 font-mono text-[11px]">
            <a
              href={`#fn-${node.label}`}
              className="text-[#2563EB] dark:text-[#60A5FA] hover:underline"
            >
              [{node.label}]
            </a>
          </sup>
        );
      case 'lineBreak':
        return <br key={key} />;
      default:
        return assertNever(node);
    }
  });
}
