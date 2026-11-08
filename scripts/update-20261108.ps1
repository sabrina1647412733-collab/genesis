#Requires -RunAsAdministrator
[CmdletBinding()]
param([string]$Root = 'C:\genesis')
# GENESIS 2026-11-08 更新：账号体系 + 统计分析模块（含两个数据库迁移）
# 兼容 Windows PowerShell 5.1；本文件必须保存为 UTF-8 with BOM。
$ErrorActionPreference = 'Stop'
function Log($Message) { Write-Host ""; Write-Host $Message -ForegroundColor Cyan }
function Fail($Message) { throw $Message }

$Release = Split-Path -Parent $PSScriptRoot
$venvPython = Join-Path $Root '.venv\Scripts\python.exe'
$envFile = Join-Path $Root '.env'
$taskName = 'GENESIS API'

Log 'GENESIS update 2026-11-08 (accounts + statistics)'
if (!(Test-Path -LiteralPath $venvPython)) { Fail "找不到 $venvPython，请确认 -Root 指向项目目录" }
if (!(Test-Path -LiteralPath $envFile)) { Fail "找不到 $envFile" }
if (!(Test-Path -LiteralPath (Join-Path $Release 'backend\app\main.py'))) { Fail "发布包不完整：缺少 backend\app\main.py" }

$pgDump = $null
foreach ($base in @('C:\Program Files\PostgreSQL', 'C:\Program Files (x86)\PostgreSQL')) {
    if (Test-Path -LiteralPath $base) {
        $pgDump = Get-ChildItem -LiteralPath $base -Directory | Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'bin\pg_dump.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
        if ($pgDump) { break }
    }
}
if (!$pgDump) { Fail '找不到 pg_dump.exe，更新已取消（未改动任何文件）' }

$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if (!$task) { Fail "找不到计划任务 $taskName" }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $Root ('backups\' + $stamp)
$codeBackup = Join-Path $backup 'code'
$stopped = $false
$codeCopied = $false

try {
    Log '停止 API 并备份数据库、storage 与代码'
    Stop-ScheduledTask -TaskName $taskName
    $stopped = $true
    Start-Sleep -Seconds 2
    $listening = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
    if ($listening) { Fail '8000 端口仍被占用，请先手工结束进程后重试' }

    New-Item -ItemType Directory -Force -Path $backup | Out-Null
    & $venvPython (Join-Path $PSScriptRoot 'server-release-backup.py') --root $Root --destination $backup --pg-dump $pgDump
    if ($LASTEXITCODE -ne 0) { Fail '数据库备份失败，未替换任何代码' }

    foreach ($relative in @('backend\app', 'backend\migrations\versions', 'frontend\dist')) {
        $source = Join-Path $Root $relative
        if (Test-Path -LiteralPath $source) {
            $target = Join-Path $codeBackup $relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
            Copy-Item -LiteralPath $source -Destination $target -Recurse -Force
        }
    }
    Log ('备份完成：' + $backup)

    Log '复制新代码与前端构建'
    $codeCopied = $true
    Copy-Item -Path (Join-Path $Release 'backend\app\*') -Destination (Join-Path $Root 'backend\app') -Recurse -Force
    Copy-Item -Path (Join-Path $Release 'backend\migrations\versions\*') -Destination (Join-Path $Root 'backend\migrations\versions') -Recurse -Force
    Copy-Item -LiteralPath (Join-Path $Release 'backend\requirements.txt') -Destination (Join-Path $Root 'backend\requirements.txt') -Force
    $distTarget = Join-Path $Root 'frontend\dist'
    if (Test-Path -LiteralPath $distTarget) { Remove-Item -LiteralPath $distTarget -Recurse -Force }
    Copy-Item -LiteralPath (Join-Path $Release 'frontend\dist') -Destination $distTarget -Recurse -Force

    Log '安装新增依赖（pandas / scipy / statsmodels / lifelines 等）'
    & $venvPython -m pip install -r (Join-Path $Root 'backend\requirements.txt') -i https://mirrors.aliyun.com/pypi/simple --quiet --disable-pip-version-check
    if ($LASTEXITCODE -ne 0) { Fail '依赖安装失败。请检查服务器能否访问 mirrors.aliyun.com' }

    Log '执行数据库迁移与种子导入'
    $env:PYTHONPATH = Join-Path $Root 'backend'
    & $venvPython -m alembic -c (Join-Path $Root 'backend\alembic.ini') upgrade head
    if ($LASTEXITCODE -ne 0) { Fail '数据库迁移失败（数据库未自动回滚，备份在 ' + $backup + '）' }
    & $venvPython -m app.seed
    if ($LASTEXITCODE -ne 0) { Fail '种子导入失败（数据库未自动回滚）' }

    Log '检查 .env 的登录配置'
    $lines = Get-Content -LiteralPath $envFile
    $newPassword = ''
    if (!($lines -match '^GENESIS_PASSWORD=.')) {
        $chars = (48..57) + (97..102)
        $newPassword = -join ($chars | Get-Random -Count 20 | ForEach-Object { [char]$_ })
        Add-Content -LiteralPath $envFile -Value ('GENESIS_PASSWORD=' + $newPassword) -Encoding ASCII
    }
    if (!($lines -match '^GENESIS_ALLOW_SIGNUP=')) {
        Add-Content -LiteralPath $envFile -Value 'GENESIS_ALLOW_SIGNUP=1' -Encoding ASCII
    }
    if (!($lines -match '^GENESIS_COOKIE_SECURE=')) {
        Add-Content -LiteralPath $envFile -Value 'GENESIS_COOKIE_SECURE=0' -Encoding ASCII
    }

    Log '启动 API'
    Start-ScheduledTask -TaskName $taskName
    $ok = $false
    $health = $null
    for ($i = 0; $i -lt 40; $i++) {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 3
            if ($health.status -eq 'ok' -and $health.database -eq 'postgresql') { $ok = $true; break }
        } catch { }
        Start-Sleep -Seconds 3
    }
    if (!$ok) { Fail '更新后健康检查未通过' }

    Log '更新完成'
    Write-Host ('版本：' + $health.version + '　迁移：' + $health.migration)
    Write-Host ('备份：' + $backup)
    if ($newPassword -ne '') {
        Write-Host ''
        Write-Host '站点登录密码（首次启用，请立即保存）：' -ForegroundColor Yellow
        Write-Host ('  ' + $newPassword) -ForegroundColor Yellow
    } else {
        Write-Host '沿用原有 GENESIS_PASSWORD（未修改 .env 密码）'
    }
    Write-Host ''
    Write-Host '请在浏览器打开 http://服务器公网IP:8000 检查登录、序列分析与统计分析三个页面。'
} catch {
    $failure = $_.Exception.Message
    if ($codeCopied -and (Test-Path -LiteralPath $codeBackup)) {
        Log '回滚代码（数据库与 storage 不自动回滚）'
        foreach ($relative in @('backend\app', 'backend\migrations\versions', 'frontend\dist')) {
            $saved = Join-Path $codeBackup $relative
            $target = Join-Path $Root $relative
            if (Test-Path -LiteralPath $saved) {
                if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
                Copy-Item -LiteralPath $saved -Destination $target -Recurse -Force
            }
        }
    }
    if ($stopped) { Start-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue }
    throw ('更新失败：' + $failure + '　备份：' + $backup)
}
