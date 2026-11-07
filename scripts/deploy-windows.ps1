#Requires -RunAsAdministrator
# GENESIS Windows Server 部署脚本（单端口：FastAPI 同时提供 /api 与打包好的前端）。
# 用法：管理员 PowerShell 里执行
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-windows.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Log($m) { Write-Host ""; Write-Host "== $m" -ForegroundColor Cyan }
function Die($m) { Write-Host ""; Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

Log "GENESIS Windows 部署"
$os = Get-CimInstance Win32_OperatingSystem
$ram = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
$free = [math]::Round((Get-PSDrive C).Free / 1GB, 1)
Write-Host "系统: $($os.Caption) $($os.Version)"
Write-Host "内存: $ram GB | C 盘剩余: $free GB"

# ---------- 1. Python ----------
$python = $null
foreach ($candidate in @('python', 'python3')) {
    $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
    if ($cmd) { $python = $cmd.Source; break }
}
if (-not $python) {
    foreach ($guess in (Get-ChildItem 'C:\Python3*' -Directory -ErrorAction SilentlyContinue)) {
        if (Test-Path (Join-Path $guess.FullName 'python.exe')) { $python = Join-Path $guess.FullName 'python.exe'; break }
    }
}
if (-not $python) {
    Write-Host ""
    Write-Host "未检测到 Python。先安装 Python 3.13（安装时勾选 Add python.exe to PATH）：" -ForegroundColor Yellow
    Write-Host "  https://www.python.org/downloads/windows/"
    Write-Host "  国内镜像 https://mirrors.huaweicloud.com/python/"
    Write-Host "装好后重新打开 PowerShell，再运行本脚本。"
    exit 1
}
$pyVersion = & $python --version 2>&1
Log "Python: $pyVersion"
Write-Host "路径: $python"
$verText = ($pyVersion -replace 'Python ', '').Trim()
$ver = $null
try { $ver = [version]$verText } catch { $ver = $null }
if (-not $ver -or $ver.Major -ne 3 -or $ver.Minor -ne 13) {
    Write-Host "提示：项目在 Python 3.13 上验证；当前为 $verText，可能仍可用，但建议安装 3.13。" -ForegroundColor Yellow
}

# ---------- 2. PostgreSQL ----------
$pgService = Get-Service | Where-Object { $_.Name -like '*postgres*' } | Select-Object -First 1
$psql = $null
foreach ($base in @('C:\Program Files\PostgreSQL', 'C:\Program Files (x86)\PostgreSQL')) {
    if (Test-Path $base) {
        $candidate = Get-ChildItem $base -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName 'bin\psql.exe' } |
            Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($candidate) { $psql = $candidate; break }
    }
}
if (-not $pgService -or -not $psql) {
    Write-Host ""
    Write-Host "未检测到 PostgreSQL 服务或 psql。先安装 PostgreSQL 17：" -ForegroundColor Yellow
    Write-Host "  https://www.enterprisedb.com/downloads/postgres-postgresql-downloads"
    Write-Host "安装时端口用 5432，密码自己设置并记住（脚本稍后会问你）。"
    Write-Host "装好后重新运行本脚本。"
    exit 1
}
Log "PostgreSQL: $($pgService.Name) = $($pgService.Status)"
Write-Host "psql: $psql"
if ($pgService.Status -ne 'Running') {
    Log "启动 PostgreSQL 服务"
    Start-Service $pgService.Name
}

# ---------- 3. 数据库角色与应用库 ----------
$adminSecure = Read-Host "请输入 PostgreSQL 的 postgres 超级用户密码（只用于本次建库，不会写入文件）" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminSecure)
$adminPw = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
$env:PGPASSWORD = $adminPw
$appPw = $null
try {
    $roleExists = & $psql -U postgres -h 127.0.0.1 -p 5432 -tAc "SELECT 1 FROM pg_roles WHERE rolname='genesis'"
    if (-not $roleExists) {
        $chars = (48..57) + (97..102)
        $appPw = -join ($chars | Get-Random -Count 32 | ForEach-Object { [char]$_ })
        & $psql -U postgres -h 127.0.0.1 -p 5432 -c "CREATE ROLE genesis LOGIN PASSWORD '$appPw'" | Out-Null
        Log "已创建数据库用户 genesis"
    }
    $dbExists = & $psql -U postgres -h 127.0.0.1 -p 5432 -tAc "SELECT 1 FROM pg_database WHERE datname='genesis'"
    if (-not $dbExists) {
        & $psql -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE genesis OWNER genesis" | Out-Null
        Log "已创建数据库 genesis"
    }
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

# ---------- 4. .env ----------
if (-not (Test-Path .env)) {
    if (-not $appPw) {
        $appPw = Read-Host "genesis 用户已存在，请输入它的密码"
    }
    $chars = (48..57) + (97..102)
    $sitePw = -join ($chars | Get-Random -Count 20 | ForEach-Object { [char]$_ })
    $lines = @(
        'POSTGRES_USER=genesis',
        'POSTGRES_DB=genesis',
        "POSTGRES_PASSWORD=$appPw",
        'POSTGRES_HOST=127.0.0.1',
        'POSTGRES_PORT=5432',
        "GENESIS_FRONTEND_DIST=$Root\frontend\dist",
        "MAFFT_HOME=$Root\toolchain\mafft-win",
        "GENESIS_PASSWORD=$sitePw",
        'GENESIS_COOKIE_SECURE=0'
    )
    Set-Content -Path .env -Value $lines -Encoding ASCII
    Log ".env 已生成"
    Write-Host ""
    Write-Host "站点访问密码（登录用，请立即保存，之后只存在服务器 .env 中）：" -ForegroundColor Yellow
    Write-Host "  $sitePw" -ForegroundColor Yellow
} else {
    Log ".env 已存在，保持不变"
    if (-not (Select-String -Path .env -Pattern '^GENESIS_PASSWORD=.' -Quiet)) {
        $chars = (48..57) + (97..102)
        $sitePw = -join ($chars | Get-Random -Count 20 | ForEach-Object { [char]$_ })
        Add-Content -Path .env -Value "GENESIS_PASSWORD=$sitePw" -Encoding ASCII
        Add-Content -Path .env -Value 'GENESIS_COOKIE_SECURE=0' -Encoding ASCII
        Write-Host ""
        Write-Host "已为现网 .env 追加站点访问密码（登录用，请立即保存）：" -ForegroundColor Yellow
        Write-Host "  $sitePw" -ForegroundColor Yellow
    }
}

# ---------- 5. Python 依赖 ----------
$venvPython = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPython)) {
    Log "创建虚拟环境 .venv"
    & $python -m venv .venv
}
$pipIndex = 'https://pypi.tuna.tsinghua.edu.cn/simple'
Log "安装后端依赖（清华源，2 核机器约 3-6 分钟）"
& $venvPython -m pip install --upgrade pip -i $pipIndex --quiet
& $venvPython -m pip install -r backend\requirements.lock.txt -i $pipIndex --quiet
if ($LASTEXITCODE -ne 0) {
    Die "依赖安装失败。可重试，或把上面的报错发回给我。"
}

# ---------- 6. 迁移与档案导入 ----------
Log "执行数据库迁移与档案导入"
$env:PYTHONPATH = Join-Path $Root 'backend'
& $venvPython -m alembic -c backend\alembic.ini upgrade head
$migrateCode = $LASTEXITCODE
if ($migrateCode -eq 0) {
    & $venvPython -m app.seed
    $migrateCode = $LASTEXITCODE
}
Remove-Item Env:PYTHONPATH -ErrorAction SilentlyContinue
if ($migrateCode -ne 0) {
    Die "迁移或导入失败，请把上面的报错发回给我。"
}

# ---------- 7. 启动脚本与服务 ----------
$runCmd = Join-Path $Root 'run-api.cmd'
$runLines = @(
    '@echo off',
    'cd /d "%~dp0"',
    'set "GENESIS_FRONTEND_DIST=%~dp0frontend\dist"',
    'set "MAFFT_HOME=%~dp0toolchain\mafft-win"',
    '".venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000'
)
Set-Content -Path $runCmd -Value $runLines -Encoding ASCII

Log "注册开机自启任务 GENESIS API"
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$runCmd`"" -WorkingDirectory $Root
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName 'GENESIS API' -Action $action -Trigger $trigger -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName 'GENESIS API'

Log "放行防火墙 8000 端口"
$fw = Get-NetFirewallRule -DisplayName 'GENESIS 8000' -ErrorAction SilentlyContinue
if (-not $fw) {
    New-NetFirewallRule -DisplayName 'GENESIS 8000' -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow | Out-Null
}

# ---------- 8. 健康检查 ----------
Log "等待服务启动"
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
    try {
        $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $ok = $true; break }
    } catch {
        Start-Sleep -Seconds 3
    }
}
if (-not $ok) {
    Die "服务未通过健康检查。手动运行 C:\genesis\run-api.cmd 看报错，或在任务计划程序里查看 GENESIS API。"
}

$health = (Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing).Content
Write-Host $health
Log "部署完成"
Write-Host "访问地址：http://<服务器公网IP>:8000" -ForegroundColor Green
Write-Host "阿里云安全组需要放行 TCP 8000；IIS 继续占用 80，不冲突。" -ForegroundColor Green
Write-Host ""
Write-Host "常用命令："
Write-Host "  重启服务： Restart-ScheduledTask -TaskName 'GENESIS API'"
Write-Host "  查看日志： 手动运行 run-api.cmd"
Write-Host "  更新网站： powershell -ExecutionPolicy Bypass -File scripts\update-windows.ps1"
