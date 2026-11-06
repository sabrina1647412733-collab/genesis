# GENESIS 外部技术审查资料包

生成日期：2026-11-06。入口：`PROJECT_AUDIT.md`，其次 `README.md`、`docs/USAGE.md`、`docs/DATABASE.md`、`docs/SCIENCE_METHODS.md`。历史文档可能描述较早版本，以审计报告的本次验证为准。

这是当前工作目录源码快照，包含未提交的修改与新增源文件，不是 Git HEAD 的归档，也不是可直接覆盖生产服务器的更新包。

## 包含

- React / TypeScript / Three.js 前端源码、测试、依赖清单及锁文件。
- FastAPI 后端源码、SQLAlchemy 模型、Alembic 完整迁移链、测试及依赖锁文件。
- Windows 和既有 Linux / Docker 配置、部署及备份脚本、`.env.example`。
- README、开发与科研说明、审计报告、公开整理的 100 条恐龙目录静态种子资料。
- 小型授权照片、字体及授权/来源说明；大型模型仅保留 SOURCE.json。
- `AUDIT_PACKAGE_MANIFEST.json`：包内文件大小、SHA-256、快照信息与排除规则。

## 明确排除

`.env` 及非模板环境文件、口令/密钥、数据库目录/备份/导出、实际研究成果、FASTA 和 GenBank 缓存、样本来源运行清单、node_modules、虚拟环境、.git、缓存、日志、dist、截图/设计图及 HTML 预览、原始开发附件重复目录、GLB 等大型资产。`data/catalog/dinosaurs.json` 是公开知识整理的应用静态种子，不是用户数据库转储。

## 在独立环境复现

1. 使用可写的非系统盘目录。不要指向已有生产数据库或生产存储。
2. 自行准备 Python 3.13、Node.js（本次使用环境支持 node --test）、PostgreSQL 17、MAFFT。依赖清单见后端 requirements.lock.txt 和前端 package-lock.json；本包不携带工具链。
3. 复制 `.env.example` 为 `.env`，填入独立环境的连接配置。测试请明确设置 `GENESIS_TEST_DATABASE_URL`，数据库名必须为 `genesis_test`；本地无该变量时 conftest 会尝试读取 `.env` 的 DATABASE_URL。配置 MAFFT_HOME（Windows）或 PATH 内的 mafft。
4. 创建 `data/samples` 与 `data/manifests` 目录，再运行 `python scripts/fetch_samples.py`，从 NCBI 重新获取公开参考数据。该脚本不创建上述目录；网络或上游版本变化会影响下载。新获取时间及哈希以本次实际记录为准，不保证逐字节复现原服务器缓存。
5. 安装锁定依赖，执行 Alembic 迁移与 `python -m app.seed`。后端模块需 PYTHONPATH=backend 或从 backend 运行；具体命令见 README。不要把测试 seed 导入生产库。
6. 运行 `python -m pytest -q`、`npm --prefix frontend ci`、`npm --prefix frontend run build`、`npm --prefix frontend test`。本次生成包前已有 32 项后端与 7 项前端测试通过；资料包不包含测试实际数据库。
7. `frontend/public/models/sue-cast.glb` 被排除，模型页面需依据同目录 SOURCE.json 在许可条件允许时自行获取原文件；缺少该文件不影响 TypeScript 编译，但模型展示不可用。其余本包小型静态资产已保留。

Windows Server 当前部署方式为单端口 uvicorn，不要求安装 Docker。Docker 配置作为现有源码供审阅，本轮未实际运行。备份/恢复与持久化脚本可能重启数据库或写入数据，执行前应阅读并限定在独立测试环境。

资料包仅保存于本地，未上传网站或公共仓库。
