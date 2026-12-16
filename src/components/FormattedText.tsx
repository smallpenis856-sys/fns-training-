import type { ReactNode } from 'react';

/** Renders simple *wording* markers as bold while leaving unmatched asterisks literal. */
export function FormattedText({ children }: { children: string }) {
  const parts: ReactNode[] = [];
  const pattern = /\*([^*\n]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(children))) {
    if (match.index > lastIndex) parts.push(children.slice(lastIndex, match.index));
    parts.push(<strong key={match.index}>{match[1]}</strong>);
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < children.length) parts.push(children.slice(lastIndex));
  return <>{parts}</>;
}
