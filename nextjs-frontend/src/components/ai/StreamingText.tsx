'use client';

import { useMemo } from 'react';
import { m } from 'framer-motion';
import { DUR, EASE } from '@/lib/motion';

export interface StreamingTextProps {
  text: string;
  streaming?: boolean;
  reducedMotion?: boolean;
}

/**
 * Reveals whole words only — never half words — so Persian shaping is intact.
 * A trailing incomplete stream token is held back until it is complete.
 */
export function StreamingText({
  text,
  streaming = false,
  reducedMotion = false,
}: StreamingTextProps) {
  const parts = useMemo(() => text.split(/(\s+)/), [text]);
  const hasTrailingSpace = /\s$/.test(text);
  const visibleCount =
    streaming && !hasTrailingSpace ? Math.max(0, parts.length - 1) : parts.length;

  return (
    <span dir="rtl" className="whitespace-pre-wrap leading-relaxed">
      {parts.slice(0, visibleCount).map((part, index) => {
        if (!part) return null;
        if (/\s/.test(part)) {
          return <span key={index}>{part}</span>;
        }
        return (
          <m.span
            key={index}
            className="inline-block"
            initial={reducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DUR.fast, ease: EASE }}
          >
            {part}
          </m.span>
        );
      })}
      {streaming ? (
        <m.span
          aria-hidden="true"
          className="me-0.5 inline-block h-[1em] w-0.5 translate-y-[0.12em] rounded-full bg-amber align-middle"
          initial={{ opacity: 1 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: [1, 0.25, 1] }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: 0.9, repeat: Infinity, ease: EASE }
          }
        />
      ) : null}
    </span>
  );
}

export default StreamingText;
