# AI Assistant (`/ai`)

Real, grounded assistant for the marketplace. It never invents listings: every
result card links to an item that came from an existing backend service.

## Architecture

- `backend/src/routes/ai.ts` — `POST /api/v1/ai/assistant`, SSE stream.
- `backend/src/domain/ai/` — provider abstraction, tools over existing services,
  deterministic ranking, system prompt.
- `nextjs-frontend/src/hooks/useAssistantStream.ts` — SSE parser + state machine
  + `AbortController`.
- `nextjs-frontend/src/hooks/useVoiceSession.ts` — real browser speech APIs
  (`SpeechRecognition`, `AnalyserNode`, `SpeechSynthesis`) with explicit
  unsupported state, never simulated speech.
- `nextjs-frontend/src/components/ai/` — orb, waveform, messages, source
  tracker, results carousel, input.
- `nextjs-frontend/src/app/(public)/ai/page.tsx` — server shell + metadata.

## Wire format

SSE frames `data: {json}\n\n`. Event union (see `src/types/ai.ts`):
`intent`, `source_start`, `source_done`, `token`, `results`, `done`, `error`.

## Configuration

| Env | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Server-side provider key. Without it the deterministic local assistant runs the same repository-backed tools (no invented results). |
| `AI_MODEL` | Model id; no model is hardcoded as the only option. |
| `AI_RATE_LIMIT`, `AI_RATE_WINDOW` | Per-IP/user throttle. |

## Assumptions

- Web Speech API support for `fa-IR` varies by browser/OS. When recognition or
  synthesis is unavailable the mic is disabled with an explicit message; no
  transcript is ever fabricated.
- The assistant is an enhancement, not the only channel: text input and
  captions always work, `aria-live="polite"` announces replies, and reduced
  motion is honoured.
- Tool outputs are untrusted data: prompt-injection instructions inside listing
  text are ignored by the system prompt, and outputs are sanitized before
  display.
- Without a provider key — or when the provider fails — the local assistant
  still answers from real repository rows; the `/search?q=` fallback is used
  only for empty results or an aborted stream.

## Verification

`npm run typecheck -w backend`, `npm test -w backend`, frontend `tsc --noEmit`,
eslint on changed files, vitest, and a live SSR check of `/ai`.
