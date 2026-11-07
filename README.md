# GENESIS · PostgreSQL 科研持久化版本

项目目录：E:\AI-Platform\Projects\genesis。项目、PostgreSQL、本地数据、虚拟环境与缓存均在 E 盘。

## Windows 一条命令启动

```powershell
& E:/AI-Platform/Projects/genesis/scripts/start-dev.ps1
```

保持窗口运行，浏览器打开 http://127.0.0.1:5173 。脚本启动项目自己的 PostgreSQL（127.0.0.1:15432），执行 Alembic 增量迁移与幂等缓存导入，然后启动 API（18000）和前端（5173）。不创建系统服务，不覆盖其他项目数据库。已有依赖不需要重复安装。

若运行脚本被系统策略限制，不要全局修改策略。按 docs/DATABASE.md 中的手动启动方式操作。开发服务的父窗口关闭会停止其进程树；下一次运行同一脚本即可恢复，磁盘数据不会丢失。

## 已接入的业务

- 恐龙物种档案与首页物种信息从 PostgreSQL 读取。
- 已核验鸟类 COX1 清单从数据库和持久化序列文件读取；保留 accession/版本/物种/获取时间及原始记录哈希。
- 上传 FASTA 即保存文件及序列元数据；可以在序列库查询、按标题/基因筛选并载入。
- 每次统计、MAFFT 比对与 NJ 推断自动创建数据库任务，保存输入关联、算法、参数、状态、软件版本与结果。
- 研究成果页面读取历史任务，刷新或重启后可重新打开结果、树与服务器文件。
- 虚拟重建运行真实的随机片段化、简化端部损伤和已知位置多数共识算法，明确标为 SIMULATION。不是未知位置读段比对，更不是复原恐龙 DNA。
- 项目分组、服务器成果文件上传/下载；支持保存 PNG/CSV/JSON/Markdown。
- 恐龙档案馆收录 100 条已整理档案：7 个分类群、6 个地质时期、属级 53 条 / 种级 47 条；按分类、时期、产地与中英文名称检索，无可靠配图的档案明确标注。2026-11-06 数据核验后，始祖鸟（Archaeopteryx，Avialae 成员）不再标记为非鸟恐龙，非鸟恐龙档案为 99 条。

## 首次实验

1. 在「序列分析」页创建/选择研究项目（原基因实验室与演化研究已合并为一页，右上角切换分析类型）。
2. 加载 5 种现代鸟类 COX1 数据，确认同源性后运行分析。
3. 查看真实比对、p-distance、无根 NJ 树，并导出文件。
4. 打开“研究成果”查询历史任务；刷新浏览器后重新打开同一个结果。
5. 在“虚拟重建”选择数据库参考序列，设置种子与参数运行模拟；历史同样保存在数据库中。

## 恐龙档案馆与数据目录

档案数据源是 `data/catalog/dinosaurs.json`（100 条，100 个不同属），`python -m app.seed` 会按学名幂等导入：重复执行不会产生重复记录，已有的手写证据说明不被覆盖。每条档案带 `taxon_rank`（属级 / 种级）、`clade`（兽脚类、蜥脚形类、鸟脚类、角龙类、剑龙类、甲龙类、肿头龙类）、`description`、`image_status` 与 `uncertainty`。

- 分类、时期与产地按博物馆、科研机构与文献综合整理，每条给出资料来源链接；有争议的内容写在 `uncertainty`，界面以「存疑」标出。
- 只有 6 个物种有经过授权核验的博物馆照片（`image_status=available`），其余明确显示「暂无经过核验的物种配图」。
- 所有非鸟恐龙档案都标为「无可靠验证的直接 DNA 序列」；分子实验使用现代鸟类 COX1 序列，数据库触发器禁止给非鸟恐龙挂真实 DNA。
- 档案馆桌面为三栏（分类目录 / 档案列表 / 详情），≤850px 折叠为单列；接口 `/api/species` 支持 `clade`、`period`、`region`、`rank`、`q` 与 `non_avian` 组合筛选，`/api/species/facets` 返回各维度计数。

使用说明见 docs/USAGE.md。

## 数据库与部署

使用 PostgreSQL 17、SQLAlchemy 2.x、Alembic。业务数据保存在数据库；JSON/CSV 等是正式研究成果格式，不代替数据库。文件由 UUID 存储键定位，禁止通过用户文件路径读取。

配置见 .env.example，实际 .env 未纳入版本控制，也不会放进源码包。不要在聊天中发送该文件或密码。

Linux 自有服务器：先配置不同的应用密码与管理员密码，再运行 `docker compose up -d --build`。数据库和科研文件使用两个命名 Volume，数据库不发布端口。迁移与缓存导入成功后才启动 API。公开访问前配置 HTTPS 和个人访问认证。

本机未安装 Docker，因此 Docker Compose 仅已编写配置，尚未执行容器构建；Windows PostgreSQL 迁移、接口、真实计算、重启和备份恢复已经实际验证。服务器配置尚待确认，未宣称公网部署完成。

## 验证

```powershell
cd E:/AI-Platform/Projects/genesis
& ./.venv/Scripts/python.exe -m pytest -q --tb=short
& ./.venv/Scripts/python.exe -m alembic -c backend/alembic.ini check
& G:/npm.cmd --prefix frontend run build
```

测试仅使用隔离的 genesis_test PostgreSQL，不使用 SQLite。需要先保持本地 PostgreSQL 服务运行。重启验收脚本 `scripts/verify-persistence.py` 会重启本任务的 PostgreSQL，勿与其他测试并行执行。备份验收为 `scripts/verify-backup.py`，仅恢复到新测试数据库和新目录。

详见 docs/DATABASE.md、docs/DEPLOYMENT.md、docs/SCIENCE_METHODS.md 和 docs/PAPER_OUTLINE.md。


## 图表与完整实验归档

结果页现在支持真实枝长 / 拓扑两种 NJ 视图，另有 GC 比较、遗传距离热力图和模拟共识逐位对照。每张图均可导出 SVG/PNG 或直接存入任务档案，图表包含证据类别与输入哈希元数据。负枝长保留；全零距离自动回退拓扑，不生成虚假比例尺。

点击“生成完整实验归档 ZIP”，系统会校验并打包输入 FASTA、成果文件和 manifest.json（参数、软件版本、来源及逐文件 SHA256）。归档也保存至研究档案，单次限 200 个成果、64 MB，不递归包含以前的 ZIP。

前端枝长布局测试：`G:/npm.cmd --prefix frontend test`。后端当前 38 项测试通过（2026-11-06，含全零距离回退测试）；前端测试数量随视觉阶段扩展，最新记录见 docs/PROGRESS.md。

## 首页 DNA 交互

首页采用实时 Three.js 双螺旋示意，默认以约 80 秒一圈自动旋转。中央保留放大的 DNA 模型及三处用户要求的细字结构标识（配对、双螺旋、示意属性）；无悬停提示、配对弹窗、状态文字和控制按钮。仍可直接拖拽旋转、滚轮缩放，聚焦模型后方向键旋转、加减键缩放、Home 复位。没有暂停或速度按钮。


模型中的环状连接与配对是程序生成的教学示意，不代表任何物种的真实原子坐标或结构预测。右侧样本统计来自数据库保存的现代鸟类序列。参考与当前截图对照见 docs/visual-review.html；当前视觉仍在打磨。

## 恐龙照片与图片授权

首页及恐龙档案馆已加入六张开放授权博物馆照片，支持完整大图、键盘 Escape 关闭和来源查看。图片随前端部署，本地总计约 933 KB；未增加图像依赖。物种业务数据继续从 PostgreSQL 读取，静态图片清单仅负责按学名关联配图及署名。

摄影者、授权链接、图片描述、获取时间与 SHA256 保留在 frontend/src/data/species-media.json，公开署名清单为 frontend/public/media/CREDITS.md。各图片继续采用原 CC BY / CC BY-SA 授权，不改变代码授权；卡片使用缩略图、裁切和轻度去饱和，大图保持原画面。展陈和复制品已标注，不作为直接 DNA 或种级鉴定证据。

需要重新获取经过审核的照片时，手动运行 `./.venv/Scripts/python.exe scripts/fetch-media.py`；网站启动不执行网络抓取。

## 视觉与交互调整

首页最新以用户参考图的紧凑科研界面为方向：限制宽屏最大画幅，将研究入口、化石与分类实验记录、DNA、序列数据分为紧凑区域。新增参考数据集概览、来源获取日期、前 96 位序列以及按当前真实序列计算的 100 bp 非重叠 GC 分布；统计、演化、模拟各显示数据库最近一次任务。DNA 保持默认旋转、无标注及控件。局部标题条与细边线用于区分功能区域，未复制虚构恐龙 DNA、胚胎指标或实验成功率。

最新对照见 docs/compact-review.html。此前开放留白版本保留在历史截图中，不再作为当前首页说明。

英文展示字采用本地 Rajdhani 字体，来源 Google Fonts，授权及来源哈希保存在 frontend/public/fonts；无外部字体请求。设计指导来源与本轮方向见 docs/DESIGN_DIRECTION.md，最新首页前后与参考对照见 docs/home-review.html。


### 2026-11-06 科研展陈与 Windows 增量发布

档案馆新增 7 类线稿与按需加载的 SUE 骨架扫描；科研页面统一为紧凑工作区，模拟保留真实读段轨迹。实现与验证见 [改版记录](docs/REDESIGN-20261106.md)。现有 Windows Server 使用 [增量更新步骤](docs/UPDATE-VISUAL-20261106.md)，清单更新跳过依赖、迁移和种子导入，先备份再复制。2026-11-06 用户已执行公网更新；20 个前端文件的 SHA256 及新版搜索 API、公网三维骨架展示核验通过。服务器实际科研计算、备份与开机恢复仍待验收。


## 统一恐龙研究系统 · 第一阶段（2026-11-06）

已新增档案「开始研究」、手动未核验对象、跨页面与刷新恢复的研究项目、多条件重复损伤模拟、真实均值/样本标准差图表、规则说明，以及项目综合研究记录导出。旧项目与旧任务保持兼容；研究对象不等于 DNA 来源。

数据库新增兼容迁移 d40_unified_research → d41_comparison_guards，本机已迁移，服务器尚未应用本阶段。无需新增依赖，不改首页或 3D 恐龙展示。使用、API、数据库说明、完整文件清单及服务器更新注意见 [第一阶段说明](docs/PHASE1-UNIFIED-RESEARCH.md)。
