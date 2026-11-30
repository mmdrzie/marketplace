'use client';

import { Fragment } from 'react';

export function AnimatedWords({ text, className = '' }: { text: string; className?: string }) {
  const words = text.split(' ');

  return (
    <span className={className}>
      {words.map((word, i) => (
        <Fragment key={i}>
          <span
            className="inline-block ml-[0.28em] animate-fade-in-up"
            style={{ animationDelay: `${0.15 + i * 0.09}s`, animationFillMode: 'both' }}
          >
            {word}
          </span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </span>
  );
}
