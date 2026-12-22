import { Fragment, type ReactNode } from 'react';

/**
 * Lightweight renderer for the assistant's Markdown: bold, italics, inline code, bullet lists.
 *
 * The model answers in Markdown ("**Salle** : ...", "- item", "*important*"), and showing the raw
 * markers in the chat looks unfinished. This renders the few constructs it actually uses, without
 * pulling in a Markdown library for a chat bubble. Any marker the model leaves unbalanced is
 * dropped instead of being shown as text.
 */
const INLINE_PATTERN = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_)/g;

/** Drops leftover emphasis markers so no stray "**" or "__" ever reaches the bubble. */
function plain(text: string): string {
  return text.replace(/\*\*|__/g, '');
}

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = new RegExp(INLINE_PATTERN.source, 'g');
  let lastIndex = 0;
  let index = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const chunk = plain(text.slice(lastIndex, match.index));
      if (chunk !== '') nodes.push(chunk);
    }
    const token = match[0];
    if (token.startsWith('`')) {
      nodes.push(
        <code key={`${keyPrefix}-c-${index}`} className="rounded bg-secondary px-1 py-0.5 text-[0.85em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em key={`${keyPrefix}-i-${index}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
    index += 1;
  }
  if (lastIndex < text.length) {
    const chunk = plain(text.slice(lastIndex));
    if (chunk !== '') nodes.push(chunk);
  }
  return nodes;
}

export function MessageText({ content }: { content: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];

  function flushBullets() {
    if (bullets.length === 0) return;
    const items = bullets;
    bullets = [];
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-1 list-disc space-y-0.5 pl-5">
        {items.map((item, index) => (
          <li key={`li-${index}`}>{inline(item, `li-${blocks.length}-${index}`)}</li>
        ))}
      </ul>,
    );
  }

  content.split('\n').forEach((rawLine, lineIndex) => {
    const line = rawLine.trimEnd();
    if (line.trim() === '') {
      flushBullets();
      return;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      bullets.push(line.replace(/^\s*[-*•]\s+/, ''));
      return;
    }
    flushBullets();
    blocks.push(<p key={`p-${lineIndex}`}>{inline(line, `p-${lineIndex}`)}</p>);
  });
  flushBullets();

  return (
    <div className="text-sm leading-relaxed">
      {blocks.map((block, index) => (
        <Fragment key={index}>{block}</Fragment>
      ))}
    </div>
  );
}
