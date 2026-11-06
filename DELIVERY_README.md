# GENESIS 当前版本交付说明 · 2026-11-06

请先阅读本文件。本包包含网站源码和可部署前端构建，不包含已保存科研数据或运行环境，不能解压后直接双击运行。

## 包含内容

- React / TypeScript / Three.js 前端源码、package-lock.json 和 frontend/dist 编译产物。
- FastAPI / SQLAlchemy 后端、Python 依赖锁定文件、Alembic 完整迁移链（截至 d41_comparison_guards）与自动化测试。
- 100 条公开恐龙目录资料、5 条公开鸟类 COX1 参考序列及来源清单；这些是明确标识的公共参考数据，不是用户实验库。
- 网站所需字体、授权资料、照片和现有 SUE 展品 GLB；public 与 dist 中的素材均保留以支持重建和直接部署。
- README、使用/部署/备份文档、历史审计报告、统一研究阶段说明、最新页面布局及本地恢复说明。
- .env.example、delivery-manifest.json 与 SHA256SUMS.txt。

## 当前功能与边界

已实现研究项目（已有恐龙与用户未核验录入）、真实 DNA 统计、MAFFT 比对、p-distance / 无根 NJ、单次古 DNA 教学模拟、多条件重复模拟、真实均值与样本标准差、规则说明、项目实验记录和导出。新版 UI 使用连续内容布局、按需目录和独立结果阅读；保留 DNA 及既有 3D 展品。

没有非鸟类恐龙的已验证完整基因组。现代鸟类真实序列、化石资料、模型推断、模拟和用户未核验资料必须分别解释。没有 bootstrap、真实未知 reads 映射或真实古 DNA 复原。AI 科研助手等后续扩展未实现。

PROJECT_AUDIT.md 是早期审计快照；当前变化见 docs/PHASE1-UNIFIED-RESEARCH.md、docs/STUDIO-LAYOUT-20261106.md 和 docs/LOCAL-RECOVERY-20261106.md。不要把历史快照或设计参考图当作当前完成情况。

## 验证记录

交付前重新执行前端生产构建，通过。此前本版本后端 pytest 37 passed、前端测试 10 passed；测试日志为当时实际执行结果，本次打包没有重新运行后端测试。Three.js/OrbitControls 有既有超过 500 KB 的 chunk 提示，非构建失败。

本地真实 PostgreSQL 已恢复，迁移 d41_comparison_guards；API 和前端代理健康检查正常；全部 14 张公共表及 .env 启动前后哈希一致。打包不连接或改变研究数据库。阿里云服务器尚未更新，也未执行服务器部署验收。

## Windows Server 2022 更新顺序（已有 C:\genesis）

这是完整交付包，不是旧 updater 的免迁移 ReleaseDirectory 增量包。先解压到独立暂存目录，切勿直接整包覆盖 C:\genesis。

1. 记录服务器 /api/health 的 migration，确认没有运行中的单次/批量实验。停止计划任务 GENESIS API，并确认 8000 端口已释放。
2. 保留原 .env。用服务器原有虚拟环境运行包内 scripts/server-release-backup.py，--root 指向 C:\genesis，--destination 指向一个不存在的新备份目录，--pg-dump 指向已安装 PostgreSQL 的 pg_dump.exe。它会备份数据库和 GENESIS_STORAGE；另将旧 backend/app、backend/migrations、backend/alembic.ini、依赖锁定文件与 frontend/dist 复制到备份目录。备份成功后再替换代码。
3. 仅复制包内 backend/app、backend/migrations、backend/alembic.ini、backend/requirements*.txt、frontend/dist 到对应位置。不要复制 .env.example 为 .env，不要覆盖 .runtime、storage、backups、虚拟环境或修改服务器原凭据。若存在服务器专有代码改动，应先比对合并。
4. 在 C:\genesis 使用现有 .venv\Scripts\python.exe 安装 backend\requirements.lock.txt 所列依赖，再执行 `.venv\Scripts\python.exe -m alembic -c backend\alembic.ini upgrade head`。这是向后兼容增量迁移；保留已有研究数据。本次更新不执行 app.seed，不删除或重建数据库。如果服务器已有当前迁移，Alembic 不会重复迁移。
5. 保留现有计划任务、MAFFT_HOME、DATABASE_URL、GENESIS_STORAGE 和 GENESIS_FRONTEND_DIST 配置；其中前端目录应指向 C:\genesis\frontend\dist。启动 GENESIS API，检查 http://127.0.0.1:8000/api/health（应为 ok / postgresql / d41_comparison_guards），再检查浏览器与外网。
6. 重新打开服务器原有项目、历史实验和树，确认已有科研文件可下载，再进行一组明确标记的验收实验。

更新脚本原样附带以供审查。旧 `update-windows.ps1 -ReleaseDirectory ...` 只接受“无需迁移”的白名单清单，不适用于本完整包；无 ReleaseDirectory 的默认模式会运行 seed，不能替代上述不导入数据的更新步骤。不要为通过旧 manifest 检查而伪造 migration_required=false。

迁移或健康检查失败时停止更新，保留日志和备份，由维护者检查；不要直接 downgrade 或删除数据。数据库迁移不随代码复制自动回滚。

首次部署另见 README、docs 下 Windows 部署说明及 deploy-windows.ps1；已有服务器不要重新执行首次建库流程。本包不要求 Docker；仓库已有的 Docker 配置仅作为历史可选配置保留。

## 排除内容

不含 .env、密码、密钥、PostgreSQL 实际数据、上传序列/科研结果、备份、日志、缓存、node_modules、.venv、.git 或工具链。项目级 Impeccable 安装目录属于本地开发工具，不在运行时包内，网站运行不依赖它。

如需把现有科研记录迁到其他服务器，应另外创建并私密传递数据库及科研存储备份，本源码交付包不能代替数据备份。没有上传到公开网站或仓库。
