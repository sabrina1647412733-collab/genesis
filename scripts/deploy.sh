#!/usr/bin/env bash
# GENESIS 服务器首次部署脚本（阿里云 ECS / Linux）。
# 用法： sudo bash scripts/deploy.sh
# 可选： MIRROR=https://<你的ID>.mirror.aliyuncs.com sudo -E bash scripts/deploy.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\n== %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 运行：sudo bash scripts/deploy.sh"

. /etc/os-release 2>/dev/null || true
MEM_MB=$(free -m | awk '/Mem:/{print $2}')
SWAP_MB=$(free -m | awk '/Swap:/{print $2}')
log "系统 ${PRETTY_NAME:-$ID} | 内存 ${MEM_MB} MB | swap ${SWAP_MB} MB | 磁盘剩余 $(df -h / | awk 'NR==2{print $4}')"
case "$(uname -m)" in x86_64|aarch64) ;; *) die "仅支持 x86_64 / aarch64" ;; esac

if [ "$MEM_MB" -lt 2048 ] && [ "$SWAP_MB" -lt 512 ]; then
  log "内存小于 2G，创建 2G swap（前端镜像构建需要）"
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

install_pkgs() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    apt-get install -y ca-certificates curl
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y ca-certificates curl
  elif command -v yum >/dev/null 2>&1; then
    yum install -y ca-certificates curl
  fi
}
command -v curl >/dev/null 2>&1 || install_pkgs

install_docker() {
  log "安装 Docker 与 compose 插件"
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    apt-get install -y docker.io docker-compose-v2 2>/dev/null || apt-get install -y docker.io docker-compose-plugin
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y docker docker-compose-plugin 2>/dev/null || dnf install -y docker docker-compose
  elif command -v yum >/dev/null 2>&1; then
    yum install -y docker docker-compose-plugin 2>/dev/null || yum install -y docker docker-compose
  else
    die "未识别的包管理器，请手动安装 Docker 后重跑"
  fi
  systemctl enable --now docker
}

command -v docker >/dev/null 2>&1 || install_docker
systemctl is-active --quiet docker || systemctl enable --now docker

if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  die "未找到 docker compose。请安装 docker-compose-plugin 后重跑，或参考 docs/DEPLOYMENT.md"
fi
log "使用：$($COMPOSE version --short 2>/dev/null || echo "$COMPOSE")"

if [ -n "${MIRROR:-}" ]; then
  log "配置 Docker 镜像加速：$MIRROR"
  mkdir -p /etc/docker
  if [ -f /etc/docker/daemon.json ]; then
    cp /etc/docker/daemon.json "/etc/docker/daemon.json.bak-$(date +%s)"
  fi
  cat > /etc/docker/daemon.json <<EOF
{
  "registry-mirrors": ["$MIRROR"],
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
EOF
  systemctl restart docker
else
  if ! grep -qs 'registry-mirrors' /etc/docker/daemon.json 2>/dev/null; then
    log "提示：未配置 Docker 镜像加速，国内拉取 postgres/node/python 镜像可能很慢。"
    log "建议在阿里云控制台『容器镜像服务 → 镜像加速器』复制地址，然后执行："
    log "  MIRROR=https://<你的ID>.mirror.aliyuncs.com sudo -E bash scripts/deploy.sh"
  fi
fi

if [ ! -f .env ]; then
  log "生成 .env（两个随机强密码，只保留在服务器）"
  cp .env.example .env
  RAND() { openssl rand -hex 16 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
  APP_PW="$(RAND)"; ADMIN_PW="$(RAND)"
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${APP_PW}|" .env
  sed -i "s|^POSTGRES_ADMIN_PASSWORD=.*|POSTGRES_ADMIN_PASSWORD=${ADMIN_PW}|" .env
  chmod 600 .env
else
  log ".env 已存在，保持不变"
fi
grep -q '^POSTGRES_PASSWORD=.\+' .env || die ".env 里 POSTGRES_PASSWORD 为空"
grep -q '^POSTGRES_ADMIN_PASSWORD=.\+' .env || die ".env 里 POSTGRES_ADMIN_PASSWORD 为空"

log "构建镜像（首次 5–15 分钟，取决于网速与内存）"
$COMPOSE build

log "启动服务（数据库 → 迁移与种子导入 → API → 前端）"
$COMPOSE up -d

log "等待健康检查"
OK=0
for _ in $(seq 1 80); do
  if curl -fsS --max-time 3 http://127.0.0.1:8080/api/health >/dev/null 2>&1; then OK=1; break; fi
  sleep 3
done
$COMPOSE ps
if [ "$OK" -ne 1 ]; then
  log "健康检查未通过，最近日志："
  $COMPOSE logs --tail=40 migrate || true
  $COMPOSE logs --tail=40 api || true
  die "部署未完成，请把上面的日志发回来"
fi

log "部署完成"
curl -s http://127.0.0.1:8080/api/health; echo
cat <<'EOF'

站点目前只监听 127.0.0.1:8080（安全默认）。
公网访问二选一：
  A. 用 Nginx/Caddy 反代 + HTTPS（推荐，见 docs/DEPLOYMENT.md）
  B. 临时开放：把 docker-compose.yml 的 '127.0.0.1:8080:80' 改成 '8080:80'，
     并在阿里云安全组放行 8080（仅调试用，不要长期裸露）
日常更新： sudo bash scripts/update.sh
EOF
