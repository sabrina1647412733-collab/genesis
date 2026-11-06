# 第一阶段：统一恐龙研究系统（2026-11-06）

## 已实现

1. 恐龙档案增加「开始研究」。创建带物种外键、资料快照的研究项目并进入统一工作台。
2. 统一工作台支持选择已有恐龙、手动录入名称/学名/时期/分类/备注、创建和重开项目。手动对象保存为 species，来源为 USER_UNVERIFIED，明确不构成核验或 DNA 证据；重名拒绝覆盖。
3. 当前项目贯穿序列统计、MAFFT / NJ、单次损伤模拟、对比模拟和成果页。浏览器只保存项目 ID；项目和资料本体保存在 PostgreSQL，跨页及刷新后从 API 恢复。
4. 复用原算法进行多条件、可重复损伤模拟。2–6 组、每组 1–5 次、总计最多 20 次，另有 200 万模拟碱基的服务器端预算；顺序执行并复用数据库全局计算锁。
5. 每次重复有独立 analysis_job、原始输入关联、参数、种子、运行时间、实际结果和成果文件。种子规则为 base_seed + condition_index × repeats + repeat_index；两个编号从 0 开始。
6. 汇总四个真实指标：已调用位点准确率、全参考位点正确比例、有效碱基覆盖比例、读段覆盖比例。保存均值、样本标准差（n−1）、范围和有效 n；无有效值为 null，n<2 不估计 SD。
7. 实际结果生成对比 SVG 图、表格和规则说明；支持下载实际图表 SVG、汇总 JSON / CSV / Markdown。汇总文件复用 research_artifacts 并挂在第一条子任务，批次 API 可直接下载。
8. 成果页跟随项目筛选，增加历史批次重开和待运行批次启动，原有单次任务/文件/图表/报告/ZIP 保留。
9. 综合研究记录 JSON 包含项目资料快照、全部关联任务与实际结果、序列来源元数据、批次汇总及成果文件元数据。它不是包含所有文件二进制的服务器备份；文件仍通过原成果下载接口获取。

## 科学边界

研究对象的恐龙名称只组织研究，不参与生成 DNA。实际输入是明确来源的现代鸟类序列或用户上传；模拟标记为 SIMULATION。鸟类单基因 NJ 树不表示霸王龙与鸟类的遗传距离。重建仍是原有“已知片段位置的多数投票共识”教学算法，不是未知 reads 映射或真实恐龙 DNA 恢复。

自动说明只描述本批次实测均值和波动，不使用 AI API，不声称统计显著、因果关系或最优参数；同时改变多个条件时特别提示不能归因于单一因素。旧项目没有研究对象时仍可使用，旧任务不会被自动猜测归属到某只恐龙。

## 数据库

- `d40_unified_research`：research_projects 新增 nullable species_id 和默认空对象的 subject_snapshot；新增 simulation_comparisons；analysis_jobs 新增 nullable comparison_id、comparison_condition、comparison_repeat。
- `d41_comparison_guards`：已完成批次必须有汇总和结束时间、批次子任务坐标完整且非负、每个条件/重复只对应一个子任务。
- 旧表不删除、不重建，既有记录可继续读取。研究对象快照在项目建立时固定；每个新任务再保存运行时的研究上下文。
- 本机 genesis 与 genesis_test 已迁移到 d41_comparison_guards。正式服务器没有在本轮远程更新。
- 本机迁移前完整备份：`E:\AI-Platform\Projects\genesis\.runtime\backups\before-unified-research-20261106-112550`。
- 校验：原有 12 张业务表全部旧字段逐行摘要及数量一致，`.env` 哈希一致；未执行 seed 导入来改写本机已有资料。具体校验记录保存在 `.runtime/phase1-migration-verification.json`，备份和数据不应公开上传。

## 新增 API

| 接口 | 用途 |
|---|---|
| POST /api/projects/start | 已有恐龙或未核验手动对象创建项目 |
| GET /api/projects/{id} | 重新打开项目、资料快照和任务计数 |
| GET /api/projects/{id}/record | 综合研究记录 JSON |
| POST /api/comparisons | 校验规模，原子创建批次及 pending 子任务 |
| POST /api/comparisons/{id}/run | 实际逐次计算并保存汇总 |
| GET /api/comparisons?project_id=… | 项目历史批次，默认 50、上限 100 |
| GET /api/comparisons/{id} | 条件、种子、状态、汇总、子任务和文件 |

原有接口保持兼容。批次子任务不能绕过批次单独执行，避免汇总与实验不一致。失败批次不伪造完整汇总：已完成子任务保留、失败可查，重试请新建批次；进程重启时运行中的批次和子任务标记 interrupted。

## 验收与启动

最终验证：后端 pytest **37 passed**（15.92s）；前端 **8 passed**；TypeScript / Vite 构建通过；Alembic 模型检查没有未迁移差异。存在既有 Starlette/httpx 弃用及 Three.js 分块体积警告。新增测试覆盖项目、真实分析与演化、手动录入、批次聚合、空值、规模/种子边界、计算锁、部分失败和重启中断恢复。目录测试改为核验固定的 100 条种子，允许用户正常扩展新对象。

隔离测试站浏览器已实际完成：霸王龙开始研究 → 鸟类统计 → MAFFT/NJ → 3 组 × 3 次对比 → 刷新恢复项目 → 成果页重开对比 → 手动新对象创建 → 重开霸王龙项目 → 原有单次模拟。浏览器控制台没有错误。随后真实重启测试 API，项目下 12 条任务、研究对象、结果、批次和成果的记录摘要全部一致；未重启生产服务或 PostgreSQL 集群。

本机启动：

```powershell
Set-Location E:\AI-Platform\Projects\genesis
& .\scripts\start-dev.ps1
```

访问 `http://127.0.0.1:5173/`。该现有脚本会启动本地 PostgreSQL、迁移、执行既有样本种子导入，启动 API 18000 与前端；退出开发命令时会停止其 API。也可独立启动现有 uvicorn 并配置打包前端目录，见 README。

体验顺序：档案馆搜索霸王龙并点「开始研究」；在工作台进入实验室加载鸟类 COX1 做统计/演化；到虚拟重建切到多条件对比；到成果页查看对应项目的任务、批次和导出记录；回工作台手动创建另一个对象，再从项目列表打开旧项目。

## Windows Server 更新注意

本轮含数据库迁移，不能使用上一次“无需迁移”的视觉发布清单，也不能传 -SkipDatabase。不要用旧视觉 ZIP 覆盖本次开发目录。

先停止运行任务并使用现有 `server-release-backup.py` 备份数据库与研究文件，再备份旧代码。保持服务器 `.env`、存储及数据库目录原样，仅复制本轮后端源码/两份新迁移与 frontend/dist；以已有服务器虚拟环境执行：

```powershell
Set-Location C:\genesis
& .\.venv\Scripts\python.exe -m alembic -c backend\alembic.ini upgrade head
# 迁移成功后才启动 GENESIS API；不需要为了新增项目功能再次导入种子。
Start-ScheduledTask -TaskName 'GENESIS API'
Invoke-RestMethod http://127.0.0.1:8000/api/health
```

应显示 migration=d41_comparison_guards。上述不是一键发布脚本，复制前要有完整备份并停止站点；本轮没有远程执行。没有新增依赖，也没有引入 Docker 或修改 PowerShell 脚本。

## 本轮文件清单

新增：

- backend/app/research.py
- backend/migrations/versions/d40_unified_research.py
- backend/migrations/versions/d41_comparison_guards.py
- backend/tests/test_unified_research.py
- frontend/src/api.ts
- frontend/src/ResearchContext.tsx
- frontend/src/ResearchWorkspace.tsx
- frontend/src/ComparisonLab.tsx
- frontend/src/ComparisonResults.tsx
- frontend/src/ComparisonHistory.tsx
- frontend/src/unified.css
- docs/PHASE1-UNIFIED-RESEARCH.md

修改：

- backend/app/models.py、repository.py、main.py、api.py
- backend/tests/test_catalog.py
- frontend/src/main.tsx、Archive.tsx、Workbench.tsx、ReconstructionLab.tsx、ResearchArchive.tsx
- frontend/tests/research-views.test.mjs
- README.md、PROGRESS.md、docs/PROGRESS.md、docs/USAGE.md（本轮说明）
- PROJECT_AUDIT.md（仅增加阶段后的状态说明，保留此前审计证据）

未修改首页 Core / DNA、3D 恐龙查看器和原模拟算法，未新增框架或付费服务。

## 尚存限制

当前依旧是单用户研究 MVP，没有登录与权限隔离；批次顺序同步执行，无后台队列/自动重试。项目选择列表沿用已有 200 条上限，档案前端目前一次读取 200 条；这不影响目前 100 条目录及少量新增对象，但大规模使用需分页升级。综合记录导出包含结果 JSON，数据很多时会较大。正式服务器更新和生产备份恢复验收另行执行。
