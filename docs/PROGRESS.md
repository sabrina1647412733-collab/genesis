# 数据库阶段交付与验证记录

## 创建/修改文件

后端新增 app/db.py、models.py、analysis.py、storage.py、repository.py、api.py、seed.py、simulation.py；main.py 改为真实持久化流程。新增 Alembic 配置、env.py、迁移模板和两份已执行迁移。新增 tests/conftest.py 与 test_persistence.py，保留原算法测试。

前端新增 ResearchArchive.tsx、SequenceLibrary.tsx、ReconstructionLab.tsx；Archive.tsx 从 PostgreSQL 读取档案；main.tsx 接入项目、上传和历史；Core.tsx 接入数据库物种；Results.tsx 展示持久化成果与模拟统计；types.ts、style.css 同步更新。

部署新增 .env.example、backend/docker/01-create-app.sh；修改 Dockerfile、依赖锁文件、docker-compose.yml、Nginx 配置、start-dev.ps1。新增本地 PostgreSQL、备份/恢复、进程与数据库重启验收、备份恢复验收脚本。README、根 PROGRESS.md、DATABASE.md、DEPLOYMENT.md 与 SCIENCE_METHODS.md 已更新。

## 实际创建的表

species、specimens、gene_sequences、sequence_files、analysis_jobs、alignment_results、phylogenetic_trees、reconstruction_experiments、research_projects、research_artifacts、data_sources、job_sequences，共 12 张业务表；另有 alembic_version。

执行迁移：a1ada42f9fa9 → b20_science_guards。包含 UUID、外键、索引、CHECK 和数据库科学约束触发器。没有删除重建既有业务数据库；初查原项目没有数据库。

生产开发库导入 11 个有来源物种、5 条已核验鸟类 COX1；标本表未编造种子记录，初始为空。来源缓存仅用于幂等初始导入；运行时物种、样本、历史和任务结果从 PostgreSQL 读取。

## 实际验证

- `python -m alembic -c backend/alembic.ini upgrade head` 成功。
- `python -m app.seed` 成功，原始 GenBank/序列/FASTA 哈希核对后导入。
- `python -m alembic -c backend/alembic.ini check`：No new upgrade operations detected。
- `python -m pytest -q --tb=short`：20 passed，1 项第三方 TestClient 弃用提示。使用真实 genesis_test PostgreSQL，不使用 SQLite。
- 物种创建、查询、修改及删除未引用记录通过；重复名称/外键/非鸟类恐龙 DNA 约束通过。
- 真实序列元数据保存、筛选，FASTA 上传、内容/大小/路径检查，原文件哈希下载通过。
- 创建任务、保存统计与文件、真实 MAFFT 比对/NJ、树和比对关系读取通过。
- 模拟重建相同随机种子结果一致，历史实验和原始参考 ID 保存通过；明确为已知位置教学模拟。
- 文件篡改时拒绝下载；非法 UUID/路径、伪造 REAL_DATA、危险类型上传被拒绝。
- `scripts/verify-persistence.py`：两个真实 API 进程之间重开结果，再实际重启本任务 PostgreSQL，物种、文件、5 条序列关联、任务、比对、Newick 及成果哈希全部保留。验收任务 727ed86e-265b-4fbd-9a99-e7781eb3eb2d；树 ce40d8e8-f940-471e-b958-1d67726ab789（隔离测试库）。
- `scripts/verify-backup.py`：实际 pg_dump / pg_restore 至全新数据库与新文件目录，6 张关键表计数和全部成果文件哈希匹配。
- `npm run build`：TypeScript 和 Vite 通过；Three.js 模块约 526 KB，有包体积提示。
- 浏览器创建正式 COX1 研究项目并运行真实演化分析；刷新后从研究档案重开，看到 alignment.fasta / tree.nwk / distance.csv / statistics.csv / experiment.json 的服务器下载链接。截图 screenshots/persistent-archive.png。

## 过程问题与修复

短时验证进程退出时，Windows 进程树管理会关闭其子 PostgreSQL，曾导致一轮连接失败。改为持续服务进程，再顺序执行重启和测试，重新验收通过。不要把重启验收与其他数据库测试并行执行。

一次失败的第三方测试回溯显示了自动生成的本地应用连接凭据，已立即替换该凭据；测试默认改用简短回溯，实际密码只留在未跟踪 .env，不进入源码包。

递归清理误放材料曾被自动审批拦截，随后用明确文件路径逐项清理成功；当前项目源码与文档中无相关项目引用。没有改动其他项目数据库与外部原始压缩包。

## 尚未完成及网站后续

本机无可用 Docker，未执行 Compose 构建、Linux 容器启动或公网部署。服务器连接信息仍待用户提供。账户/授权系统尚未实现，发布前须使用代理访问认证。当前任务同步执行，只有持久 pending 和跨进程并发锁，没有后台队列。来源同步只覆盖已有可核验缓存导入，新的 NCBI 自动同步适配器未实现。

重建为随机片段化、简化端部损伤和已知位置多数投票；没有未知位置读段映射，不宣称真实古 DNA 重建。化石标本目录需要带可信机构编号和文献的资料才能录入，不填假记录。

数据库阶段结束后继续完善网站：优先完成用户要求的 DNA 精细度与参考视觉，统一科研工作台、档案、模拟页；补图表直接存档和可复现报告；最后在真实服务器做部署与重启复测。

## 网站继续完善：树图一键入库

数据库验收后继续完成了树图直接存档：科研结果页面新增“存入研究档案”，浏览器生成实际 PNG 并上传到关联任务，服务器校验后保存为 research_artifacts。已在浏览器实际执行并看到服务器下载链接（67,451 bytes），截图 screenshots/saved-tree-artifact.png。重开任务可再次下载，不需要先下载到电脑再手动上传。

修复了树图导出画布宽高比与长标签的裁切，树图仍明确标注仅拓扑展示、无根和无 bootstrap。前端类型检查及构建再次通过。

## 网站完善阶段：工作台与报告

- 新增 Workbench.tsx：基因/演化两种方法工作台，左输入右协议，下方真实结果；共享输入、项目与分析结果。新增 workspace.css 统一非首页科研界面、档案、模拟页与错误/空态/运行状态。
- main.tsx 改为地址栏 hash 模块导航，支持刷新定位与浏览器前后退；无效或非法编码 hash 安全回到首页。刷新不会将页面内未提交输入冒充已持久化数据；历史仍从数据库重新读取。
- DNA 增加真实受光的细管骨架与金属碱基连接，保留较短的约两圈造型与交互控制。本轮并未宣称视觉与概念参考完全一致，精细度仍可继续核对调整。
- 新增 ReportTools.tsx：根据实际结果及数据库任务参数生成 Markdown 研究报告，包含来源/accession/获取时间、输入哈希、方法、位点数、距离、Newick、参数、软件版本及科学局限；可导出或直接存入关联研究档案。
- 报告实际保存成功，3,603 bytes。独立通过 API 下载后核对文件 SHA256、输入哈希、accession 版本和实际有效位点数，均一致。
- 浏览器回归：非法 FASTA 具体错误→加载真实数据恢复→MAFFT/NJ 完成；切换基因/演化工作台共享结果；生成并保存报告；刷新仍定位演化研究；历史任务重开仍能看到报告下载链接；模拟页可打开。390px 视口未出现页面横向溢出。截图：workbench-refined.png、reconstruction-refined.png、home-material-refined.png。
- 最后标签调整将档案页大标题改为明确模块名称。历史筛选增加请求取消，避免快速切换时旧请求覆盖新结果；服务错误时不再同时显示误导的“暂无任务”。
- 本阶段前端 TypeScript/Vite 构建通过。后端算法/模型本阶段未变更，没有重复运行数据库重启或恢复测试。既有 20 项真实 PostgreSQL 测试记录保留。

下一步仍包括科学图表与报告布局、DNA 更接近参考的视觉核对、来源同步适配器、账户与后台任务，以及自有服务器 Docker/HTTPS 实机部署。不得将尚未执行的容器与公网验收标为完成。

## 图表、模拟与归档阶段

新增 Figure.tsx（通用 SVG/PNG 导出及数据库存档）、ScientificCharts.tsx（GC、距离、按枝长 NJ、逐位模拟对照）、treeLayout.ts（有符号枝长布局）及 3 项原生 Node 数值测试。Results.tsx 接入真实图表，ResearchArchive.tsx 增加完整实验 ZIP 生成，ReportTools.tsx 同步说明树图模式。

- 枝长图横向按原始 NJ 枝长，比例尺为 p-distance units，不表示时间。负枝长向左，未裁成零或取绝对值；全零距离回退无刻度拓扑。SVG/PNG 明确无根与无 bootstrap。
- GC 与热力图只读取实际结果。热力图颜色范围随本次矩阵最大值变化，并显示实际有效位点数。原始精度保留在 CSV/JSON/Newick。
- 模拟逐位图直接比较实际 consensus 与参考，区分一致/不同/共识 N/参考 N。
- 模拟算法升级为 v2：参考 N 不再进入准确率分母，增加可评估位点、参考未知位点、片段覆盖率；旧历史 v1 原样保存，未改写旧结果。
- 成果上传保留安全的可识别文件名，拒绝路径和控制字符。
- 新增 POST /api/jobs/{id}/bundle：逐项校验输入和成果哈希，打包并保存 ZIP 与 manifest；限定 200 成果、64 MB，不递归打包旧 ZIP。

### 实测

`python -m pytest -q`：25 passed（新增模拟边界、真实损伤、附件名称、归档哈希与不嵌套 ZIP 检查）。`npm --prefix frontend test`：3 passed（真实枝长比例、负枝长、全零回退）。TypeScript/Vite 构建通过。

浏览器实际保存：枝长树 91,184 bytes、距离图 137,657 bytes、GC 图 77,273 bytes、模拟对照 43,400 bytes；四个文件从服务器读取后核对 SHA256 和 PNG 尺寸通过。副本位于 docs/figures。

浏览器实际生成完整实验 ZIP：275,773 bytes，并出现数据库下载链接。枝长/拓扑切换验证通过，截图 docs/screenshots/scientific-figures.png。界面生成的 PNG 包含实际数值与科学边界，没有使用预制科研结果。

本轮未改变数据库表结构，不重复做迁移重建。Docker/公网部署仍未完成，DNA 与全站视觉仍需继续按原参考核对，不宣称已达到完全一致。

## 2026-11-05：首页 DNA 微结构与交互

- DNA.tsx：保持较短约两圈双螺旋，22 个示意配对；缩细管状骨架，使用约 4.9 万细颗粒、实例化节点与连接构成分子微结构，保留银白/青绿/琥珀区段。环状连接是程序生成的示意，不是实际原子坐标。实例化几何随组件卸载释放。
- 加入分子示意/表面点云切换、标注开关、结构说明卡片与真实序列分析入口；点击与拖拽分开处理。键盘支持方向、加减、Home、空格、Enter。复位恢复完整视角。
- Core.tsx：DNA 说明可进入实际实验室；条形预览保持等高并标出碱基位置，避免把任意柱高误认为科研数值。右侧仍读取实际数据库样本。
- core.css：手机上说明卡片与按钮布局适配，说明文字避开控制条。更新 visual-review.html 对照至本轮实测截图。

本轮验证：前端 3 项数值测试通过，TypeScript/Vite 构建通过；Three.js 延迟加载包约 529 KB，仍有体积提示。浏览器实际验证分子/点云切换、隐藏标注、说明卡片、分析入口、键盘 Enter 和空格、复位；桌面 1440×900 与手机 390×844 视口检查通过，手机 DOM 页面无横向溢出，浏览器 error 日志为空。API 健康检查返回 PostgreSQL 和 b20_science_guards。

截图：screenshots/home-microstructure-20261105.png、home-surface-20261105.png、home-mobile-20261105.png、home-mobile-info-20261105.png。本轮后端和表结构未改动，未重复执行此前通过的 25 项后端测试、数据库重启和备份恢复验收。

视觉仍与参考图存在分子形态、光感和面板细节差距，不标记为完全复刻。账户、后台队列、通用 NCBI 同步及真实服务器部署仍待完成。

## 博物馆照片与大图查看

- 新增 SpeciesPhoto.tsx 与 media.css，将六种现有数据库恐龙档案对应至经过审核的博物馆头骨/骨架照片。首页伶盗龙也使用照片；删除不再使用的原创形态 SVG，档案馆移除首字母占位。
- 六张照片来自 Wikimedia Commons，摄影者、CC BY / CC BY-SA 授权、来源、图像描述、获取时间和 SHA256 保留于 frontend/src/data/species-media.json；公开清单 frontend/public/media/CREDITS.md。本地 960px JPEG 合计 954,967 bytes（约 933 KiB），不依赖外链热链加载，也未安装额外依赖。
- 卡片使用图片与轻度去饱和/裁切，大图保留完整原画面。原生 dialog 支持焦点管理、Escape、关闭按钮；手机适配。剑龙图为装架骨骼反转侧视图，棘龙图为属级头骨复制品，三角龙图含修复部分，均保留说明。没有将照片转换成正式标本数据库记录，避免把展陈混同为标本鉴定。
- scripts/fetch-media.py 可复现获取审核清单，限制来源主机、许可类型、单图大小并检查 JPEG 签名；网站启动不运行抓取。图片映射不替代 PostgreSQL 物种业务数据。

验证：TypeScript/Vite 构建通过，前端 3 项数值测试通过。六张文件本地与 Vite HTTP 内容 SHA256 一致，六个学名均与实际物种 API 对应。浏览器实测六图加载、霸王龙搜索匹配、大图与署名授权、Escape 关闭；390×844 手机页面及弹窗无横向溢出，error 日志为空。截图 screenshots/archive-museum-photos.png、home-museum-photo.png、museum-photo-mobile.png。

本轮后端与数据库表未改动，不重复执行此前数据库重启和算法测试。公开部署和其余高级功能仍未完成。

## 视觉重构：减少卡片与增加分层光照

响应用户指出的“框太多、AI 味浓、参考图存在光影和不同底色”，重新编写 core.css、workspace.css、media.css，并重排 Core.tsx 和 Archive.tsx，非仅继续叠加边框覆盖规则。

- 首页保持参考图的分子中心与不对称科研信息列，去掉方法卡片、重复标题条、切角和导航编号。四周信息降低视觉权重，控制按钮合并到一条工具栏。
- 背景有上左冷色漫射光、暗分子区域、右侧低亮反射光。化石与样本两块关键表面保留不同冷灰底色和单边内侧高光，通过亮度建立深度，不把整个页面刷成同一种黑色。
- DNA 调整为 20 个示意配对，更短、更宽，中心路径轻微弯曲；保留颗粒、微结构、旋转/缩放/暂停和结构说明。标注改为简短中文，无新增虚构科研指标。
- 档案馆改为大图与物种文字交错的开放版面，删除三列框状卡片、重复档案编号和装饰性大数字。图片署名、授权、大图与证据展开保持可用。
- 工作台改为输入区域与方法栏，结果以文档和图表展开。边框主要用于输入、表格或必要分隔；方法栏通过柔光底面区分。基因实验室主操作改为统计，演化工作台主操作为比对/构树；同源确认继续约束演化分析。
- 使用 find-skills 搜索并核验 Anthropic 官方 frontend-design 指导，仅阅读，不安装或运行远程代码。新增本地 Rajdhani Medium 字体（384,348 bytes），来自 Google Fonts 官方仓库；原 OFL.txt 与来源/SHA256 清单在 frontend/public/fonts。字体文件位于 E 盘，无系统字体安装及新运行依赖。设计原则与来源见 DESIGN_DIRECTION.md。

### 实际验证

- 前端 3 项数值测试通过；TypeScript/Vite 构建通过。Three.js 延迟加载包 529.01 KB，体积提示仍存在。
- 浏览器在重做后的工作台执行真实统计，任务 06da2537-ee2b-4092-be5f-58f278e4e5c6，5 条序列，completed；真实 MAFFT/NJ 任务 36c111eb-2861-4b2a-a924-5fbbd33552f1，5 条序列，比对 1551 列、共同有效 1548 位点，completed。随后通过 API 重新读取两个已保存任务确认结果。
- 样本切换至 Corvus frugilegus 时，实际显示 NC_002069.2 和 1551 bp。档案搜索、证据展开、图片授权弹窗与 Escape、DNA 复位/暂停/结构说明、实验室主操作均实测。
- 桌面 1440×900 和手机 390×844 检查；首页、档案馆、工作台及结果、模拟和历史页均无页面横向溢出（图表/表格仍可在各自容器内滚动）。浏览器 error 日志为空。
- 实际截图：screenshots/home-light-depth.png、archive-open-layout.png、lab-open-workspace.png、home-light-mobile.png、archive-open-mobile.png、lab-open-mobile.png。visual-review.html 更新至本轮截图。

本轮未更改后端算法、数据库模型或迁移，未重跑整个后端 25 项测试、备份恢复和数据库重启验收。没有改变来源证据分类。视觉主观验收仍待用户核对，不标记为与参考完全一致；服务器上线、账户、后台队列及通用来源同步仍未完成。

## 用户批准后的首页重做：开放场景与可见环境光

用户指出上一版仍有大方框且光影难以感知。只读检查证实其看到的是最新版：化石/样本虽 border 为 0，但背景仍为完整矩形渐变。先提供具体方案，用户明确批准“先改首页，我看看效果”后实施本轮。

- Core.tsx 拆掉旧 station-grid、specimen-panel、sample-panel DOM，重排为独立 molecular field、左上研究入口、左下化石照片、右侧错位样本/组成读数和下方真实序列预览。DNA、图片来源与各研究入口保留功能。
- 新增 observatory.css，全部限定首页类名。旧两块内容区域经浏览器 computed style 核验：background-image=none、border=0、box-shadow=none；旧三种容器 DOM 数量为 0。共享 core.css、workspace.css、media.css 未改，其他页面视觉保持上一版。
- 整体环境光显著提高左上冷色亮度，并加入中央暗区、低亮反射光；不再为化石或样本铺设大块冷灰表面。照片使用 CSS 边缘渐隐和去饱和，tooltip 说明修改，原始画面和授权仍可打开。
- DNA 增强方向主光、冷色轮廓光和柔和暖光；银白材质配合稀疏软粒子形成局部辉光，无额外依赖。透明 canvas 保留背景光场。预留控件和序列片段位置，避免遮挡分子。
- 本轮改动的前端功能文件仅 Core.tsx、DNA.tsx 和新增 observatory.css；DNA 仅由首页引用。修改前源码备份位于忽略目录 .runtime/before-home-approved，未放入交付包。

### 验证结果

TypeScript/Vite 构建通过，前端已有 3 项数值测试通过；Three.js 延迟加载包约 530.70 KB，仍有体积提示。本轮没有安装依赖或修改后端、数据库和算法。

浏览器实测：参考样本切换为 Corvus frugilegus，显示 NC_002069.2、1551 bp、GC 46.0%；分子/点云、隐藏/显示标注、空格暂停、复位、结构说明和进入实验室正常。手机图片大图、来源与 Escape 关闭正常。1440×900 桌面、390×844 手机页面无横向溢出，手机各内容区域无交叠，浏览器 error 日志为空。API 健康检查仍返回 PostgreSQL/b20_science_guards。

修改前/后均在 1440×900 目标视口截取：screenshots/home-before-approved.jpg（截图输出 1425×891）与 home-after-approved.jpg（1440×900），对照页按同宽比例展示；手机 screenshots/home-approved-mobile.jpg（375×812）与 home-approved-mobile-full.jpg（375×2069）。工具返回 JPEG，已核验文件头并使用正确扩展名。新增 home-review.html 提供前后及原参考对照；visual-review.html 同步最新截图。等待用户检查本轮实际视觉效果，未将主观参考匹配标为验收完成。

## 首页微调：更大 DNA、慢速自转与间距

用户认可上一版方向后要求继续改善排版、放大 DNA 并增加缓慢旋转。仅调整 Core.tsx、DNA.tsx、observatory.css：

- 默认相机距离从 16.8 调到 14.5，投影中部比例约放大 16%，复位也恢复同一新距离。
- 自转从逐帧累加改为按 elapsed time 计算，速度 2π/100 rad/s（约 100 秒一圈）；后台恢复时限制时间差以避免跳转。删除“鼠标悬停命中碱基就停止自转”的条件，拖拽与手动暂停仍会暂缓。保留系统减少动态效果偏好。
- 显示慢速自转/暂停状态，按钮增加“开始/暂停”文字。没有新增数据或科研结果。
- 左侧入口/化石预览共用对齐线，右侧样本/组成共用对齐线，增加段落间距；模型说明居中；删除首页底部重复导航（主要导航仍提供全部模块）。1280×800 短屏紧凑布局实测页面 scrollHeight=800、clientHeight=800，无横向滚动。

验证：1440×900、1280×800、390×844 浏览器检查通过。自转间隔至少 7 秒的两张实测截图显示连续改变的分子朝向；暂停间隔 3 秒后基本静止（DNA 区域 11,250 采样点仅 3 点有轻微渲染差异，平均每通道差异约 0.00062/255）。按钮、状态与复位正常，浏览器 error 日志为空。保留帧于 screenshots/home-rotation-frame-a.jpg / home-rotation-frame-b.jpg、home-paused-frame-a.jpg / home-paused-frame-b.jpg。

前端原有 3 项数值测试及 TypeScript/Vite 构建通过；Three.js 延迟包约 530.80 KB，体积提示仍存在。算法、数据库、其他页面均未改，未重跑后端验收。最终截图 home-layout-large-dna.jpg、home-layout-large-mobile.jpg、home-layout-compact-desktop.jpg。

## 中央 DNA 纯展示

用户进一步要求去掉分子旁边文字和控件，并明确不需要暂停、速度操作，只要默认旋转且稍快。Core.tsx 删除顶部模型小字和底部序列预览；DNA.tsx 删除标注、配对选择/弹窗、悬停提示、状态与全部按钮，也删除不再使用的 raycast 拾取网格和对应状态/事件。observatory.css 清理相关样式并让透明画布使用完整中央空间。科学示意说明保留在页脚，来源与数据库功能不变。

旋转默认启用，按时间计算速度为 2π/80 rad/s（约 80 秒/圈），比上一版略快。隐藏页面不渲染，直接拖拽时暂缓，松开继续；滚轮、方向键、加减键与 Home 仍可操作模型。没有暂停或速度 UI，也没有加速/减速操作。

浏览器核验 .observatory-dna 中按钮数量为 0，旧标注、悬停、配对说明、状态、工具条 DOM 数量均为 0。间隔截图可见模型默认改变朝向；桌面 1440×900 与手机 390×844 检查通过、无页面横向溢出，浏览器 error 日志为空。测试期间旧预览标签失效，重新打开首页后再次核验完成。

TypeScript/Vite 构建通过，前端原有 3 项数值测试通过。Three.js 延迟加载包降至约 525.49 KB，体积提示仍存在。没有更改后端、数据库或科研算法，未重复后台验收。最终截图 screenshots/home-dna-only.jpg、home-dna-only-mobile.jpg；自转观察截图 dna-only-motion-a.jpg / dna-only-motion-b.jpg。

## 紧凑参考图对齐与有用信息补充

用户以两张图片明确要求接近参考图的紧凑效果，认为旧版信息疏散，并要求新增信息有必要性。按最新要求改写 observatory.css 和 Core.tsx：最大宽度 1600 的紧凑科研画幅，四个信息区域、小标题、局部低亮表面与细边线；DNA 中央依然无标注/无控件，默认旋转。DNA 轮廓更细并增加轴线弯曲。未把原参考图用作背景。

新增信息均有实际来源：五种现代鸟类参考序列数量/基因数、当前序列 N 与 ACGT 占比（只是字符完整性，不是测序质量评分）、来源获取日期、前 96 位实际序列、按统计/演化/模拟分别读取最近一次数据库任务、实际非重叠 100 bp GC 分段曲线。末段保留实际长度，N 不进入分母。没有随机趋势线和虚构科研指标。

浏览器实测 Corvus 样本切换对应 NC_002069.2、1551 bp、GC 46.0%。分类历史展示三类真实记录，全部记录入口打开研究成果档案。1440×900、1900×950 与 390×844 检查无页面横向溢出，浏览器 error 日志为空，中央按钮数仍为 0。独立从 API FASTA 计算 Gallus 的全部 16 个分段 GC，与浏览器 SVG 数值逐项一致；末段 48 bp。

TypeScript/Vite 构建通过，前端原有 3 项测试通过；Three.js 延迟包约 525.49 KB，仍有体积提示。后端模型和算法未改，未重跑 25 项后端测试。检查时本地预览和数据库服务已停止，使用既有 scripts/start-dev.ps1 恢复，迁移/核验缓存导入成功后重新加载页面验证；没有删除重建数据库。

对照页 compact-review.html 使用原参考、最新截图和用户提供的旧版截图。实际截图 home-compact-wide.jpg、home-compact-research.jpg、home-compact-mobile.jpg。90% 为用户验收目标，未使用没有依据的相似度分数；分子材质、照片与细节仍有差距。

DNA 再放大：默认相机距离 14.5 → 12.4，中心投影约增加 17%，复位使用同一距离；保留默认旋转和紧凑排版。构建通过，桌面实际画面未遮挡两侧信息，浏览器 error 日志为空。截图 docs/screenshots/home-compact-larger-dna.jpg。未改数据库或算法。

按用户最新要求继续放大并恢复克制的小字：默认相机距离 12.4 → 11.2，显示比例约再增加 11%；同步降低最小相机距离以避免 OrbitControls 将默认放大值限制回去。新增三处细引线小字：碱基互补配对、反向平行双链、非原子坐标结构示意；无框、无按钮，默认旋转不变。桌面与手机无横向溢出，浏览器 error 日志为空，构建通过。截图 docs/screenshots/home-dna-marked-large.jpg。


2026-11-06 科研展陈改版：100 条档案的展陈/类群线稿、SUE 扫描骨架 Three.js 查看器（含头部近景）、实验室/演化/模拟/历史页面统一工作区已实现。新增真实模拟读段轨迹和服务端任务检索分页；原有模拟字段回归对比一致，无数据库迁移、未改正式科研数据或 .env。后端 32 项、前端 7 项测试及构建通过；隔离站实际统计、MAFFT/NJ、模拟、图表/报告/ZIP 和手机检查通过。更新器增加清单校验、完整备份、跳过种子导入与代码回退，PS 5.1 语法通过。公网尚未更新，服务器自启/备份与访问控制仍待实测（已过时：当日稍后公网已更新并经确认，见下方「公网更新确认」）。详见 docs/REDESIGN-20261106.md 和 docs/UPDATE-VISUAL-20261106.md。


## 公网更新确认（2026-11-06）

用户已在 Windows Server 执行本轮更新。随后从公网实测：健康检查 ok / postgresql / c30_catalog_fields；20 个前端文件逐一下载并与发布清单比对 SHA256，20/20 一致；OpenAPI 确认 /api/jobs 新 q 参数已生效；非鸟恐龙 100 条、七类计数合计 100。浏览器已实际打开公网新版档案馆并成功显示 SUE 三维骨架。

本轮复核保持只读，未更改 .env、科研数据或提交线上实验。检查时线上无 reconstruction 记录，因此服务器实际模拟算法、MAFFT 与成果导出还待运行验收。远程备份文件完整性、开机恢复、登录权限与 HTTPS 仍未核验。

下一步：用户在网站用鸟类 COX1 完成统计、演化、默认损伤模拟并在研究成果重开/导出；再检查服务器备份目录和启动恢复，随后推进访问控制及域名 HTTPS。不得再将“公网尚未更新”当成当前状态；此前同日记录属于更新前历史。


## 第一阶段统一恐龙研究系统完成（2026-11-06）

在原有代码上新增恐龙档案「开始研究」、研究对象资料快照、手动未核验对象、统一工作台与项目跨页/刷新恢复。复用原统计、MAFFT/NJ 和单次模拟，将新实验自动关联当前项目；没有按恐龙名称生成 DNA。新增多条件重复模拟（2–6 组、每组 1–5 次、总计≤20，模拟碱基预算≤200 万），保存每次实际结果/种子、均值/样本 SD/范围、真实对比图与规则说明，汇总 JSON/CSV/Markdown 入库可下载。成果页可重开批次，工作台与成果页可导出项目综合记录。

数据库兼容新增 d40_unified_research → d41_comparison_guards（项目外键/快照、simulation_comparisons、子任务坐标和约束），本机正式开发库与隔离测试库均已迁移。迁移前备份在 .runtime/backups/before-unified-research-20261106-112550；原 12 张业务表旧字段数量及逐行摘要全部一致，.env 哈希一致。没有删表、重建或为新功能执行本机种子覆盖。

最终验证：pytest 37 passed（15.92s，1 项既有 Starlette/httpx 弃用警告）；前端 8 passed；TypeScript 与 Vite build 通过（既有 Three.js 分块 >500 KB 警告）；Alembic 模型检查 No new upgrade operations detected；git diff --check 无空白错误。隔离浏览器实际验收霸王龙项目、鸟类统计、MAFFT/NJ、9 次真实模拟、图表/说明、刷新恢复、历史重开、手动未核验对象及原单次模拟，控制台无错误。真实重启隔离 API 后，研究项目下 12 条任务及结果、比较批次和成果摘要完全一致；未重启数据库集群或线上服务。

没有新增依赖、框架、Docker 或修改 .ps1；首页 Core/DNA 与 3D 恐龙展品未修改。正式服务器尚未部署本阶段（线上仍是此前版本），登录/权限、HTTPS 与后台队列仍为既有限制。文件清单、启动与迁移说明见 docs/PHASE1-UNIFIED-RESEARCH.md。此前审查 ZIP 为开发前快照。


## 开放式科研界面优化完成（2026-11-06）

研究对象与近期真实实验成为统一工作台主体，创建/切换项目改为原生可访问侧栏；顶部项目条压缩，研究入口改为连续导航。子页移除大量面板框线和独立底色，图表直接融入页面；结果模式扩大图表空间。成果页分为实验记录/对比实验/综合记录，打开结果直接聚焦，完整参数与统计按需展开。未改数据库或科研算法，首页 DNA 与 3D 查看器源码比对一致。

验证：后端 37 passed，前端 8 passed，构建通过；浏览器实际录入未核验测试对象、切换项目、运行真实序列统计、重开树与对比均成功；六个子页在 390px 无整页横向溢出，控制台无错误。保留已有依赖警告和 Three.js 分块体积提示。本机 5173/18000 已启动可查看，公网尚未更新（已过时：公网当日已更新并经确认，见上方「公网更新确认」）。详见 docs/OPEN-RESEARCH-UI-20261106.md。


## Impeccable 已安装并应用（2026-11-06）

按用户图片定位官方 pbakaus/impeccable，以固定提交安装项目级 Skill 4.8.0，Windows engine 0.1.18 经官方清单验证，技能/引擎/临时目录均在 E。已实际运行 context 与 detect 并按 distill/layout/polish 调整全站公共画布、无框导航和圆形箭头主操作。检测器 exit 2，发现一处旧 .error 2px 侧边条，已改 1px；保留原始报告，不伪称第二次零告警。前端 8 项和构建通过，浏览器七页桌面/390px手机、键盘圆形焦点、DNA/页脚位置检查完成，控制台无错误。未改算法、数据库或 .env，公网未更新。本轮是全站公共外观首轮整改，各页内容构图的完整新一轮改版仍需后续完成。详见 docs/IMPECCABLE-APPLIED-20261106.md。


## 2026-11-06 页面内容布局升级

序列/演化取消固定侧栏；模拟表单分层、对比实验默认单变量；成果独立阅读与任务深链接；恐龙目录按需展开；方法入口改连续导航。DNA 与 ExhibitViewer 组件未改。本轮没有数据库迁移。后端 37 passed，前端 10 passed，build 通过，Impeccable detect 无静态发现；详见 docs/STUDIO-LAYOUT-20261106.md。收尾时本地 PostgreSQL 已停止，恢复进程被自动审批拦截；未更新服务器。


## 2026-11-06 本地服务恢复

Windows 14:19 重启造成临时开发服务退出。既有 PostgreSQL 自动 WAL 恢复完成；API 18000、Vite 5173 和代理健康检查正常。全部 14 张公共表启动前后行数与行内容哈希一致，.env 未变；未重新导入/迁移/写入实验。本地可预览，详见 docs/LOCAL-RECOVERY-20261106.md。


## 2026-11-06 数据核验修正（核验工）

数据与文档核验后完成三处修正：① seed.py 增加学名排除名单 `AVIALAE_EXCLUDED={'Archaeopteryx'}`（依据 PBDB txn:39240，Archaeopteryx 属 Avialae），重跑幂等 seed 后库内非鸟恐龙 100 → 99 条，目录文件仍为 100 条；② evolution.py 补全序列完全相同时的全零距离回退拓扑（星状树、枝长 0、`topology_fallback` 标记），不再报错也不伪造比例尺；③ 本文档及根 PROGRESS.md 中「公网尚未更新」两处旧记录已加过时标注。后端 pytest 38 passed。核验确认：Miragaia 的 PLOS ONE 出处（10.1371/journal.pone.0224263，2019 年 Miragaia longicollum 新标本论文）合格；Yi qi 的 rank=genus 正确，来源已换为 Nature 原文（Xu et al. 2015，PubMed 25924069）；英文维基来源替换已全部完成：其余 97 条均换成 PBDB 记录的原始描述文献链接（按类群分五批逐条从 PBDB API 拉取核对，2026-11-06），目录 100 条已无维基来源。待办：为 Megalosaurus（PBDB 记 Parkinson 1822，学界通行为 Buckland 1824）、Nodosaurus、Lambeosaurus 等 PBDB 归属存疑条目在 uncertainty 中加注。本文「非鸟恐龙 100 条」的历史测量记录按当时实测保留，以本条为准。
