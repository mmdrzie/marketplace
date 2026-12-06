#!/usr/bin/env bash
# Starts the free Vosk STT sidecar on http://127.0.0.1:2700
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
python="$root/.venv/bin/python"

if [ ! -x "$python" ]; then
  echo "Create .venv and install requirements.txt first (see README.md)." >&2
  exit 1
fi

cd "$root"
exec "$python" -m uvicorn app:app --host 127.0.0.1 --port 2700
