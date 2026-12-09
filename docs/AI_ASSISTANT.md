# AI Assistant (`/ai`)

Real, grounded assistant for the marketplace. It never invents listings: every
result card links to an item that came from an existing backend service.

## Architecture

The project owns the orchestration. External vendors are interchangeable
transport adapters behind one normalized contract:

```text
AssistantChat → useAssistantStream → POST /api/v1/ai/assistant (SSE)
                                            │
                                     routes/ai.ts
                                            │
                              AssistantService (prompt, tools,
                              3-round cap, ranking, sanitizing)
                                            │
                                  AiProvider interface
                          ┌─────────────────┴─────────────────┐
                  AnthropicProvider                OpenAICompatibleProvider
                  (/v1/messages)                   (/chat/completions)
                                                          │
                       Kilo · OpenAI · DeepSeek · Groq · OpenRouter · Together
                       Fireworks · Mistral · Ollama · vLLM · any compatible API
```

- `backend/src/routes/ai.ts` — `POST /api/v1/ai/assistant`, SSE stream,
  configurable timeout, provider/model log line (never the key).
- `backend/src/domain/ai/` — provider contract, config/factory, tools over
  existing services, deterministic ranking, system prompt, error normalization.
- `backend/src/domain/ai/provider/` — `AnthropicProvider`,
  `OpenAICompatibleProvider`, `createProvider.ts`, incremental SSE decoder.
- `nextjs-frontend/src/hooks/useAssistantStream.ts` — SSE parser + state machine
  + `AbortController`.
- `nextjs-frontend/src/hooks/useVoiceSession.ts` — real browser speech APIs
  (`SpeechRecognition`, `AnalyserNode`, `SpeechSynthesis`) with explicit
  unsupported state, never simulated speech. Voice and Cilla Mini TTS are
  client-side and provider-agnostic.
- `nextjs-frontend/src/components/ai/` — orb, waveform, messages, source
  tracker, results carousel, input.
- `nextjs-frontend/src/app/(public)/ai/page.tsx` — server shell + metadata.

The browser only talks to the backend. Vendor formats never cross the SSE wire.

## Assistant persona

`AssistantService` owns one warm, conversational Persian persona
(`AI_SYSTEM_PROMPT`) and a stricter voice variant (`AI_VOICE_SYSTEM_PROMPT`).
Requests may include `mode: "voice"` for a live call; the voice prompt limits
answers to 2–3 short sentences, forbids lists/Markdown/URLs/emoji and keeps
structured listing details in the UI cards. `mode: "text"` uses the base prompt
and may include a short result list. The local fallback in
`src/domain/ai/localAssistant.ts` follows the same mode split.

## Voice transcript repair

Browser speech is not a clean typed sentence. Before filters, tools, the local
fallback or the provider see a user turn, `AssistantService.run()` calls
`prepareAssistantInput()` from `src/domain/ai/userSpeech.ts`:

- **Normalisation (every mode):** Arabic `ي/ك` and diacritics become Persian,
  Persian/Arabic digits become ASCII, split prefixes such as «می خوام» are
  joined, and spoken unit spellings such as «تومن»/«ملیون» are corrected.
  Measurable number words also become digits: «پونصد میلیون» → «500 میلیون»,
  «دو میلیارد و پانصد میلیون» → «2 میلیارد و 500 میلیون».
- **Domain repair (`mode: "voice"` only):** a curated brand/model/city/part
  vocabulary fixes known recogniser misspellings (`پجو → پژو`, `کوماسو →
  کوماتسو`, `هیما → هایما`). Edit-distance matches are accepted only with a
  clear winner; protected everyday words and names are never rewritten.
  Ambiguous input is left unchanged so the model can ask one short question.
- The deterministic price filter supports `هزار`, `میلیون` and `میلیارد`.
  A bare «۵۰۰ تومان» is ambiguous marketplace slang, so it does not emit a
  misleading price chip; the model still reads the sentence and can clarify.
- The displayed chat history and session storage keep the original transcript;
  only the request copy is repaired.
- For device debugging, `AI_TRACE_USER_SPEECH=1` logs
  `{ raw, model, corrections }` in the backend console. It is development-only
  and off by default.

The persona prompt also tells the model that a transcript may be incomplete or
misspelled, to use the marketplace vocabulary, and to confirm uncertain
brand/model/city names instead of guessing.

## Voice input

The default voice input is the continuous server path on every browser: a local
VAD closes each utterance after a short silence and the free local Vosk Persian
model (`voice-stt/`, Apache-2.0, CPU-only) transcribes it. One tap starts the
conversation and one tap ends it; the loop pauses while the assistant
thinks/speaks and resumes after the answer. The transcript enters the same
`onTranscript` boundary, so AI tools, domain repair and Cilla speech are
unchanged. A persisted composer selector can switch to `خودکار` (Web Speech when
usable) or `مرورگر` (Web Speech only, for the continuous live call). The
waveform call button always starts the active continuous conversation: the
server loop in server mode, or the Web Speech live call in browser mode; it
falls back to the server when Web Speech is unavailable. Answers are spoken
through the local Cilla Mini voice (browser `speechSynthesis` as a fallback).
See `docs/voice-input-architecture.md` for setup, limits and the half-duplex
limitation.

## Voice pacing

Cilla Mini receives only the spoken view (`toSpokenAnswer` → `formatSpeechText`).
The backend Persian quality pass also fixes common glued compounds and plurals
(`مد نظرته` → `مدنظرته`، `دستدومش`، `دیگهای`، `ماشینها`، `خانهها`) before the
text reaches either the chat or Cilla. The rules are curated and idempotent;
non-plural words such as `تنها`، `بها` and `رها` are protected.
The voice system prompt asks the model to write model codes in Persian
(`S5` → «اس پنج»), and the formatter is a safety net that speaks any Latin
token that still arrives (`SUV` → «اس یو وی»، `S5` → «اس 5»، `Pro` → «پرو»)
instead of letting Cilla drop it. The formatter also preserves a final `؟`/`!`
so closing questions keep their intonation and lets the engine add 220 ms
between sentences and 80 ms between clauses. Each sentence is spoken as one
piece; long sentences split only at comma/semicolon boundaries, never into
40-token chunks that make Cilla repeat words. The first 20 ms is muted with a
10 ms fade-in to avoid clipping the first phoneme. No extra verb commas are
injected by default; `light`/`strong` modes remain for A/B listening. The
engine uses the runtime's default seed and temperature 0.3; no arbitrary
per-sentence seed is forced.

In development, `window.__cillaTuning` can change temperature, seed, pauses,
pause mode, conversational rewriting and playback rate live, and
`window.__cillaEngine.speak(text, voice)` auditions a sentence without going
through the chat. Both handles are development-only. See
`docs/voice-input-architecture.md` for the exact snippet.

## Wire format

SSE frames `data: {json}\n\n`. Event union (see `src/types/ai.ts`):
`intent`, `source_start`, `source_done`, `token`, `results`, `done`, `error`.

Error codes are provider-neutral: `ai_auth` (401/403), `ai_balance` (402),
`ai_rate_limit` (429), `ai_timeout`, `ai_network`, `ai_bad_response`,
`ai_stream_interrupted`, `ai_unavailable`. Upstream bodies are never forwarded.

## Provider configuration

| Env | Purpose |
|---|---|
| `AI_PROVIDER` | `anthropic` (default), `openai-compatible`, or a preset: `kilo`, `openai`, `agnes`, `deepseek`, `groq`, `openrouter`, `together`, `fireworks`, `mistral`, `ollama`, `vllm`. |
| `AI_API_KEY` | Backend-only secret. Never use `NEXT_PUBLIC_*`. |
| `AI_BASE_URL` | Optional override of the API root. `openai-compatible` requires it. |
| `AI_MODEL` | Model id. Required when a key is set; no model is permanently hardcoded. |
| `AI_TIMEOUT_MS` | 5 000–180 000, default 45 000. Covers the whole tool loop. |
| `AI_MAX_TOKENS` | 1–8 192, default 700. |
| `ANTHROPIC_API_KEY` | Legacy alias, still supported when `AI_PROVIDER` is unset or `anthropic`. |
| `AI_RATE_LIMIT`, `AI_RATE_WINDOW` | Per-IP throttle. |

### Kilo Gateway (OpenAI-compatible)

```env
AI_PROVIDER=kilo
AI_API_KEY=<your-kilo-key>
AI_MODEL=<model-id-from-kilo>
```

The preset base URL is `https://ai-gateway.kilo.ai/api/v1`; the adapter calls
`POST /chat/completions`. Kilo is just one configurable destination — the
factory is not coupled to it.

### Agnes AI (OpenAI-compatible)

```env
AI_PROVIDER=agnes
AI_API_KEY=<your-agnes-key>
AI_MODEL=agnes-2.5-flash
```

The preset base URL is `https://apihub.agnes-ai.com/v1`; the adapter calls
`POST /chat/completions` with `Authorization: Bearer <key>`. Documented text
models: `agnes-3.0-flash`, `agnes-2.5-flash`, `agnes-2.0-flash`, `agnes-1.5-flash`.

### Anthropic

```env
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<key>
AI_MODEL=claude-sonnet-4-5
```

`AI_BASE_URL` may point at a proxy or the Messages endpoint directly.

### Generic OpenAI-compatible endpoint

```env
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://host.example/v1
AI_API_KEY=<key>
AI_MODEL=<model>
```

The adapter appends `/chat/completions` unless the URL already ends with it.
Loopback hosts (`localhost`, `127.0.0.1`, `::1`) are allowed without a key for
Ollama/vLLM/LM Studio.

### Switching providers or models

Change `.env` and restart the backend. No frontend change, no code change.
At boot the server logs the selected provider, model and base host and exits on
an invalid configuration. Without a key (or on any provider failure) the
deterministic local assistant keeps answering from real repository rows.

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

## Security / pre-deployment

- API keys stay in backend environment variables; they are never sent to the
  browser, logged, or stored in `localStorage`/`sessionStorage`.
- `POST /api/v1/ai/assistant` is currently **anonymous** and protected only by
  the per-IP rate limit (`AI_RATE_LIMIT`, default 10/60 s; disabled in
  development). Every answer can consume paid provider tokens. Before exposing
  the assistant publicly, require authentication and/or add a per-user budget
  (or keep a free/local provider) — this is a deployment decision, not handled
  by the adapter layer.
- Provider error messages and bodies never reach the client; only stable codes
  and the `/search?q=` fallback do.

## Troubleshooting

| Symptom | Check |
|---|---|
| Boot exits with `AI configuration error` | Invalid `AI_PROVIDER`, missing `AI_BASE_URL`, missing `AI_MODEL` while a key is set, or a non-http URL. |
| `ai_auth` | Wrong/revoked key, or the key was placed in a frontend env var. |
| `ai_balance` | Provider account has no remaining credit (Kilo/OpenAI/Groq). |
| `ai_rate_limit` | Provider quota, not the local limiter. Lower traffic or upgrade the plan. |
| `ai_network` | Host unreachable from the backend's network (firewall, region block, proxy). |
| `ai_timeout` | Model too slow or `AI_TIMEOUT_MS` too low; raise it or pick a faster model. |
| `ai_bad_response` | Upstream ignored `stream: true`, returned malformed JSON/tool arguments, or the model id is wrong. |
| `ai_stream_interrupted` | Connection dropped mid-stream, upstream error frame, or the client aborted. |
| Answers look local | No key configured, `isAvailable()` false, or the provider failed — this is the intended safe fallback. |

## Verification

```bash
npm run typecheck -w backend
npm test -w backend
npm run lint:arch -w backend
```

Provider/factory/integration tests are in `backend/tests/ai/`:
`provider.openai.test.ts`, `provider.factory.test.ts`, `assistant.provider.test.ts`.
They use mocked `fetch` and require no real API key. A live first connection
requires a valid key and a real `AI_MODEL` in `backend/.env`, then a restart and
a message from the existing `/ai` page.

Frontend compatibility is unchanged: the browser receives the same `AiEvent`
shape from the same endpoint. Run `npx vitest run src/lib/aiSse.test.ts
src/components/ai/AssistantChat.cilla.test.tsx` in `nextjs-frontend`; these
cover the wire parser and the voice/Cilla finalization path.
