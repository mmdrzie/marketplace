'use client';

import Link from 'next/link';

/**
 * Previously a fake widget with hardcoded responses. It now links to the real
 * /ai assistant page, which streams real results from /api/v1/ai/assistant.
 */
export function AIAssistant() {
  return (
    <Link
      href="/ai"
      title="دستیار هوشمند"
      aria-label="باز کردن دستیار هوشمند"
      className="chrome-surface fixed bottom-20 md:bottom-24 left-6 z-[70] w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-glow-primary flex items-center justify-center hover:scale-105 transition-transform duration-200"
    >
      <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2l1.9 5.6 5.6 1.9-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2z" />
        <path d="M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15z" />
      </svg>
    </Link>
  );
}
