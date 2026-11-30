# POST /api/v1/ai/assistant (SSE)

Streaming AI search assistant. Mounted on the existing `/api/v1` prefix; no new
SQL and no new npm dependency are used.

## Request

```http
POST /api/v1/ai/assistant
Content-Type: application/json
```

```json
{
  "messages": [
    { "role": "user", "content": "تویوتا ۲۰۲۰ تهران" }
  ],
  "context": { "city": "تهران" }
}
```

Validation (zod): `messages` 1–10 turns, roles `user`/`assistant`, each
`content` 1–1000 chars, optional `context.city` ≤100 chars, unknown keys
rejected. Invalid bodies return the standard project error shape with HTTP 422:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "issues": [] } }
```

## SSE wire format (chosen shape)

`Content-Type: text/event-stream`. **Every event is exactly one `data:` line
followed by a blank line; there is no separate `event:` field.** The
discriminator is the `type` key inside the JSON payload (the same shape as the
frontend's `AiEvent` union):

```
data: {"type":"intent","filters":[{"key":"city","label":"شهر","value":"تهران"}]}

data: {"type":"source_start","source":"listings"}

data: {"type":"source_done","source":"listings","count":6}

data: {"type":"token","text":"..."}

data: {"type":"results","items":[{"id":"1","type":"listing","title":"...","url":"/listings/...","matchScore":82,"source":"listings"}]}

data: {"type":"done"}

```

Event vocabulary:

| event | payload |
| --- | --- |
| `intent` | `{ filters: AiFilter[] }` (`{ key, label, value }`), emitted first |
| `source_start` | `{ source }` where source ∈ `listings`/`parts`/`workshops`/`tenders`/`content` |
| `source_done` | `{ source, count }` |
| `token` | `{ text }` — sanitized answer fragment |
| `results` | `{ items: AiResultItem[] }` — ranked, deduped, ≤12 items, `matchScore` 0–100 |
| `done` | `{ }` — always the last event |
| `error` | `{ code, fallback? }` — e.g. `ai_unavailable`, `ai_timeout`; followed by `done` |

Result item shape: `{ id, type, title, subtitle?, price?, city?, url, imageUrl?, matchScore, source }`, with `price` serialized as a display string.

## Behavior

- Provider: `AnthropicProvider` uses plain `fetch` against
  `https://api.anthropic.com/v1/messages` with streaming enabled. Model comes
  from `AI_MODEL` (dev-only documented default in `src/domain/ai/config.ts`).
- Tool loop: at most 3 rounds. Tools are `search_listings`, `search_parts`,
  `search_workshops`, `search_tenders`, `search_content`; each returns ≤6
  normalized items from **existing** repositories/services. Tool output is
  wrapped in `<TOOL_RESULT>` delimiters and treated as untrusted data; the
  Persian system prompt forbids following instructions embedded in it, making
  legal/financial promises, and answering outside tool results.
- Ranking is pure (`src/domain/ai/ranking.ts`): relevance + filter coverage,
  clamped 0–100, stable tie-breaking.
- Guardrails: `rateLimiter('ai')` (per IP), 25s `AbortSignal` timeout, token and
  turn caps, HTML/control-character stripping, and request-id-only logging.
  When the API key is missing (or the provider fails) the local assistant
  takes over: it runs the same repository-backed tools and streams real
  results; an aborted stream emits `error{code:'ai_timeout', fallback}`.

## Environment

| variable | required | default |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | no (local fallback when absent) | — |
| `AI_MODEL` | no | `claude-3-5-haiku-20241022` |
| `AI_RATE_LIMIT` / `AI_RATE_WINDOW` | no | `10` / `60` seconds |

## Assumptions

- Frontend detail URLs follow existing Next.js routes: `/listings/[slug]`,
  `/parts/[id]`, `/workshops/[slug]`, `/tenders/[id]`, and `/news/[slug]` or
  `/encyclopedia/[slug]` depending on content type.
- Tenders may exist under either the legacy `open` or domain `active` status;
  the tool accepts both via the existing tender repository.
- Parts have no city filter in the database; `brand` is applied by combining the
  existing `listParts({ q })` query with a brand query, deduped by part id.
- Ranking relies on data already present in normalized items (city/brand/year/
  price); it does not issue extra queries.
