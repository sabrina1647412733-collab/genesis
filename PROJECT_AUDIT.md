# GENESIS 项目审计报告

> 状态说明：下文是本阶段开发前的审计快照。随后已实现统一研究项目与多条件模拟，并新增 d40/d41 迁移；最新实现及验证见 docs/PHASE1-UNIFIED-RESEARCH.md。原审查 ZIP 保留原快照，不自动代表此后的代码。
>
> 2026-11-06 晚更新（核验工）：审计中记录的「Archaeopteryx 被纳入 non_avian 目录」已修正——seed.py 增加学名排除名单（依据 PBDB txn:39240，Archaeopteryx 属 Avialae），重跑幂等 seed 后库内非鸟恐龙 100 → 99 条，目录文件仍为 100 条；Yi qi 的 rank=genus 经核为正确，但其 National Geographic 来源待换 Xu et al. 2015 Nature 原文。第 95 行「现有 39 项通过」为快照时点，现后端 pytest 为 38 passed（含新增全零距离回退测试）。evolution.py 已补全零距离回退分支，与 README 该句一致。

审计日期：2026-11-06。对象：当前工作目录，包含已修改但尚未提交的代码和新增文件。本报告依据本次已完成的代码检查、构建与测试；用户随后要求直接打包，因此未继续扩展检查，也未为了审计修改业务功能。它不是渗透测试报告或正式科研方法认证。

## 当前结论

项目已具备可运行的单用户教学与研究 MVP：React / TypeScript / Three.js 前端、FastAPI 后端、PostgreSQL、SQLAlchemy 2.x、Alembic，以及真实序列统计、MAFFT 比对、p-distance 和无根 Neighbor Joining 构树。数据库并非临时 JSON 或内存替代品。

不能据此宣称“完整生产系统已完成”。访问权限、生产安全、自动运维、资料学术核验、复杂科研算法和全面端到端自动化测试仍有缺口。为避免无依据的百分比，本报告按能力逐项列出状态。

## 功能完成情况与性质

| 模块 | 状态 | 实际实现及边界 |
|---|---|---|
| 六页导航与研究界面 | 已完成 MVP | 首页、基因实验室、演化、档案馆、重建、成果档案；有实际 API 调用 |
| 首页 DNA | 已完成展示交互 | Three.js 程序生成结构示意、旋转等；不是某物种测序所得的原子级模型 |
| 恐龙档案 | 部分完成 | 数据库读取约定的 100 条目录，分类、搜索、筛选；大量来源为百科综合整理，未逐条完成论文级核验 |
| 图像和线稿 | 部分完成 | 六种授权照片、通用类群 SVG 线稿；线稿属于静态示意，不能作为物种鉴定或标本证据 |
| 三维馆藏展示 | 部分完成 | 已接入一份外部馆藏扫描模型及来源说明；不是自行完成的恐龙解剖建模 |
| 标本管理 | 部分完成 | 有 specimens 表与 API；未建立完整、经核验的标本目录和前端管理工作流 |
| 序列库与 FASTA 上传 | 已完成 MVP | 校验、保存文件及元数据、筛选查询、下载与哈希验证；上传数据默认 USER_PROVIDED |
| 真实参考数据 | 已完成限定数据集 | 5 条现代鸟类 COX1 缓存，保留 accession、版本、获取时间和哈希；不是非鸟类恐龙基因组 |
| 碱基统计 | 已完成 | 实际解析输入并计算长度、组成、GC；GC 排除 N，全 N 不伪造百分比 |
| 比对与构树 | 已完成限定方法 | 实际调用 MAFFT，计算共同有效位点 p-distance，由 Biopython 执行无根 NJ；没有 bootstrap、最大似然或贝叶斯建树 |
| 古 DNA 损伤与重建 | 已完成教学模拟 | 固定随机种子产生片段、损伤和错误，按已知真实位置投票共识；不是未知 reads 的真实映射或从头组装 |
| 实验追踪与历史 | 已完成 MVP | 输入关联、参数、软件版本、状态、结果与文件入库；历史结果可重开 |
| 科研图表与导出 | 已完成 MVP | 实际结果生成图表、JSON / CSV / Markdown 等导出，可保存成果、生成带哈希清单的实验 ZIP |
| 通用 NCBI 在线同步 | 尚未完成 | 有固定样本获取脚本及来源字段，没有通用同步服务、调度器或完整前端 |
| 多用户及权限隔离 | 尚未完成 | 没有登录、用户归属、授权及研究资料隔离 |
| 持久后台任务队列 | 尚未完成 | 当前请求内同步执行、数据库全局计算锁；不是可靠消息队列，未实现任务取消和自动重试 |
| Windows 部署 | 已有实现，运维验收部分完成 | 单端口 uvicorn、部署/更新脚本、备份辅助脚本；远程重启恢复、备份恢复和安全组配置尚未在本轮独立验收 |
| Docker / Linux 部署 | 配置存在，本轮未运行 | Compose、Dockerfile、Nginx 和脚本保留供审查；当前 Windows 部署不依赖 Docker |

## 前后端实际连接

前端并非全部使用硬编码演示数据。主要调用关系如下，服务端可在 `backend/app/main.py`、`backend/app/api.py` 找到对应路由：

| 前端 | API / 行为 |
|---|---|
| Core.tsx | GET /api/dataset、/api/species、/api/jobs；展示数据库序列和近期任务 |
| Archive.tsx | GET /api/species?non_avian=true&limit=200；前端进行目录交互筛选 |
| Workbench.tsx | GET /api/dataset；POST /api/uploads、/api/analyze、/api/evolution |
| SequenceLibrary.tsx | GET /api/sequences、/api/sequences/{id} |
| ReconstructionLab.tsx | GET /api/sequences；POST /api/reconstructions |
| ResearchArchive.tsx | 项目查询/创建、任务列表/读取/执行、成果查询/上传/下载、归档 ZIP |
| Figure.tsx / ReportTools.tsx | 真实结果生成图表与报告；POST /api/jobs/{id}/artifacts 保存 |

照片授权、博物馆补充链接、类群线稿和模型来源是静态前端资源，不是科研计算结果。未发现上述计算入口通过返回固定预设实验结果来代替算法。此结论仅覆盖已检查入口，不等于所有 UI、异常路径和浏览器行为均经过自动化测试。

## 数据库与持久化

模型定义了 12 张业务表：`data_sources`、`species`、`specimens`、`research_projects`、`sequence_files`、`gene_sequences`、`analysis_jobs`、`job_sequences`、`alignment_results`、`phylogenetic_trees`、`reconstruction_experiments`、`research_artifacts`；另有 Alembic 版本表。

迁移链：`a1ada42f9fa9` → `b20_science_guards` → `c30_catalog_fields`。包括外键、唯一约束、长度及状态检查、分类字段与索引，以及禁止非鸟类恐龙关联 REAL_DATA、限制修改已使用序列的 PostgreSQL 触发器。

`repository.py` 保存输入、序列关联和任务，运行真实算法后保存统计、比对、树、模拟及成果元数据；`storage.py` 写入服务器目录，使用相对路径、UUID、SHA-256、路径边界检查和部分事务回滚清理。JSONB 用于参数和结果，不取代关系数据库。数据库和文件系统不是单个原子事务，仍需要崩溃恢复及孤立文件治理。

本次 PostgreSQL 集成测试真实通过建表检查、物种创建查询、真实序列元数据、FASTA 上传、任务执行、成果读取、树/比对保存读取、模拟复现和文件完整性检查。测试连接由 conftest 限制在 `genesis_test`，不是服务器科研库。

本轮没有重启生产服务或整个 PostgreSQL 集群。仓库的 `scripts/verify-persistence.py` 含真实重启验收流程，但会重启项目本地数据库集群，本轮未追加执行，因此不能把“本轮独立完成重启持久化验收”列为通过。

## 科研真实性与复现边界

- `analysis.py` 实际解析输入和计数；`evolution.py` 使用 subprocess 调用 MAFFT，没有缺少软件时伪造输出的降级逻辑。
- 距离对所有序列采用同一组共同 A/C/G/T 位点，排除 N 与 gap。树保留真实枝长，包括可能的负枝；树是单基因推断，不是完整物种演化历史。
- `simulation.py` 使用可复现随机种子，模拟片段化、末端转换和随机替换，按已知起点重建共识。可视化使用有限的实际模拟 reads 轨迹，不构成实验测序证据。
- 没有经验证的非鸟类恐龙完整基因组，本系统不能提供“真实霸王龙 DNA 重建”。当前真实序列来源仅为现代鸟类参考记录。
- 目录中有分类层级及鸟类边界需要核验的条目，例如 Archaeopteryx 被纳入 non_avian 目录、Yi qi 的 rank 标注；本轮只记录问题，未更改数据。目录的 100 条数量不能替代学术质量审查。
- 来源 URL 和元数据不是逐条原始文献复核证明。用于论文前需核对注释、同源性、分类和方法局限。

## 本次实际验证

| 命令 / 检查 | 结果 |
|---|---|
| `.venv/Scripts/python.exe -m pytest -q` | **32 passed**，11.74 秒；1 项 Starlette / httpx 弃用警告 |
| `G:/npm.cmd --prefix frontend run build` | **通过**；TypeScript 检查与 Vite 生产构建完成 |
| `G:/npm.cmd --prefix frontend test` | **7 passed，0 failed，0 skipped** |
| 前端构建体积 | Three.js 相关分块约 564 KB（未压缩），触发 >500 KB 警告，不是构建失败 |
| Docker、Linux 实际部署 | 本轮未运行；不能列为通过 |
| 生产库写入、生产算法运行、生产重启、生产恢复 | 本轮未执行，保护现有科研数据 |
| 全浏览器端到端、安全渗透、负载测试 | 未建立完整自动化验收，不能列为通过 |

既有部署记录见 `docs/DEPLOYMENT-CHECK-20261106.md`，其公网健康与资源核验属于既有记录，不冒充本轮重新执行。用户报告服务器更新完成，不等于上述生产验收全部完成。

## 主要问题、风险与优先级

1. **P0：公网访问控制。** API 没有认证与授权，包括写入、执行任务和读取成果；Windows 直连 uvicorn 未接入现有 Nginx 限流配置。应优先落实访问边界、权限和 HTTPS，再扩大开放使用。
2. **P1：数据质量。** 100 条目录需核验分类、来源和不确定性；补齐可靠标本与文献。数据库 seed 会刷新目录归属字段及来源，不能把它视为只插入、不影响既有目录的操作。
3. **P1：生产运维。** 在服务器实际验收完整备份恢复、重启后持久化、计划任务异常恢复和日志管理；现有备份脚本不等于已实施定期异地备份。
4. **P1：任务可靠性与资源。** 请求同步运行、全局计算锁；没有用户配额和持久队列。上传单文件限额不等于总磁盘用量限制，小内存服务器仍需运行监测。
5. **P2：部署与测试可移植性。** 部分本地脚本依赖 E 盘工具路径及 DATABASE_URL；Windows POSTGRES_* 配置模式与本地验收脚本并非完全通用。首次部署脚本原生 psql 退出码检查和随机密码生成方式需单独复核。
6. **P2：复现及文档一致性。** 应统一 API、结果与前端版本，更新仍写旧测试数及旧状态的历史说明；依赖锁定之外，MAFFT 和部署环境仍需记录版本。
7. **P2：测试覆盖。** 增加正式浏览器端到端、权限、异常中断、并发、备份恢复和性能测试；现有 39 项通过（快照时点；2026-11-06 晚为后端 38 passed）不代表这些场景已覆盖。
8. **P2：资产授权与性能。** 馆藏扫描模型有非商业授权限制；继续优化移动端 Three.js 加载和内存。无图的类群线稿应持续明确标注为示意。

## 资料包范围

本报告与源码一同打包，保留当前未提交修改、模型、迁移、测试和配置模板。包内 `AUDIT_PACKAGE_README.md` 说明排除项及复现步骤，`AUDIT_PACKAGE_MANIFEST.json` 提供逐文件 SHA-256。不包含 `.env`、真实数据库及序列缓存、虚拟环境、依赖目录、构建产物、日志、截图和大型 GLB；不包含任何公开上传操作。
