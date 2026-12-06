# Downloads the Apache-2.0 Vosk small Persian model (about 53 MB).
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$models = Join-Path $root 'models'
$target = Join-Path $models 'vosk-model-small-fa-0.42'
$zip = Join-Path $env:TEMP 'vosk-model-small-fa-0.42.zip'

if (Test-Path $target) {
    Write-Host "Model already exists: $target"
    exit 0
}

New-Item -ItemType Directory -Force -Path $models | Out-Null
Write-Host 'Downloading vosk-model-small-fa-0.42 (53 MB)...'
Invoke-WebRequest -UseBasicParsing `
    -Uri 'https://alphacephei.com/vosk/models/vosk-model-small-fa-0.42.zip' `
    -OutFile $zip

Write-Host 'Extracting...'
Expand-Archive -Path $zip -DestinationPath $models -Force
Remove-Item $zip -Force

if (!(Test-Path $target)) {
    throw "Model folder was not created: $target"
}

Write-Host "Ready: $target"
