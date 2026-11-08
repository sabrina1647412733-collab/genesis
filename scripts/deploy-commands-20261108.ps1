# ---------- 0. 准备 ----------
$Root = 'C:\genesis'
$Zip  = 'C:\genesis-update-20261108.zip'
$Stage = 'C:\genesis-update'
$venv = Join-Path $Root '.venv\Scripts\python.exe'
$envFile = Join-Path $Root '.env'
if (!(Test-Path -LiteralPath $venv)) { throw "找不到 $venv" }
if (!(Test-Path -LiteralPath $envFile)) { throw "找不到 $envFile" }
if (!(Test-Path -LiteralPath $Zip)) { throw "找不到更新包 $Zip，请先上传到 C:\" }

# ---------- 1. 解压 ----------
if (Test-Path -LiteralPath $Stage) { Remove-Item -LiteralPath $Stage -Recurse -Force }
Expand-Archive -LiteralPath $Zip -DestinationPath $Stage -Force
Get-ChildItem -LiteralPath $Stage

# ---------- 2. 备份 ----------
$cfg = @{}
Get-Content -LiteralPath $envFile | ForEach-Object {
    if ($_ -match '^\s*([^#=]+)=(.*)$') { $cfg[$matches[1].Trim()] = $matches[2].Trim() }
}
$pgUser = if ($cfg['POSTGRES_USER']) { $cfg['POSTGRES_USER'] } else { 'genesis' }
$pgDb   = if ($cfg['POSTGRES_DB'])   { $cfg['POSTGRES_DB'] }   else { 'genesis' }
$pgPort = if ($cfg['POSTGRES_PORT']) { $cfg['POSTGRES_PORT'] } else { '5432' }
$pgDump = $null
foreach ($base in @('C:\Program Files\PostgreSQL','C:\Program Files (x86)\PostgreSQL')) {
    if (Test-Path -LiteralPath $base) {
        $pgDump = Get-ChildItem -LiteralPath $base -Directory | Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName 'bin\pg_dump.exe' } |
            Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
        if ($pgDump) { break }
    }
}
if (!$pgDump) { throw '找不到 pg_dump.exe' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $Root ("backups\" + $stamp)
New-Item -ItemType Directory -Force -Path $backup | Out-Null
$env:PGPASSWORD = $cfg['POSTGRES_PASSWORD']
& $pgDump -h 127.0.0.1 -p $pgPort -U $pgUser -d $pgDb -Fc -f (Join-Path $backup 'database.dump')
if ($LASTEXITCODE -ne 0) { throw '数据库备份失败，未改动任何文件' }
$storage = if ($cfg['GENESIS_STORAGE']) { $cfg['GENESIS_STORAGE'] } else { Join-Path $Root 'storage' }
if (Test-Path -LiteralPath $storage) { Compress-Archive -Path $storage -DestinationPath (Join-Path $backup 'storage.zip') -Force }
foreach ($relative in @('backend\app','backend\migrations\versions','frontend\dist')) {
    $src = Join-Path $Root $relative
    if (Test-Path -LiteralPath $src) {
        $dst = Join-Path $backup (Join-Path 'code' $relative)
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
        Copy-Item -LiteralPath $src -Destination $dst -Recurse -Force
    }
}
Write-Host "备份完成：$backup" -ForegroundColor Green

# ---------- 3. 停止服务 ----------
Stop-ScheduledTask -TaskName 'GENESIS API'
Start-Sleep -Seconds 3
$listen = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($listen) { Write-Host '8000 端口仍被占用，请先结束该进程' -ForegroundColor Red; $listen }

# ---------- 4. 复制新文件 ----------
Copy-Item -Path (Join-Path $Stage 'backend\app\*') -Destination (Join-Path $Root 'backend\app') -Recurse -Force
Copy-Item -Path (Join-Path $Stage 'backend\migrations\versions\*') -Destination (Join-Path $Root 'backend\migrations\versions') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $Stage 'backend\requirements.txt') -Destination (Join-Path $Root 'backend\requirements.txt') -Force
$dist = Join-Path $Root 'frontend\dist'
if (Test-Path -LiteralPath $dist) { Remove-Item -LiteralPath $dist -Recurse -Force }
Copy-Item -LiteralPath (Join-Path $Stage 'frontend\dist') -Destination (Join-Path $Root 'frontend') -Recurse -Force

# ---------- 5. 安装依赖 ----------
& $venv -m pip install -r (Join-Path $Root 'backend\requirements.txt') -i https://mirrors.aliyun.com/pypi/simple --disable-pip-version-check
if ($LASTEXITCODE -ne 0) { throw '依赖安装失败：改用 https://pypi.tuna.tsinghua.edu.cn/simple 重试' }

# ---------- 6. 数据库迁移 ----------
$env:PYTHONPATH = Join-Path $Root 'backend'
& $venv -m alembic -c (Join-Path $Root 'backend\alembic.ini') upgrade head
if ($LASTEXITCODE -ne 0) { throw '迁移失败（数据库不会自动回滚，备份在 ' + $backup + '）' }
& $venv -m app.seed
if ($LASTEXITCODE -ne 0) { throw '种子导入失败' }

# ---------- 7. 配置登录 ----------
$lines = Get-Content -LiteralPath $envFile
if (!($lines -match '^GENESIS_PASSWORD=.')) {
    $chars = (48..57) + (97..102)
    $pw = -join ($chars | Get-Random -Count 20 | ForEach-Object { [char]$_ })
    Add-Content -LiteralPath $envFile -Value ("GENESIS_PASSWORD=" + $pw) -Encoding ASCII
    Write-Host ''
    Write-Host ("登录密码（请立即保存）：" + $pw) -ForegroundColor Yellow
} else {
    Write-Host '已有 GENESIS_PASSWORD，保持不变'
}
if (!($lines -match '^GENESIS_ALLOW_SIGNUP=')) { Add-Content -LiteralPath $envFile -Value 'GENESIS_ALLOW_SIGNUP=1' -Encoding ASCII }
if (!($lines -match '^GENESIS_COOKIE_SECURE=')) { Add-Content -LiteralPath $envFile -Value 'GENESIS_COOKIE_SECURE=0' -Encoding ASCII }

# ---------- 8. 启动与验证 ----------
Start-ScheduledTask -TaskName 'GENESIS API'
Start-Sleep -Seconds 10
Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 10

# ---------- 9. 失败回滚（只在需要时执行） ----------
# Stop-ScheduledTask -TaskName 'GENESIS API' -ErrorAction SilentlyContinue
# Remove-Item (Join-Path $Root 'backend\app') -Recurse -Force
# Copy-Item (Join-Path $backup 'code\backend\app') (Join-Path $Root 'backend\app') -Recurse -Force
# Remove-Item (Join-Path $Root 'frontend\dist') -Recurse -Force
# Copy-Item (Join-Path $backup 'code\frontend\dist') (Join-Path $Root 'frontend\dist') -Recurse -Force
# Start-ScheduledTask -TaskName 'GENESIS API'
