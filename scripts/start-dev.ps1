$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot/..
$env:TEMP = Join-Path (Get-Location) '.runtime/tmp'
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$env:MAFFT_HOME = 'E:/AI-Platform/toolchain/genesis-mafft/mafft-win'
$python = Join-Path (Get-Location) '.venv/Scripts/python.exe'
if (!(Test-Path $python)) { throw '请先按 README 安装项目依赖。' }
& $python scripts/local-postgres.py
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL 启动失败' }
& $python -m alembic -c backend/alembic.ini upgrade head
if ($LASTEXITCODE -ne 0) { throw '数据库迁移失败' }
$previousPythonPath = $env:PYTHONPATH
$env:PYTHONPATH = Join-Path (Get-Location) 'backend'
try { & $python -m app.seed } finally { $env:PYTHONPATH = $previousPythonPath }
if ($LASTEXITCODE -ne 0) { throw '科研样本导入失败' }
$api = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port','18000') -WindowStyle Hidden -PassThru
try { & G:/npm.cmd --prefix frontend run dev } finally { if (!$api.HasExited) { Stop-Process -Id $api.Id } }
