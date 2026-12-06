"""Free, offline Persian speech-to-text for the marketplace assistant.

Runs the Apache-2.0 Vosk small Persian model on the server. The browser only
records PCM; no audio or transcript is sent to a third party.

Start:
    uvicorn app:app --host 127.0.0.1 --port 2700
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import time
import wave
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from vosk import KaldiRecognizer, Model, SetLogLevel

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.environ.get(
    "STT_MODEL_DIR",
    os.path.join(BASE_DIR, "models", "vosk-model-small-fa-0.42"),
)
MAX_SECONDS = float(os.environ.get("STT_MAX_SECONDS", "60"))
SHARED_SECRET = os.environ.get("STT_SHARED_SECRET", "").strip()
SAMPLE_RATE = 16_000
CHUNK_FRAMES = 4_000

SetLogLevel(-1)

model: Model | None = None


class SttError(Exception):
    def __init__(self, status_code: int, code: str):
        super().__init__(code)
        self.status_code = status_code
        self.code = code


@asynccontextmanager
async def lifespan(_: FastAPI):
    global model
    if not os.path.isdir(MODEL_DIR):
        print(f"[stt] model directory not found: {MODEL_DIR}", flush=True)
    else:
        started = time.perf_counter()
        model = Model(MODEL_DIR)
        print(
            f"[stt] loaded {os.path.basename(MODEL_DIR)} in "
            f"{time.perf_counter() - started:.2f}s",
            flush=True,
        )
    yield
    model = None


app = FastAPI(title="Marketplace Vosk STT", version="1.0.0", lifespan=lifespan)


def _transcribe_wav(data: bytes) -> dict[str, Any]:
    active = model
    if active is None:
        raise SttError(503, "model_unavailable")
    if not data:
        raise SttError(400, "empty_audio")

    started = time.perf_counter()
    try:
        with wave.open(io.BytesIO(data), "rb") as source:
            channels = source.getnchannels()
            width = source.getsampwidth()
            rate = source.getframerate()
            frames = source.getnframes()
            if channels != 1 or width != 2 or rate != SAMPLE_RATE:
                raise SttError(400, "expected_16khz_mono_pcm16")
            duration = frames / float(rate) if rate else 0.0
            if duration <= 0:
                raise SttError(400, "empty_audio")
            if duration > MAX_SECONDS:
                raise SttError(413, "audio_too_long")

            recognizer = KaldiRecognizer(active, rate)
            parts: list[str] = []
            while True:
                chunk = source.readframes(CHUNK_FRAMES)
                if not chunk:
                    break
                if recognizer.AcceptWaveform(chunk):
                    result = json.loads(recognizer.Result())
                    text = str(result.get("text", "")).strip()
                    if text:
                        parts.append(text)
            final = json.loads(recognizer.FinalResult())
            text = str(final.get("text", "")).strip()
            if text:
                parts.append(text)
    except wave.Error as error:
        raise SttError(400, "invalid_wav") from error
    except EOFError as error:
        raise SttError(400, "invalid_wav") from error

    latency_ms = round((time.perf_counter() - started) * 1000)
    return {
        "text": " ".join(parts).strip(),
        "durationMs": round(duration * 1000),
        "latencyMs": latency_ms,
    }


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": model is not None,
        "model": os.path.basename(MODEL_DIR),
        "sampleRate": SAMPLE_RATE,
    }


@app.post("/transcribe")
async def transcribe(request: Request) -> JSONResponse:
    if SHARED_SECRET and request.headers.get("x-stt-secret") != SHARED_SECRET:
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    data = await request.body()
    try:
        result = await asyncio.to_thread(_transcribe_wav, data)
    except SttError as error:
        return JSONResponse({"error": error.code}, status_code=error.status_code)
    except Exception:
        return JSONResponse({"error": "stt_failed"}, status_code=500)

    response = JSONResponse(result)
    print(
        f"[stt] bytes={len(data)} durationMs={result['durationMs']} "
        f"latencyMs={result['latencyMs']}",
        flush=True,
    )
    return response
