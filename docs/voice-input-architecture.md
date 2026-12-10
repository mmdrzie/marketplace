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

## Free server STT (Vosk)

The default input mode is **auto**: Web Speech when the browser supports it,
the free Vosk server loop otherwise. The server path is available on every
browser, so Chrome, Firefox, Safari and mobile share the same continuous,
hands-free flow whenever the browser path is unavailable or not preferred. One
tap opens the microphone and the local VAD closes each utterance after about
0.8 s of silence; the clip is transcribed by the free local Vosk Persian model
and enters the existing AI pipeline. There is no press-and-hold step: the loop
pauses while the assistant thinks/speaks and re-arms automatically when the
answer is delivered. A second tap ends the conversation and closes the
microphone.

The input selector in the composer offers three persisted modes:

- **خودکار** (default): Web Speech when it is usable, server otherwise.
- **سرور**: the server loop on every browser.
- **مرورگر**: Web Speech only; this is the mode that exposes the continuous
  live call and full barge-in, where the browser supports it.

The waveform **call button** is the continuous conversation control in every
mode. It follows the active path: the server loop in server/auto-server mode and
the Web Speech live call in browser mode. In server mode the small one-shot mic
is hidden to avoid a duplicate control; in browser mode the mic remains for
one-shot dictation. A call is a single toggle: the first tap starts the call and
asks for microphone permission; once granted the microphone is active
automatically, with no second activation tap. While a call is active the red
button is the only voice control, and tapping it ends the call rather than just
muting the microphone.

In server mode the assistant reads answers with the local Cilla voice, with
browser `speechSynthesis` as the fallback. `getUserMedia` is retried with plain
`{ audio: true }` when Safari or an embedded browser rejects advanced
constraints. In-app browsers that block the microphone entirely still require
opening the page in Chrome/Safari.

```text
browser getUserMedia + ScriptProcessor
  -> local VAD (onset 80 ms, silence 800 ms)
  -> 16 kHz mono PCM WAV
  -> POST /api/v1/voice/transcribe
  -> voice-stt/ (FastAPI + Vosk, CPU)
  -> transcript into the existing onTranscript/AI pipeline
  -> pause while thinking/speaking -> resume
```

- Limits: 60 seconds per clip (the browser submits at 55 s), 8 MB,
  20 requests/minute per IP by default.
- Voice uploads use their own 8 MB body limit; the global 1 MB JSON limit does
  not apply to `/api/v1/voice/*`.
- `GET /api/v1/voice/health` reports whether the API host can reach the STT
  sidecar. A deployed API without the sidecar returns 503 here.
- When `NEXT_PUBLIC_API_URL` is a loopback URL but the page is opened from a
  phone, tunnel or deployed host, the browser uses the same-origin Next proxy
  instead of calling its own `localhost`.
- The Vosk model is `vosk-model-small-fa-0.42` (53 MB, Apache-2.0, ~300 MB RAM).
- Audio and transcript text are not logged.
- A failed transcription is reported inline and the loop keeps listening, so
  one network hiccup does not end the conversation.
- This is half-duplex: the microphone is paused while the assistant speaks, so
  barge-in over the assistant's own voice still needs streaming STT (WebSocket
  Vosk or faster-whisper). Browser Web Speech calls keep full barge-in.
- Capture pauses while the tab is hidden.
- If accuracy is insufficient on real noisy speech, the next step is a larger
  Vosk model or faster-whisper large-v3 on a stronger server.

### Spoken answers without Web Speech

Speech output is independent of speech input. `useVoiceSession.speak()` no
longer requires `SpeechRecognition`; on a browser that only lacks recognition
(for example Firefox), the assistant still reads its answer:

- Starting hands-free mode loads/unlocks the local Cilla Mini Persian voice
  inside the click gesture; answers use it with the normal pacing controls.
- The first activation shows a generic preparation dialog with the real
  download percentage. It closes by itself when the voice is ready and never
  names the engine or model files.
- If the Cilla model is unavailable, `speechSynthesis` is the fallback.
- If neither engine exists, the answer is text-only.
- TTS never opens a second microphone stream; the meter loop is skipped when
  no recogniser owns the mic.

Setup:

```bash
cd voice-stt
python -m venv .venv
.venv/bin/pip install -r requirements.txt   # Windows: .venv\Scripts\pip
./download-model.sh                        # Windows: .\download-model.ps1
./start.sh                                 # Windows: .\start.ps1
```

```env
# backend/.env
STT_SERVICE_URL=http://127.0.0.1:2700
STT_MAX_BYTES=8000000
STT_TIMEOUT_MS=20000
VOICE_RATE_LIMIT=20
VOICE_RATE_WINDOW=60
```

## Mobile testing over HTTPS

`SpeechRecognition` and `getUserMedia` only work in a secure context. A phone
opening `http://192.168.x.x:3000` is **not** a secure context, so voice input
cannot work there by design. Use one HTTPS tunnel for the Next app and let Next
proxy `/api` to the local backend:

```env
# nextjs-frontend/.env.local
NEXT_PUBLIC_API_URL=
API_PROXY_TARGET=http://localhost:4000
NEXT_PUBLIC_DEV_ORIGINS=localhost,<tunnel-host>

# backend/.env
FRONTEND_URL=http://localhost:3000,https://<tunnel-host>
```

```bash
cloudflared tunnel --url http://localhost:3000
```

Open the generated `https://<tunnel-host>` on the phone, use Android Chrome or
iOS Safari, allow the microphone, and test. The same-origin proxy keeps cookies
working and avoids CORS.

If the microphone button is still disabled or an error appears, the message now
distinguishes:

- **insecure-context** — the page is not HTTPS/localhost.
- **service-unavailable** — the browser exposes no `SpeechRecognition` (common
  in in-app browsers, Firefox on Android and some iOS browsers).
- **language-unsupported** — the device has no Persian `fa-IR` recogniser.
- **permission-denied** / **mic-unavailable** — OS/browser permission.

Only the last two are fixable by guidance. The first two on a secure page mean
the browser cannot do on-device recognition, and a server-side STT fallback is
required.

## Manual validation required

Real Android/iOS, Bluetooth, speaker echo and noisy-room behavior still require
physical-device testing. The local unit tests cover lifecycle, endpoint
priorities, stop words, backchannels, seed reconciliation, multi-result joining,
retry de-duplication and spoken-answer shaping, not acoustic performance. The
free Vosk fallback was validated with a clean Persian sample (4.6 s clip,
~0.8 s transcription), not with real noisy phone audio; measure its WER on
real marketplace utterances before relying on it alone.

The continuous server loop itself was exercised end to end in a desktop browser
with a synthetic microphone and that sample: one tap started listening, the VAD
closed the turn, Vosk returned the transcript, the assistant answered, the loop
re-armed automatically, and a second tap stopped capture. The same run with
`SpeechRecognition` removed confirmed that the answer was synthesized by Cilla
and that no second microphone stream was opened. The remaining test is a real
phone microphone in a normal room.
