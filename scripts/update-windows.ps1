#Requires -RunAsAdministrator
# GENESIS Windows Server 更新脚本：备份 → 停服务 → 装依赖 → 迁移/导入 → 重启 → 健康检查。
# 用法：把新版文件覆盖到项目目录（保留 .env、.venv、data）后执行：
#   powershell -ExecutionPolicy Bypass -File scripts\update-windows.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
function Log($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Die($m) { Write-Host "`nERROR: $m" -ForegroundColor Red; exit 1 }

$psql = $null
foreach ($base in @('C:\Program Files\PostgreSQL', 'C:\Program Files (x86)\PostgreSQL')) {
    if (Test-Path $base) {
        $pgDump = Get-ChildItem $base -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName 'bin\pg_dump.exe' } |
            Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($pgDump) { break }
    }
}
if (-not $pgDump) { Die "未找到 pg_dump.exe，无法备份数据库" }

if (-not (Test-Path .env)) { Die "缺少 .env，请先运行 deploy-windows.ps1" }
$envText = Get-Content .env -Raw
if ($envText -match 'POSTGRES_PASSWORD=(.+)') { $dbPw = $Matches[1].Trim() } else { Die ".env 中缺少 POSTGRES_PASSWORD" }

Log "备份数据库"
New-Item -ItemType Directory -Force backups | Out-Null
$stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
$dump = Join-Path $Root "backups\db-$stamp.dump"
$env:PGPASSWORD = $dbPw
try {
    & $pgDump -U genesis -h 127.0.0.1 -p 5432 -Fc -f $dump genesis
    if ($LASTEXITCODE -ne 0) { Die "数据库备份失败，已中止更新" }
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
Log "备份文件：$dump"

Log "停止服务"
Stop-ScheduledTask -TaskName 'GENESIS API' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

$venvPython = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPython)) { Die "缺少 .venv，请先运行 deploy-windows.ps1" }

Log "更新后端依赖"
& $venvPython -m pip install -r backend\requirements.lock.txt -i https://pypi.tuna.tsinghua.edu.cn/simple --quiet

Log "执行迁移与档案导入"
$env:PYTHONPATH = Join-Path $Root 'backend'
& $venvPython -m alembic -c backend\alembic.ini upgrade head
$code = $LASTEXITCODE
if ($code -eq 0) { & $venvPython -m app.seed }
Remove-Item Env:PYTHONPATH -ErrorAction SilentlyContinue
if ($code -ne 0) {
    Log "迁移失败，尝试恢复服务（数据库未回滚）"
    Start-ScheduledTask -TaskName 'GENESIS API' -ErrorAction SilentlyContinue
    Die "更新中止。如需回滚数据库：用备份 $dump 恢复后再重试"
}

Log "启动服务"
Start-ScheduledTask -TaskName 'GENESIS API'

Log "等待健康检查"
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
    try {
        $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $ok = $true; break }
    } catch { Start-Sleep -Seconds 3 }
}
if (-not $ok) { Die "更新后健康检查失败。回滚：恢复备份 $dump，或换回上一版代码后重跑本脚本" }

Write-Host (Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing).Content
Log "更新完成"
Write-Host "回滚备份：$dump（用 pg_restore -U genesis -d genesis --clean 恢复）" -ForegroundColor Green
