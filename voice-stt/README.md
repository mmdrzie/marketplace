# Marketplace Vosk STT

Free, offline, Persian-only speech-to-text for the AI assistant. The browser
records 16 kHz mono PCM WAV and the backend forwards it here; no third-party
speech API is used.

- Model: `vosk-model-small-fa-0.42` (53 MB, Apache-2.0)
- Runtime: Python + Vosk, CPU only, about 300 MB RAM
- Endpoint: `POST /transcribe` with `Content-Type: audio/wav`
- Health: `GET /health`

## Setup

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\download-model.ps1
.\start.ps1
```

Linux/macOS:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
./download-model.sh
./start.sh
```

The model directory can be overridden with `STT_MODEL_DIR`; the maximum clip
length with `STT_MAX_SECONDS` (default 60).

## Contract

```http
POST /transcribe
Content-Type: audio/wav
```

The WAV must be **mono, 16-bit PCM, 16 kHz**. Response:

```json
{ "text": "سلام یه ماشین پژو دویست و هفت می‌خوام", "durationMs": 4600, "latencyMs": 780 }
```

Errors: `400` invalid/empty WAV, `413` too long, `503` model unavailable.
Audio and transcript text are never logged.
