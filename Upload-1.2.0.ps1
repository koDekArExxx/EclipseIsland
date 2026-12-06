$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program завершился с ошибкой $LASTEXITCODE. Выпуск остановлен." }
}
$env:RELEASE_VERSION = '1.2.0'
$sourceDirectory = $PSScriptRoot
$repository = 'https://github.com/koDekArExxx/EclipseIsland.git'
$checkoutDirectory = Join-Path (Split-Path $sourceDirectory -Parent) ('EclipseIsland-GitHub-1.2.0-' + [Guid]::NewGuid().ToString('N').Substring(0,8))
Push-Location $sourceDirectory
try {
    Invoke-Checked 'node' @('scripts/check-release-source.cjs')
    Invoke-Checked 'git' @('clone','--branch','main',$repository,$checkoutDirectory)
    & robocopy $sourceDirectory $checkoutDirectory /E /XD '.git' 'node_modules' 'release' 'release-online' 'test-results' 'bin' 'obj' '__pycache__' '.tmp' '.nuget' '.dotnet-home' (Join-Path $sourceDirectory 'electron\native') (Join-Path $sourceDirectory 'electron\voice-assets') /XF '.env' '*.log' '*.part' /R:1 /W:1 /NFL /NDL /NJH /NJS /NP
    if ($LASTEXITCODE -ge 8) { throw 'Не удалось скопировать исходники. Выпуск остановлен.' }
    Set-Location $checkoutDirectory
    Invoke-Checked 'node' @('scripts/check-release-source.cjs')
    Invoke-Checked 'npm.cmd' @('ci','--ignore-scripts','--no-audit','--no-fund')
    Invoke-Checked 'npm.cmd' @('test')
    $authorName = (& git config user.name | Out-String).Trim()
    if (-not $authorName) {
        $authorName = (& git log -1 --format=%an | Out-String).Trim()
        Invoke-Checked 'git' @('config','user.name',$authorName)
    }
    $authorEmail = (& git config user.email | Out-String).Trim()
    if (-not $authorEmail) {
        $authorEmail = (& git log -1 --format=%ae | Out-String).Trim()
        Invoke-Checked 'git' @('config','user.email',$authorEmail)
    }
    Invoke-Checked 'git' @('add','.')
    Invoke-Checked 'git' @('diff','--cached','--stat')
    & git diff --cached --quiet
    $diffStatus = $LASTEXITCODE
    if ($diffStatus -eq 1) {
        Invoke-Checked 'git' @('commit','-m','Release 1.2.0: apply winter theme to online launcher and position editor')
    } elseif ($diffStatus -ne 0) {
        throw 'Не удалось проверить подготовленные изменения.'
    }
    Invoke-Checked 'git' @('pull','--rebase','origin','main')
    Invoke-Checked 'node' @('scripts/check-release-source.cjs')
    Invoke-Checked 'git' @('push','origin','main')
    $localCommit = (& git rev-parse HEAD | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось проверить локальный коммит.' }
    $remoteLine = (& git ls-remote origin refs/heads/main | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $remoteLine) { throw 'Не удалось проверить коммит на GitHub.' }
    $remoteCommit = ($remoteLine -split '\s+')[0]
    if ($remoteCommit -ne $localCommit) { throw 'GitHub main отличается от отправленного коммита. Пока не запускайте выпуск.' }
    Write-Host ''
    Write-Host "ГОТОВО. Исходники 1.2.0 загружены в GitHub. Коммит $localCommit" -ForegroundColor Green
    Write-Host "Git-репозиторий: $checkoutDirectory"
    Write-Host 'Теперь в Telegram: /admin -> Выпустить обновление -> 1.2.0 -> описание -> подтверждение.'
} finally {
    Pop-Location
}
