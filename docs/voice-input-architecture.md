# Voice Input Architecture

User-side voice input for the AI assistant. This document covers the path from
the live-call button to the AI request boundary, plus the pacing controls that
shape the spoken answer. Cilla model weights and audio decoding are out of
scope.

## Model assets

The Cilla Mini (fa) checkpoint is ~107 MB, above GitHub's 100 MB file limit, so
it is not committed. `nextjs-frontend/public/model/` is git-ignored and filled
on demand from a dedicated release repository:

- Source: <https://github.com/mmdrzie/marketplace-tts-model/releases/tag/v1>
- Fetch: `npm run model:fetch` (also runs via `predev` / `prebuild`)
- Re-download everything: `npm run model:fetch:force`
- Verify local files without network: `node scripts/fetch-tts-model.mjs --validate`
- Mirror or offline copy: set `TTS_MODEL_BASE_URL` (http(s) prefix or a local
  directory holding the same asset names)
- Script: `nextjs-frontend/scripts/fetch-tts-model.mjs` — idempotent, quiet when
  complete, verifies size and SHA-256, and warns instead of failing when offline
  (`--strict` turns that into a non-zero exit).

Files: `model.safetensors`, `config.json`, `tokenizer.json` and
`voices/{parisa,voice1,voice2}.safetensors`. The WebAssembly runtime stays
vendored under `public/vendor/phonon-tts` (~16 MB).

## Ownership

| Concern | Owner |
|---|---|
| Live-call button / UI | `components/ai/ChatInput.tsx`, `components/ai/AssistantChat.tsx` |
| Session, recognition, mic, VAD, turn lifecycle | `hooks/useVoiceSession.ts` |
| Single turn text buffer | `lib/voiceTurn.ts` (`VoiceTurn`) |
| Single endpoint timer | `lib/voiceEndpoint.ts` (`createEndpointArbiter`) |
| Endpointing / stop words / backchannels / spoken text | `lib/conversationPolicy.ts` |
| Spoken-answer shaping for Cilla | `lib/speakFormatter.ts`, `lib/cillaPauses.ts`, `lib/latinSpeech.ts` |
| Cilla pacing / dev tuning | `lib/cillaTts.ts`, `lib/cillaTuning.ts` |
| User message + AI request boundary | `hooks/useAssistantStream.ts` |

## Invariants

1. One active recogniser per session; stale instance callbacks are ignored by
   `callGenerationRef`.
2. One `VoiceTurn` per utterance. `seed`, `finals`, `interim`, `seedRange`,
   `resultBase` and `submitted` live in the same object.
3. Interim text is displayed but never submitted. `finalText()` excludes it.
4. Exactly one endpoint timer exists. All finalization paths call
   `EndpointArbiter.request()` with an `utteranceId`, reason and priority.
5. At most one barge-in candidate exists. VAD/`onspeechstart`/words nominate;
   words confirm; echo and backchannels do not interrupt.
6. A submitted utterance is immutable. A late result can only start a new
   utterance with a new epoch.
7. Repeated phrases in a later turn are allowed. Dedupe is per utterance, never
   global.
8. Retry reuses the existing user message; it never appends a duplicate.

## Turn lifecycle

```text
idle
 └─ start/beginCall → listening
      ├─ VAD speech_start / onspeechstart / onresult → capturing
      ├─ assistant speaking → candidate → confirm → interrupted (seeded turn)
      ├─ endpoint signal → ending
      │    ├─ final text → submitOnce → submitted
      │    └─ no text     → repair hint + discard
      └─ error/stop → idle/error
```

## Endpoint policy

- Desktop VAD and Android `onspeechend`/final results all call
  `EndpointArbiter.request()`.
- Priorities: `onend` > `vad-end` > `recognizer-end` > `final-result` >
  `seed-watchdog`.
- `endpointHint()` adjusts the grace:
  - terminator → shorter delay
  - trailing comma/conjunction → longer continuation window
- `adaptiveSilenceMs()` adjusts the desktop VAD silence for production configs.
- If speech resumes inside the window, the pending endpoint is cancelled and
  the same `VoiceTurn` continues.
- A desktop final without a VAD end gets a bounded fallback request.

## Interruption policy

- Candidate sources: VAD (desktop), `onspeechstart` (Android), credible words.
- The candidate window is 1400ms on desktop and 2200ms on Android Chromium,
  where the recogniser can deliver its first words later.
- Explicit stop words (`بس`, `صبر کن`, `وایسا`, `کافیه`, `نه`, `stop`) and
  phrases (`قطع کن`, `ولش کن`, `یه لحظه`, `نگه دار`, `اجازه بده`) bypass the
  normal 350ms grace and 140ms word debounce.
- Short acknowledgements (`آره`, `بله`, `باشه`, `اوهوم`, `خب`, `دقیقا`) are
  backchannels and do not interrupt.
- `isEchoLike` / `isExactEcho` reject Cilla's own words before confirmation.
  A short phrase that reorders the same words is a real question, not echo.
- On confirmation, `interrupt()` cancels playback, discards pre-interruption
  buffers, seeds the interrupting words, and schedules a seeded finalize
  watchdog.
- A final correction for the seed replaces the seed text by `seedRange`; it is
  never appended.

## Transcript repair

The submitted final text is the user's verbatim transcript. The backend repairs
a copy at the model boundary (`prepareAssistantInput` in
`src/domain/ai/userSpeech.ts`), so the chat bubble and stored conversation keep
what the user actually said:

- character/digit/spacing normalisation for every request;
- curated brand/model/city/part correction only for `mode: 'voice'`;
- conservative fuzzy matching with a unique winner and a protected-word list;
- ambiguous names are left unchanged and confirmed with one short question by
  the persona prompt.

## Spoken answer

The backend also receives `mode: 'voice'` and uses a stricter voice system
prompt (2–3 short sentences, no lists/Markdown/URLs/emoji). `toSpokenAnswer()`
shapes only the TTS view: it removes code fences, inline code, Markdown
links/images/decorations, URLs and emojis. The chat message and stored history
are unchanged. `formatSpeechText()` still runs afterwards.

### Cilla pacing and prosody

- A final `؟` or `!` is preserved. The old formatter replaced it with a period,
  which flattened every closing question into a statement.
- No extra comma is injected after verbs by default. The assistant's own
  punctuation and the sentence gap carry the rhythm; the old verb-comma rules
  are opt-in as `pauseMode: 'light'` or `'strong'` for A/B listening.
- Latin model tokens are converted for speech before Cilla sees them:
  `SUV` → «اس یو وی»، `MVM` → «امویام»، `S5` → «اس 5» (Cilla reads the digit
  as «پنج»), `Pro` → «پرو». Cilla otherwise drops Latin letters silently,
  which was the main cause of “meaningless” spoken sentences.
- Common glued Persian compounds and plurals are normalised before both the
  chat and Cilla: `مد نظرته` → `مدنظرته`، `دستدومش`، `دیگهای`، `ماشینها`،
  `خانهها`. The rules are curated and protect non-plural words such as
  `تنها`, `بها` and `رها`.
- Each sentence is spoken as one piece. Long sentences are split only at comma
  or semicolon boundaries; they are never packed into 40-token chunks, because
  Cilla's model card warns that this makes it repeat or lose words.
- The first 20 ms of each sentence is muted and faded in over 10 ms. The old
  70 ms mute could clip the first phoneme when the model started speaking
  immediately.
- Sentence boundaries get 220 ms of silence and internal clauses 80 ms, so the
  assistant does not rush from one sentence into the next.
- The arbitrary per-sentence seed was removed; the runtime's own default seed
  is used. Temperature stays at the model default of 0.3.
- Playback rate is 1 by default. A slightly lower rate (0.97–0.99) is available
  in the dev tuning object; it also lowers pitch because Web Audio resamples.

In development, the next sentence can be tuned live from the browser console:

```js
window.__cillaTuning = {
  temperature: 0.4,
  seed: 1234,
  sentencePauseMs: 240,
  clausePauseMs: 90,
  startMuteMs: 20,
  startFadeMs: 10,
  pauseMode: 'off',      // 'off' | 'light' | 'strong'
  conversational: false,
  rate: 0.98,
};
window.__cillaEngine.speak('سلام! این یک آزمایش است.', 'parisa');
```

`window.__cillaEngine` and `window.__cillaTuning` exist only in development
builds. Production always uses the defaults above.

## Repair and UI

- An empty turn after real speech produces
  `inputHint = 'متوجه نشدم؛ دوباره بگو.'`.
- A second consecutive empty turn escalates to a suggestion to speak more
  clearly or type the message; the counter resets on a successful submit.
- The hint clears on the next speech start or result.
- `partialTranscript` is rendered in the live chat bubble and the orb overlay;
  it is never added to `messages`.

## Diagnostics

Development-only traces:
- `[voice-trace] state`, `result`, `barge-candidate`, `barge-confirmed`,
  `barge-stop-word`, `backchannel-ignored`, `endpoint-fire`, `seed-reconciled`,
  `seed-finalize-deferred`, `repair-prompt`.
- `[voice-stt]` recognition lifecycle.
- `[voice-tts] first-chunk`, `[cilla-tts] first-audio`.

### Transcript text trace

Raw transcripts are user data and stay off by default. Enable both sides only
while debugging a real device:

```env
# backend/.env
AI_TRACE_USER_SPEECH=1
# nextjs-frontend/.env.local
NEXT_PUBLIC_VOICE_TRACE_TEXT=1
# nextjs-frontend/.env.local — exact text handed to Cilla
NEXT_PUBLIC_CILLA_TRACE_TEXT=1
```

- `[ai-trace] user-speech` (backend) logs `{ mode, raw, model, corrections }`
  so a wrong transcript and its repair are visible together.
- `[voice-trace-text]` (browser) logs the submitted final text, barge-in
  phrases, stop words, backchannels and echo decisions.
- `[cilla-tts] text` / `[cilla-tts] piece` log the exact formatted sentence and
  each piece Cilla speaks. Use this to find a word that is split or replaced.
- All flags are development-only. They must never be enabled in production.

## Manual validation required

Real Android/iOS, Bluetooth, speaker echo and noisy-room behavior still require
physical-device testing. The local unit tests cover lifecycle, endpoint
priorities, stop words, backchannels, seed reconciliation, multi-result joining,
retry de-duplication and spoken-answer shaping, not acoustic performance.
