#Requires -RunAsAdministrator
[CmdletBinding()]
param([string]$Root = 'C:\genesis')
# GENESIS 2026-12-01 增量更新：Apple HIG 双主题 UI + 5 入口导航 + K2P/JC69 + 外群定根 + Table 2 ORF 质控 + PBDB 存疑说明
# 不涉及数据库迁移与新增依赖；兼容 Windows PowerShell 5.1（UTF-8 with BOM）。
$ErrorActionPreference = 'Stop'
function Log($Message) { Write-Host ''; Write-Host $Message -ForegroundColor Cyan }
function Fail($Message) { throw $Message }

$Release = Split-Path -Parent $PSScriptRoot
$venvPython = Join-Path $Root '.venv\Scripts\python.exe'
$envFile = Join-Path $Root '.env'
$taskName = 'GENESIS API'

Log 'GENESIS 2026-12-01 增量更新（无需数据库迁移、无需重装依赖）'
if (!(Test-Path -LiteralPath $venvPython)) { Fail ('找不到 ' + $venvPython + '，请确认 -Root 指向项目目录') }
if (!(Test-Path -LiteralPath $envFile)) { Fail ('找不到 ' + $envFile) }
if (!(Test-Path -LiteralPath (Join-Path $Release 'backend\app\main.py'))) { Fail '更新包不完整：缺少 backend\app\main.py' }
if (!(Test-Path -LiteralPath (Join-Path $Release 'frontend\dist\index.html'))) { Fail '更新包不完整：缺少 frontend\dist\index.html' }

$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if (!$task) { Fail ('找不到计划任务 ' + $taskName) }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $Root ('backups\update-20261201-' + $stamp)
$codeBackup = Join-Path $backup 'code'
$stopped = $false
$codeCopied = $false

try {
    Log '1/4 停止 API 服务并备份当前代码'
    Stop-ScheduledTask -TaskName $taskName
    $stopped = $true
    Start-Sleep -Seconds 2
    for ($w = 0; $w -lt 5; $w++) {
        $listening = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
        if (!$listening) { break }
        Start-Sleep -Seconds 1
    }
    $listening = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
    if ($listening) { Fail '8000 端口仍被占用，请先手工结束占用进程后重试' }

    foreach ($relative in @('backend\app', 'frontend\dist', 'data\catalog\dinosaurs.json')) {
        $source = Join-Path $Root $relative
        if (Test-Path -LiteralPath $source) {
            $target = Join-Path $codeBackup $relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
            Copy-Item -LiteralPath $source -Destination $target -Recurse -Force
        }
    }
    Log ('备份完成：' + $backup)

    Log '2/4 复制新版后端、前端 dist 与恐龙档案数据（不改动 .env / .venv / storage / 数据库）'
    $codeCopied = $true
    Copy-Item -Path (Join-Path $Release 'backend\app\*') -Destination (Join-Path $Root 'backend\app') -Recurse -Force
    $distTarget = Join-Path $Root 'frontend\dist'
    if (Test-Path -LiteralPath $distTarget) { Remove-Item -LiteralPath $distTarget -Recurse -Force }
    Copy-Item -LiteralPath (Join-Path $Release 'frontend\dist') -Destination $distTarget -Recurse -Force
    if (Test-Path -LiteralPath (Join-Path $Release 'data\catalog\dinosaurs.json')) {
        Copy-Item -LiteralPath (Join-Path $Release 'data\catalog\dinosaurs.json') -Destination (Join-Path $Root 'data\catalog\dinosaurs.json') -Force
    }

    Log '3/4 同步幂等物种档案（补全 3 条 PBDB 存疑说明）'
    $env:PYTHONPATH = Join-Path $Root 'backend'
    & $venvPython -m app.seed
    if ($LASTEXITCODE -ne 0) { Write-Warning 'app.seed 返回非 0，继续启动服务（不影响核心功能）' }

    Log '4/4 启动 API 并执行健康检查'
    Start-ScheduledTask -TaskName $taskName
    $ok = $false
    $health = $null
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 3
            if ($health.status -eq 'ok' -and $health.database -eq 'postgresql') { $ok = $true; break }
        } catch { }
        Start-Sleep -Seconds 2
    }
    if (!$ok) { Fail '更新后健康检查未通过' }

    Log '更新成功！'
    Write-Host ('版本：' + $health.version + '  迁移：' + $health.migration) -ForegroundColor Green
    Write-Host ('备份位置：' + $backup)
    Write-Host '请在浏览器打开 http://47.114.60.34:8000 按 Ctrl+F5 强制刷新体验新版！' -ForegroundColor Green
} catch {
    Write-Host ''
    Write-Host ('更新失败：' + $_.Exception.Message) -ForegroundColor Red
    if ($codeCopied -and (Test-Path -LiteralPath $codeBackup)) {
        Write-Host '正在自动回滚代码...' -ForegroundColor Yellow
        if (Test-Path -LiteralPath (Join-Path $codeBackup 'backend\app')) {
            Copy-Item -Path (Join-Path $codeBackup 'backend\app\*') -Destination (Join-Path $Root 'backend\app') -Recurse -Force
        }
        if (Test-Path -LiteralPath (Join-Path $codeBackup 'frontend\dist')) {
            $distTarget = Join-Path $Root 'frontend\dist'
            if (Test-Path -LiteralPath $distTarget) { Remove-Item -LiteralPath $distTarget -Recurse -Force }
            Copy-Item -LiteralPath (Join-Path $codeBackup 'frontend\dist') -Destination $distTarget -Recurse -Force
        }
        if (Test-Path -LiteralPath (Join-Path $codeBackup 'data\catalog\dinosaurs.json')) {
            Copy-Item -LiteralPath (Join-Path $codeBackup 'data\catalog\dinosaurs.json') -Destination (Join-Path $Root 'data\catalog\dinosaurs.json') -Force
        }
    }
    if ($stopped) {
        Start-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    }
    exit 1
}