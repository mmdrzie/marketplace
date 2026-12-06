# Deploying the free Vosk STT sidecar

The browser only records audio. The API forwards it to `voice-stt/`, a small
Python/FastAPI service running the Apache-2.0 `vosk-model-small-fa-0.42` model.
The service is CPU-only and needs about 300 MB of RAM.

**Vercel Functions cannot host this service.** Vercel runs short-lived Node
functions; Vosk is a long-running Python process with a native library and a
53 MB model. Run `voice-stt/` on a separate always-on host and point
`STT_SERVICE_URL` at it.

```
browser -> Next.js (Vercel) -> Hono API (Vercel/Render/VPS)
                                  |
                                  +-> voice-stt (Render/Railway/Fly/HF/VPS)
```

## Docker image

`voice-stt/Dockerfile` installs the runtime, bakes the model into the image and
listens on `$PORT` (default `2700`). Health check: `GET /health`.

```bash
docker build -t marketplace-stt ./voice-stt
docker run --rm -p 2700:2700 marketplace-stt
curl http://localhost:2700/health
```

Test the backend proxy after pointing it at the service:

```bash
curl https://<api-host>/api/v1/voice/health
# {"success":true,"data":{"ok":true,"sampleRate":16000}}
```

## Render

The repo includes `render.yaml`, so the fastest path is:

1. Render Dashboard → **New** → **Blueprint** → select this repository.
2. Apply the blueprint (`marketplace-voice-stt`, Docker, free plan).
3. Copy the service URL and set these on the **API** host:

```env
STT_SERVICE_URL=https://<render-service>.onrender.com
STT_TIMEOUT_MS=60000
STT_SHARED_SECRET=<random secret>
```

Set the same `STT_SHARED_SECRET` on the Render service (the blueprint asks for
it). The API sends it as `X-STT-Secret`; when empty, the sidecar accepts
unauthenticated requests (fine on a private network, not on a public URL).

The 60 s timeout covers a cold start. Redeploy the API and check
`/api/v1/voice/health`.

Manual alternative: New **Web Service** → root `voice-stt` → Runtime **Docker**
→ health check `/health`. Do not override `PORT`; Render injects it.

## Railway

1. New project → Deploy from the repository.
2. Set the service root to `voice-stt` (Dockerfile is detected).
3. Generate a public domain.
4. Set `STT_SERVICE_URL=https://<railway-domain>` on the API and redeploy.
5. `STT_TIMEOUT_MS=60000` is recommended for the first cold start.

## Fly.io

```bash
cd voice-stt
fly launch --no-deploy          # choose a name and region
fly secrets set PORT=2700
fly deploy
```

In `fly.toml`, keep `internal_port = 2700` and a health check on `/health`.
Set `STT_SERVICE_URL=https://<app>.fly.dev` on the API.

## Hugging Face Spaces (free CPU)

1. Create a **Docker** Space.
2. Upload the contents of `voice-stt/` (the model is baked by the Dockerfile).
3. Hugging Face requires the app to listen on `7860`; set the Space variable
   `PORT=7860`.
4. Use the stable Space URL as `STT_SERVICE_URL`:

```env
STT_SERVICE_URL=https://<user>-<space>.hf.space
```

Free Spaces sleep when idle; increase `STT_TIMEOUT_MS` to `60000` and expect a
slow first request.

## VPS (recommended for production)

```bash
docker build -t marketplace-stt ./voice-stt
docker run -d --restart unless-stopped --name marketplace-stt \
  -p 127.0.0.1:2700:2700 marketplace-stt
```

Keep the port private (the API is the only client) or put it behind a reverse
proxy. Then:

```env
# API host
STT_SERVICE_URL=http://127.0.0.1:2700
STT_TIMEOUT_MS=20000
```

## Security

The sidecar has no authentication of its own. On a public host, either restrict
it at the network/reverse-proxy level or expose it through a private network.
The API applies authentication/rate limits and is the intended client.

## Verify the whole chain

```bash
# 1. The sidecar itself
curl https://<stt-host>/health

# 2. The API can reach it
curl https://<api-host>/api/v1/voice/health

# 3. A short Persian clip through the API
curl -X POST https://<api-host>/api/v1/voice/transcribe \
  -H 'Content-Type: audio/wav' --data-binary @sample.wav
```

If step 2 returns `503 STT_UNAVAILABLE`, the API host cannot reach
`STT_SERVICE_URL`; fix the URL/network before testing the browser.
