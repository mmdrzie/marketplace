# Starts the free Vosk STT sidecar on http://127.0.0.1:2700
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $root '.venv\Scripts\python.exe'

if (!(Test-Path $python)) {
    throw 'Create .venv and install requirements.txt first (see README.md).'
}

Push-Location $root
try {
    & $python -m uvicorn app:app --host 127.0.0.1 --port 2700
} finally {
    Pop-Location
}
