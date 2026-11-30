$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Push-Location $project
$stage = Join-Path ([IO.Path]::GetTempPath()) ('EclipseIsland-VoiceCheck-' + [Guid]::NewGuid().ToString('N'))
try {
    & node scripts/fetch-voice.cjs
    if ($LASTEXITCODE -ne 0) { throw 'Voice components are unavailable' }
    & dotnet run --project tests/voice-native/VoiceTests.csproj -c Release -- electron/voice-assets
    if ($LASTEXITCODE -ne 0) { throw 'Voice native checks failed' }
    New-Item -ItemType Directory -Path $stage | Out-Null
    Expand-Archive -LiteralPath electron/voice-assets/engine.zip -DestinationPath $stage
    Expand-Archive -LiteralPath electron/voice-assets/model.zip -DestinationPath $stage
    & dotnet run --project tests/voice-decoder/DecoderTests.csproj -c Release -- (Join-Path $stage 'vosk-win64-0.3.45/libvosk.dll') (Join-Path $stage 'vosk-model-small-ru-0.22') tests/fixtures/wake/cases.json
    if ($LASTEXITCODE -ne 0) { throw 'Real Russian command recognition failed' }
    & dotnet run --project tests/voice-stream/StreamTests.csproj -c Release -- (Join-Path $stage 'vosk-win64-0.3.45/libvosk.dll') (Join-Path $stage 'vosk-model-small-ru-0.22') tests/fixtures/wake
    if ($LASTEXITCODE -ne 0) { throw 'Persistent voice recognition failed' }

} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    Pop-Location
}
