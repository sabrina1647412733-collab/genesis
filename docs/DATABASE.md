# 数据库结构与运维

## 模型与迁移

业务表共 12 张：species、specimens、gene_sequences、sequence_files、analysis_jobs、job_sequences、alignment_results、phylogenetic_trees、reconstruction_experiments、research_projects、research_artifacts、data_sources。另有 Alembic 自用的 alembic_version。

初始迁移 a1ada42f9fa9 创建表、UUID 主键、外键、查询索引、唯一约束和 CHECK。b20_science_guards 增加数据库触发器，阻止非鸟类恐龙被赋予真实 DNA、阻止已被任务使用的序列及来源元数据被改写。

关系：来源→物种/序列/标本；FASTA 文件→序列；研究项目→任务；任务→有序序列关联/比对/树/实验/成果。树同时关联任务和比对，保留名称映射、无根状态、算法与参数。外键 RESTRICT 保护研究证据不被级联删除。成果及运行结果不可通过 CRUD 改写，描述性目录允许更新，已有引用的目录删除返回冲突。

statistics/parameters/result 是 PostgreSQL JSONB 列，用于保存可变科研参数与计算结果快照；元数据及关系已正规化。不是临时 JSON 文件或进程内存数据存储。

幂等导入 app.seed 使用已有来源清单和 GenBank 原始记录，检查哈希后导入 6 个非鸟类恐龙物种及 5 个鸟类物种、5 条 COX1。没有虚构化石标本编号，因此 specimens 初始为空；可以通过带机构、编号、地点、年代及文献的 API 添加已核实标本。

## 手动 Windows 启动

在项目根目录，保持同一 PowerShell 窗口运行：

```powershell
$env:TEMP='E:/AI-Platform/tmp'
$env:TMP=$env:TEMP
& ./.venv/Scripts/python.exe scripts/local-postgres.py
& ./.venv/Scripts/python.exe -m alembic -c backend/alembic.ini upgrade head
$env:PYTHONPATH='E:/AI-Platform/Projects/genesis/backend'
& ./.venv/Scripts/python.exe -m app.seed
$env:MAFFT_HOME='E:/AI-Platform/toolchain/genesis-mafft/mafft-win'
& ./.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 18000
```

另一个窗口执行 `G:/npm.cmd --prefix E:/AI-Platform/Projects/genesis/frontend run dev`。本地 PostgreSQL 生命周期跟随父进程，数据目录独立持久化。

## API

接口文档：http://127.0.0.1:18000/docs 。主要入口：

| 资源 | API |
|---|---|
| 来源 | GET/POST /api/sources；PUT /api/sources/{id} |
| 物种 | GET/POST /api/species；GET/PUT /api/species/{id} |
| 标本 | GET/POST /api/specimens；PUT /api/specimens/{id} |
| 项目 | GET/POST /api/projects；PUT /api/projects/{id} |
| 删除未引用目录 | DELETE /api/{species,specimens,projects,sources}/{id} |
| 序列文件 | POST multipart /api/uploads；GET /api/files/{id} 和 /download |
| 序列 | GET /api/sequences（q/gene/species_id/accession/evidence_type）；GET /api/sequences/{id}；POST /api/sequences 保存未使用序列元数据 |
| 任务 | POST /api/jobs（pending）；POST /api/jobs/{id}/run；GET /api/jobs 和 /api/jobs/{id} |
| 原有分析接口 | POST /api/analyze 与 /api/evolution，现自动创建并保存任务 |
| 比对、树 | GET /api/alignments/{id}、/api/trees、/api/trees/{id} |
| 重建实验 | POST/GET /api/reconstructions；GET /api/reconstructions/{id} |
| 成果 | GET /api/artifacts；GET /api/artifacts/{id}/download；POST /api/jobs/{id}/artifacts |

REAL_DATA 不能通过随意填写 accession 获得，只能引用已核验导入的元数据。新外部序列导入适配器尚未实现，目前来源核验覆盖随项目提供的鸟类缓存。

## 文件与任务安全

原始 FASTA 上限 200 KB、内容验证、文件名拒绝目录及控制字符，序列仅接受 A/C/G/T/N。生成的相对存储键与 SHA256 保存在数据库中。下载时校验根目录、UUID ID 和哈希。科研文件不提供任意路径下载接口。成果上传上限 5 MB，仅允许 PNG/CSV/JSON/Markdown，拒绝 SVG 和可执行文件；下载强制附件。

PostgreSQL advisory lock 控制跨进程计算并发。任务状态和输出事务提交；错误写入 failed，启动时无活跃锁的遗留 running 标为 interrupted。pending 任务可通过档案页继续运行；没有后台任务队列，计算接口仍同步等待。

## 备份恢复

本地服务运行时：`python scripts/backup.py`，输出到 E 盘项目 .runtime/backups，包含 pg_dump 自定义格式、科研文件 tar.gz 和校验清单。密码通过环境传递，不进入命令参数。

恢复必须指定新的空数据库及不存在的存储目录；脚本拒绝覆盖已有数据。将 RESTORE_DATABASE_URL 设置为新目标连接串（不要在聊天中发送），然后执行：

```text
python scripts/restore.py E:/path/to/backup --storage E:/path/to/NEW-storage
```

恢复成功后才将应用 DATABASE_URL/GENESIS_STORAGE 指向新目标。完整验收：`python scripts/verify-backup.py`，实际 pg_dump、pg_restore，比较表计数与成果文件哈希，保留新建验证目标便于审计。

Linux 容器部署的数据库和文件卷应一起备份。只恢复 PostgreSQL 而不恢复文件卷，会导致完整性检查失败。切勿使用 docker compose down -v 删除持久化数据。维护迁移前先备份，不要直接删除重建表。
