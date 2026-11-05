# GENESIS 交接说明（DSH → Codex）

**交接日期**：2026-11-06
**项目位置**：`E:\AI-Platform\Projects\genesis`（注意：`C:\Users\Sabrina\Documents\ChatGPT\生物信息学` 是空目录，历史遗留，不要用它）
**本地分支**：`master`，最新提交 `a1f6bcd`

---

## 0. 一句话现状

GENESIS 是「恐龙基因与演化研究」的科研 Web 平台：React+TS+Three.js 前端、FastAPI+MAFFT 后端、PostgreSQL 17 持久化。本轮由 DSH 接手完成 8 阶段改造（100 条恐龙档案、三栏档案馆、实验室与演化结果重构、可视化与文档），并新增 Windows Server 部署脚本；**服务器部署正在收尾，尚未确认全部跑通**。

---

## 1. 接手后 60 秒验证（在本机）

```powershell
cd E:/AI-Platform/Projects/genesis
git log --oneline -5
& ./.venv/Scripts/python.exe -m pytest -q          # 期望：29 passed
& G:/npm.cmd --prefix frontend run build           # 期望：built in ...
```

本地开发（含 PostgreSQL 15432、API 18000、Vite 5173）：

```powershell
& E:/AI-Platform/Projects/genesis/scripts/start-dev.ps1
```

---

## 2. 代码与数据现状

| 项 | 状态 |
|---|---|
| 后端测试 | 29 项通过（含新增 `backend/tests/test_catalog.py`） |
| 前端测试 | 3 项通过（`frontend/tests/tree-layout.test.mjs`） |
| 恐龙档案 | `data/catalog/dinosaurs.json`：100 条、100 个属；兽脚类 30 / 蜥脚形类 20 / 鸟脚类 18 / 角龙类 12 / 甲龙类 8 / 剑龙类 6 / 肿头龙类 6；属级 53 + 种级 47 |
| 数据库迁移 | `c30_catalog_fields`（新增 `taxon_rank`/`clade`/`description`/`image_status`/`uncertainty`） |
| 幂等导入 | `python -m app.seed` 连跑两次仍是 100 条 |
| 真实科学数据 | 仅 5 条鸟类 COX1（NCBI RefSeq），保留 accession/版本/获取时间/哈希 |
| 科研红线 | 非鸟恐龙一律 `dna_evidence=NO_VERIFIED_DNA`，数据库触发器禁止挂真实 DNA |

**本轮提交记录**（从旧到新）：

```
4e4f826 baseline snapshot（DSH 接手时的基线）
e8ca6fb ErrorBoundary + 页面元信息 + /api/species N+1 修复
c6b622f 恢复 DNA 自转（用户要求）
95475d2 DNA 放大与「自转不左右晃」第一版
c2962e1 DNA 默认斜置 + 自转绕自身轴（最终版）
049a7e5 100 条恐龙档案 + 三栏档案馆 + 迁移 c30
a6733f8 实验室/演化结果/重建/成果页重构
6edb664 档案契约测试 + docs/USAGE.md + 移动端布局
55211bb 子页面头部与首页对齐
b4b6eeb 去 AI 味的样式收敛
5b38603 Linux Docker 部署脚本（国内镜像加速）
ddb40e2 Windows Server 原生部署路径（FastAPI 单端口托管前端）
c94848f 去 here-string（PS 5.1 语法）
a1f6bcd 脚本加 UTF-8 BOM（PS 5.1 编码）
```

---

## 3. 服务器与部署现状（重要）

用户服务器（阿里云 ECS，**Windows Server 2022 Datacenter**）：

| 项 | 值 |
|---|---|
| 实例 | `i-bp1evh6gh5txz81rofzd`，cn-hangzhou |
| 公网 IP | `47.114.60.34`（以控制台为准） |
| 规格 | 2 vCPU / **1.9 GB 内存** / C 盘剩余 18 GB |
| 已装 | PostgreSQL 17（服务运行，5432）、Python 3.13、IIS（占用 80） |
| 安全组 | `sg-bp1evh6gh5txz81kw4rk`，正在添加 TCP 8000 入方向规则 |
| 项目目录 | `C:\genesis`（从 41 MB 部署包解压） |

**部署方式**：不使用 Docker（Windows Server 不适合），改为单端口方案——`FastAPI` 在 8000 端口同时提供 `/api` 与 `frontend/dist` 静态页面（`GENESIS_FRONTEND_DIST` 开关，见 `backend/app/main.py` 末尾）。开机自启用任务计划程序 `GENESIS API`。

**部署脚本**：`scripts/deploy-windows.ps1`
流程：检测 Python/PostgreSQL → 建 `genesis` 角色与库（交互输入 postgres 密码）→ 生成 `.env` → venv + pip（清华源）→ `alembic upgrade head` + `app.seed` → 生成 `run-api.cmd` → 注册计划任务 → 防火墙放行 8000 → 健康检查。

**更新脚本**：`scripts/update-windows.ps1`（pg_dump 备份 → 停任务 → 装依赖 → 迁移/导入 → 重启 → 健康检查）。

**⛔ 未知/待确认（Codex 接手第一件事）**：
1. 部署脚本是否已完整跑完，最后是否打印出 `{"status":"ok",...}`。
2. 安全组 8000 规则是否已提交。
3. `http://47.114.60.34:8000/api/health` 外网是否可访问。

服务器上验证命令：

```powershell
Get-ScheduledTask -TaskName 'GENESIS API' | Select-Object State
Invoke-WebRequest http://127.0.0.1:8000/api/health -UseBasicParsing | Select-Object -Expand Content
Get-Content C:\genesis\.env    # 确认 POSTGRES_* 与 GENESIS_FRONTEND_DIST
```

---

## 4. 下一步任务（按优先级）

### P0 部署收尾（必须先做）
- [ ] 确认部署脚本完成、健康检查通过
- [ ] 安全组放行 TCP 8000（当前方案：直连 8000）
- [ ] 外网访问验收：首页 DNA 正常、档案馆 100 条、实验室能跑统计、演化能出树
- [ ] 把 8000 换成 80：两种方案，IIS 反代（需装 URL Rewrite + ARR）或停 IIS 让 uvicorn 用 80；二选一，需和用户确认
- [ ] HTTPS + 域名（可选；用户暂未给域名）
- [ ] 安全提示：目前无登录认证，公网开放等于公开研究记录接口

### P1 视觉改版（用户尚未拍板）
用户认为「首页做得好，其他页面差一截」，要求先看参考图再决定。参考图已生成（**未提交，在本机临时目录**）：

```
E:\AI-Platform\Projects\genesis\.runtime\tmp\
  mock-a2.png    档案馆 · 有照片状态（左 KPI 栏 + 大图展陈 + 密集目录）
  mock-b2.png    档案馆 · 无照片状态（类群线稿占位）
  mock2-lab.png  基因实验室
  mock2-evo.png  演化研究（树为主体 + 三个切换视图）
  mock2-recon.png 虚拟重建
  mock3-results.png 研究成果
```

实现方向：把首页的「密度 / 焦点 / 卡片框 / 三种字体角色（Rajdhani 数字 + Georgia 斜体学名 + Consolas 编号）」搬到子页面。**动手前先确认用户选择哪一版**，参考图里无图占位是临时草稿，需重绘。

### P2 数据来源升级
100 条档案的 `source_url` 有 98 条是英文维基百科。正式引用前应换成博物馆/论文原始出处。注意：**本机与国内网络直连维基/Commons 不通**（PBDB 可访问）。若服务器/本机有代理再处理。

### P3 可选增强
- 任务队列与多用户账户（目前单进程单用户、无认证）
- `/api/species` 分页与全文检索优化
- 视觉一致性（首页 DNA 与档案馆配色/字距统一）

---

## 5. 关键文件速查

```
backend/app/main.py          FastAPI 入口；末尾按 GENESIS_FRONTEND_DIST 托管 SPA
backend/app/api.py           /api/species（clade/region/rank 筛选）、/api/species/facets
backend/app/seed.py          幂等导入：FOSSILS + COX1 缓存 + seed_catalogue
backend/app/models.py        Species 含 taxon_rank/clade/description/image_status/uncertainty
backend/migrations/versions/c30_catalog_fields.py
data/catalog/dinosaurs.json  100 条档案（唯一数据源）
scripts/deploy-windows.ps1   首次部署（UTF-8 BOM，PS 5.1 兼容）
scripts/update-windows.ps1   服务器更新
scripts/start-dev.ps1        本地开发一键启动
docs/USAGE.md                使用说明
docs/DEPLOYMENT.md           Linux/Docker 部署（当前服务器不适用）
docs/screenshots/            本轮验收截图
```

## 6. 已知坑（踩过的）

1. **PowerShell 5.1 + UTF-8**：`.ps1` 必须带 BOM，否则中文吞掉引号导致「字符串缺少终止符」。已修，改动脚本时保持 BOM。
2. **here-string**：PS 5.1 不允许 `"@` 后面跟 `-ForegroundColor`，脚本已改成普通 Write-Host。
3. **1.9 GB 内存**：不要在服务器上跑前端构建（npm ci 会 OOM），用本机打包好 `frontend/dist` 上传。
4. **IIS 占 80**：当前用 8000；改 80 前必须处理 IIS。
5. **Windows 装不了 Docker Desktop**：不要再引导用户装 Docker。
6. **维基/Commons 被墙**：`web_fetch` 与 curl 均不可达；PBDB 可用。
7. **`.env` 不进 git**：密码只在服务器；改 `.env` 不会改已建数据库的密码，需 `ALTER ROLE`。
8. **`.runtime/` 与 `dist/` 被 gitignore**：参考图、截图如果不拷进 `docs/` 会丢。

## 7. 禁止事项

- 不要虚构恐龙 DNA、测序结果、文献数据；非鸟恐龙一律保持 `NO_VERIFIED_DNA`。
- 不要删除或覆盖服务器 `.env`、`.venv`、`data/`、数据库。
- 不要为「让页面好看」伪造统计数字或图表数据。
- 不要在没有备份的情况下改数据库结构（先 `pg_dump`）。
- 不要把服务器密码/私钥写进仓库或对话。

## 8. 交付材料

| 文件 | 用途 |
|---|---|
| `E:\AI-Platform\genesis-windows-20261105.zip`（41 MB） | 完整部署包（含前端 dist、MAFFT Windows 版） |
| `E:\AI-Platform\genesis-scripts-fix.zip`（5.6 KB） | 仅两个 PowerShell 脚本的补丁（带 BOM） |
| `E:\AI-Platform\genesis-deploy-20261105.tar.gz`（14 MB） | 旧 Linux 包，已作废 |
| 仓库 `docs/screenshots/` | 本轮验收截图（档案馆三栏、演化三视图、实验室、成果页、DNA） |
| 仓库 `.runtime/tmp/mock*.png` | 改版参考图（未提交，需先转存 `docs/design/`） |

---

## 9. 建议给 Codex 的开场白（可直接粘贴）

> 接手 E:\AI-Platform\Projects\genesis（GENESIS 科研平台）。先读 `docs/HANDOFF-CODEX-20261106.md` 和 `docs/USAGE.md`，再跑 `pytest -q`（应 29 passed）确认基线。
> 第一优先级是服务器部署收尾：服务器是阿里云 Windows Server 2022（`47.114.60.34`，2 核 1.9G），项目在 `C:\genesis`，用 `scripts/deploy-windows.ps1` 部署、`update-windows.ps1` 更新，单端口 8000 由 uvicorn 同时托管 API 和前端。先确认健康检查、安全组和外网访问。
> 不要动科研数据与 `.env`；不要引入 Docker；改 `.ps1` 必须保存为 UTF-8 with BOM。
> 部署确认后再和用户确认视觉改版方向（参考图在 `.runtime/tmp/mock*.png`），确认后再动前端。
