import katex from 'katex';
import type { ReactNode } from 'react';
import 'katex/dist/katex.min.css';

type MathSegment = { start: number; end: number; source: string; display: boolean };

const delimiters = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;

function mathSegments(text: string): MathSegment[] {
  const result: MathSegment[] = [];
  for (const match of text.matchAll(delimiters)) {
    const full = match[0];
    const source = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (source === undefined || match.index === undefined) continue;
    result.push({ start: match.index, end: match.index + full.length, source, display: match[1] !== undefined || match[2] !== undefined });
  }
  return result;
}

export function MathText({ text }: { text: string }) {
  const segments = mathSegments(text);
  if (!segments.length) return <>{text}</>;

  const content: ReactNode[] = [];
  let cursor = 0;
  for (const [index, segment] of segments.entries()) {
    if (segment.start > cursor) content.push(text.slice(cursor, segment.start));
    content.push(
      <span key={`math-${index}`} className={segment.display ? 'math-display' : 'math-inline'}
        dangerouslySetInnerHTML={{ __html: katex.renderToString(segment.source, {
          displayMode: segment.display, throwOnError: false, strict: 'ignore', maxSize: 20,
        }) }} />,
    );
    cursor = segment.end;
  }
  if (cursor < text.length) content.push(text.slice(cursor));
  return <>{content}</>;
}
