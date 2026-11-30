'use client';

import { HERO_WORDS, RotatingWord } from './RotatingWord';

export { HERO_WORDS } from './RotatingWord';

/** Compatibility wrapper — use RotatingWord directly in new code. */
export function Typewriter({ words = HERO_WORDS }: { words?: readonly string[] }) {
  return <RotatingWord words={words} />;
}
