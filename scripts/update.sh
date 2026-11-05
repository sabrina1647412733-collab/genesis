#!/usr/bin/env bash
# GENESIS 服务器更新脚本：备份 → 重建 → 健康检查。
# 用法： sudo bash scripts/update.sh            # 用当前代码更新
#        sudo bash scripts/update.sh --pull     # 先 git pull 再更新
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\n== %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 运行：sudo bash scripts/update.sh"

if docker compose version >/dev/null 2>&1; then COMPOSE="docker compose"; else COMPOSE="docker-compose"; fi

if [ "${1:-}" = "--pull" ]; then
  if [ -d .git ]; then
    log "拉取最新代码"
    git pull --ff-only
  else
    log "当前目录不是 git 仓库，跳过 --pull"
  fi
fi

log "备份数据库与科研文件"
mkdir -p backups
STAMP="$(date +%F-%H%M)"
$COMPOSE exec -T db sh -c 'pg_dump -U postgres -Fc "$POSTGRES_DB"' > "backups/db-${STAMP}.dump" \
  || die "数据库备份失败，已中止更新"
$COMPOSE cp api:/storage "backups/storage-${STAMP}" >/dev/null 2>&1 || log "（文件卷备份跳过：api 未运行时属正常）"
log "备份：backups/db-${STAMP}.dump"

log "重建镜像并重启（migrate 会随镜像变化自动重跑）"
$COMPOSE build
$COMPOSE up -d

log "等待健康检查"
OK=0
for _ in $(seq 1 80); do
  if curl -fsS --max-time 3 http://127.0.0.1:8080/api/health >/dev/null 2>&1; then OK=1; break; fi
  sleep 3
done
if [ "$OK" -ne 1 ]; then
  $COMPOSE logs --tail=40 migrate || true
  $COMPOSE logs --tail=40 api || true
  die "更新后健康检查失败。回滚：git checkout <上一个提交> && sudo bash scripts/update.sh；如涉及库结构，用 backups/db-${STAMP}.dump 恢复"
fi

log "更新完成"
curl -s http://127.0.0.1:8080/api/health; echo
log "回滚命令：git checkout <上一个提交> && sudo bash scripts/update.sh"

# 只改了 data/ 下的档案或序列时，镜像不变，需要手动重跑导入：
#   docker compose run --rm migrate
