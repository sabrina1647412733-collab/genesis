#Requires -RunAsAdministrator
[CmdletBinding()]
param([string]$ReleaseDirectory = '', [switch]$SkipDatabase, [switch]$SkipDependencies)
# UTF-8 BOM / Windows PowerShell 5.1. No .env or research-file replacement.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $Root
function Log($Message) { Write-Host ""; Write-Host $Message -ForegroundColor Cyan }
$venvPython = Join-Path $Root '.venv\Scripts\python.exe'
$backupHelper = Join-Path $PSScriptRoot 'server-release-backup.py'
if (!(Test-Path -LiteralPath $venvPython) -or !(Test-Path -LiteralPath (Join-Path $Root '.env'))) { throw 'Missing .venv or .env. No files changed.' }
if (!(Test-Path -LiteralPath $backupHelper)) { throw 'Copy server-release-backup.py into scripts first.' }
$pgDump = $null
foreach ($base in @('C:\Program Files\PostgreSQL','C:\Program Files (x86)\PostgreSQL')) {
    if (Test-Path -LiteralPath $base) {
        $pgDump=Get-ChildItem -LiteralPath $base -Directory | Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'bin\pg_dump.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
        if ($pgDump) { break }
    }
}
if (!$pgDump) { throw 'pg_dump.exe not found. Update cancelled.' }
$releaseFiles=@()
if ($ReleaseDirectory) {
    $ReleaseDirectory=(Resolve-Path -LiteralPath $ReleaseDirectory).Path
    $manifest=Get-Content -LiteralPath (Join-Path $ReleaseDirectory 'release-manifest.json') -Raw | ConvertFrom-Json
    if ($manifest.schema -ne 1 -or $manifest.database_migration_required -ne $false) { throw 'Unsupported release manifest.' }
    $sourcePrefix=[IO.Path]::GetFullPath($ReleaseDirectory).TrimEnd('\')+'\'
    $targetPrefix=[IO.Path]::GetFullPath($Root).TrimEnd('\')+'\'
    if ($sourcePrefix -eq $targetPrefix) { throw 'Extract release into a separate staging directory.' }
    $seen=@{}
    foreach ($entry in $manifest.files) {
        $relative=$entry.path.Replace('/','\')
        if ($relative -notmatch '^(frontend\\dist\\|backend\\app\\)' -or $relative.Contains('..') -or $relative.Contains(':')) { throw 'Forbidden release path.' }
        $source=[IO.Path]::GetFullPath((Join-Path $ReleaseDirectory $relative))
        $target=[IO.Path]::GetFullPath((Join-Path $Root $relative))
        if (!$source.StartsWith($sourcePrefix,[StringComparison]::OrdinalIgnoreCase) -or !$target.StartsWith($targetPrefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Path escaped release root.' }
        if ($seen.ContainsKey($relative)) { throw 'Duplicate release path.' }
        $seen[$relative]=$true
        if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw "Missing release file: $relative" }
        if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $entry.sha256) { throw "Hash mismatch: $relative" }
        if ($entry.base_normalized_sha256) {
            if (!(Test-Path -LiteralPath $target -PathType Leaf)) { throw "Expected existing backend file: $relative" }
            $installedHash=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
            if ($installedHash -ne $entry.sha256) {
                $normalised=[IO.File]::ReadAllText($target).Replace("`r`n","`n")
                $digest=[Security.Cryptography.SHA256]::Create()
                try { $baseHash=[BitConverter]::ToString($digest.ComputeHash([Text.Encoding]::UTF8.GetBytes($normalised))).Replace('-','').ToLowerInvariant() } finally { $digest.Dispose() }
                if ($baseHash -ne $entry.base_normalized_sha256) { throw "Server code differs from the release baseline: $relative. Review before replacing it." }
            }
        }
        $releaseFiles += [pscustomobject]@{ Relative=$relative; Source=$source; Target=$target }
    }
    if ($releaseFiles.Count -eq 0 -or $releaseFiles.Count -gt 300) { throw 'Invalid file count.' }
    $SkipDatabase=$true; $SkipDependencies=$true
    Log 'Release verified. Migrations, seed imports and dependency installation will be skipped.'
}
$task=Get-ScheduledTask -TaskName 'GENESIS API'
if ($task.State -eq 'Running') {
    $running=Invoke-RestMethod 'http://127.0.0.1:8000/api/jobs?status=running&limit=1' -TimeoutSec 10
    if ($running.Count -gt 0) { throw 'An experiment is running. Wait before updating.' }
}
$backup=Join-Path $Root ('backups\'+(Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
$oldPythonPath=$env:PYTHONPATH
$restoreEntries=@(); $codeCopied=$false; $stopped=$false
try {
    Log 'Stopping GENESIS API and creating database + research-file backup'
    Stop-ScheduledTask -TaskName 'GENESIS API' -ErrorAction Stop
    $stopped=$true
    Start-Sleep -Seconds 2
    $stillListening=Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
    if ($stillListening) { throw 'Port 8000 is still occupied after task stop. No code replaced; inspect the process before retrying.' }
    & $venvPython $backupHelper --root $Root --destination $backup --pg-dump $pgDump
    if ($LASTEXITCODE -ne 0) { throw 'Backup failed. Application files have not been replaced.' }
    if ($releaseFiles.Count -gt 0) {
        foreach ($entry in $releaseFiles) {
            $old=Join-Path (Join-Path $backup 'code') $entry.Relative
            $existed=Test-Path -LiteralPath $entry.Target -PathType Leaf
            if ($existed) {
                New-Item -ItemType Directory -Force -Path (Split-Path -Parent $old) | Out-Null
                Copy-Item -LiteralPath $entry.Target -Destination $old
            }
            $restoreEntries += [pscustomobject]@{ Relative=$entry.Relative; Existed=$existed; Backup=$old; Target=$entry.Target }
        }
        $restoreEntries | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $backup 'code-manifest.json') -Encoding UTF8
        $codeCopied=$true
        foreach ($entry in $releaseFiles) {
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $entry.Target) | Out-Null
            Copy-Item -LiteralPath $entry.Source -Destination $entry.Target -Force
        }
    }
    if (!$SkipDependencies) {
        & $venvPython -m pip install -r backend\requirements.lock.txt -i https://pypi.tuna.tsinghua.edu.cn/simple --quiet
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    }
    if (!$SkipDatabase) {
        $env:PYTHONPATH=Join-Path $Root 'backend'
        & $venvPython -m alembic -c backend\alembic.ini upgrade head
        if ($LASTEXITCODE -ne 0) { throw 'Migration failed. No automatic database rollback.' }
        & $venvPython -m app.seed
        if ($LASTEXITCODE -ne 0) { throw 'Seed import failed. No automatic database rollback.' }
    }
    Start-ScheduledTask -TaskName 'GENESIS API'
    $ok=$false
    for ($i=0; $i -lt 40; $i++) {
        try {
            $health=Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 3
            if ($health.status -eq 'ok' -and $health.database -eq 'postgresql') { $ok=$true; break }
        } catch { }
        Start-Sleep -Seconds 3
    }
    if (!$ok) { throw 'Updated service failed its health check.' }
    $health | ConvertTo-Json
    Log 'Update complete'
    Write-Host "Backup: $backup"
    Write-Host 'Reload the website. .env and research files were preserved.'
} catch {
    $failure=$_.Exception.Message
    if ($codeCopied) {
        Log 'Restoring previous code (database and scientific files are not rolled back)'
        Stop-ScheduledTask -TaskName 'GENESIS API' -ErrorAction SilentlyContinue
        foreach ($entry in $restoreEntries) {
            if ($entry.Existed) { Copy-Item -LiteralPath $entry.Backup -Destination $entry.Target -Force }
        }
    }
    if ($stopped) { Start-ScheduledTask -TaskName 'GENESIS API' -ErrorAction SilentlyContinue }
    throw "Update failed: $failure. Backup: $backup"
} finally { $env:PYTHONPATH=$oldPythonPath }