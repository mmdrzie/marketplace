#!/usr/bin/env bash
# Downloads the Apache-2.0 Vosk small Persian model (about 53 MB).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
models="$root/models"
target="$models/vosk-model-small-fa-0.42"
zip="${TMPDIR:-/tmp}/vosk-model-small-fa-0.42.zip"

if [ -d "$target" ]; then
  echo "Model already exists: $target"
  exit 0
fi

mkdir -p "$models"
echo "Downloading vosk-model-small-fa-0.42 (53 MB)..."
curl -L --fail --retry 3 \
  -o "$zip" \
  'https://alphacephei.com/vosk/models/vosk-model-small-fa-0.42.zip'

echo "Extracting..."
unzip -q -o "$zip" -d "$models"
rm -f "$zip"

test -d "$target" || { echo "Model folder was not created: $target" >&2; exit 1; }
echo "Ready: $target"
