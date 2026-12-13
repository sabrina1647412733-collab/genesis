<div align="center">

# GENESIS

**可复现分子演化 · 生物统计 · 古生物档案平台**

![Python](https://img.shields.io/badge/Python-3.12+-3776AB?style=flat-square)
![真实序列](https://img.shields.io/badge/真实序列-NCBI核验-green?style=flat-square) ![化石档案](https://img.shields.io/badge/化石档案-99条-brown?style=flat-square) ![科研诚信](https://img.shields.io/badge/科研诚信-触发器护栏-red?style=flat-square)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-336791?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

> 真实序列比对、系统发育推断与古生物档案，科研诚信护栏贯穿全链路。

[🌐 在线演示](http://47.114.60.34:8000)

</div>

---

## ✨ 特色

- 🧬 **真实分子计算**：MAFFT 多序列比对 + p-distance/JC69/K2P + NJ 构树 + Bootstrap
- 🛡️ **科研诚信护栏**：数据库触发器区分真实数据、模型推断与教学模拟，绝不虚构
- 🦴 **古生物档案**：99 条去维基化化石档案
- 📊 **生物统计工作台**：ORF/NUMTs 翻译质控、古 DNA 损伤模拟
- 🔗 **全链路溯源**：序列保留登录号、版本号与 SHA256 哈希

## 🛠 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19 + TypeScript 5.9 |
| 后端 | Python 3.12 |
| 数据库 | PostgreSQL 17 |
| 算法 | MAFFT / NJ / Bootstrap |

---

# GENESIS — 可复现分子演化、生物统计与古生物档案生物计算平台

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](https://www.python.org/)
[![React 19 + TypeScript](https://img.shields.io/badge/React-19%20%2B%20TS%205.9-61DAFB.svg)](https://react.dev/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791.svg)](https://www.postgresql.org/)

**GENESIS** 是一个面向教学与科研的可复现全栈生物计算平台，围绕**「真实分子计算 + 数据库级科研诚信护栏 + 全链路实验溯源」**构建。项目整合了真实的多序列比对与系统发育推断（MAFFT + p-distance / JC69 / K2P + 外群定根 NJ + Bootstrap）、脊椎动物线粒体 ORF/NUMTs 翻译质控（NCBI Table 2）、古 DNA 损伤教学模拟、生物统计工作台以及 99 条去维基化的古生物化石档案。

> **作者**：小千（福州大学软件工程）  
> **GitHub 开源仓库**：`https://github.com/sabrina1647412733-collab/genesis`  
> **在线演示（课程演示节点）**：`http://47.114.60.34:8000`（公开可浏览，执行计算需登录）

---

## 一、核心设计原则（科研诚信红线）

GENESIS 从数据库触发器到前端 UI 严格区分三类科学证据，绝不虚构任何生物数据：

1. **真实参考序列（`REAL_DATA`）**：内置 5 条经核验的 NCBI RefSeq 现代鸟类线粒体 *COX1* 序列（保留登录号、版本号、获取时间与 SHA256 哈希）。
2. **模型推断（`MODEL_INFERENCE`）**：所有序列比对、遗传距离校正、NJ 构树与列重抽样 Bootstrap 均在后端运行真实算法；序列饱和时显式报错，绝不截断或伪造分支长度。
3. **教学模拟（`SIMULATION`）与化石形态（`NO_VERIFIED_DNA`）**：PostgreSQL `CHECK` 约束与触发器（`b20_science_guards`）在数据库层强制禁止给非鸟恐龙关联真实 DNA 序列；古 DNA 片段化与端部损伤重建明确标注为已知坐标教学模拟，不宣称复原恐龙 DNA。

---

## 二、五大正交功能模块

| 顶栏入口 | 核心能力 | 关键算法与数据源 |
|---|---|---|
| **总览** | 实时 Three.js 双螺旋交互、化石展品预览、现代鸟类 *COX1* 碱基条码与 100 bp 分段 GC 分布 | Three.js 0.180、NCBI RefSeq *COX1* |
| **恐龙档案馆** | 99 条非鸟恐龙档案（7 类群、6 地质时期），按「博物馆精校照 → GBIF 标本影像 → 类群线稿」有图优先展示，支持霸王龙 3D 骨架展品 | PBDB 原始文献溯源、CC 授权博物馆与 GBIF 影像 |
| **分子实验** | 页内 3 档切换：**序列统计**（碱基组成 + 线粒体 Table 2 ORF/NUMTs 质控）、**比对与演化**（MAFFT + `p-distance`/`JC69`/`K2P` + 外群定根 + 200× Bootstrap）、**损伤模拟**（单次与多条件重复对照） | MAFFT 7.526、Biopython、NumPy、自定义 SVG/PNG 出版级图表 |
| **统计分析** | CSV 样本表上传与校验，提供描述性统计（学术三线表 Table 1 + SMD）、组间比较（含 Shapiro-Wilk/Levene 前提检验）、多指标 FDR 校正、逻辑回归 OR 森林图、KM/Cox 生存分析、相关性矩阵与 ROC/AUC | SciPy、Statsmodels、Lifelines |
| **研究档案** | 统一项目管理（新建/切换项目、手动未核验对象录入）、历史实验记录检索、对比实验汇总与完整实验归档 ZIP 导出（含输入 FASTA、成果图与逐文件 SHA256 `manifest.json`） | PostgreSQL 17、UUID 内容寻址存储 |

---

## 三、技术架构

```text
┌────────────────────────────────────────────────────────────────────┐
│  Frontend: React 19 + TypeScript 5.9 (0 explicit any) + Vite 7     │
│  - Apple HIG 暗夜仪器 / 白昼图录双主题 · 3 层精简 CSS (src/styles/) │
│  - Three.js 按需分包 · SVG/PNG 科学图表 · 11 项前端单元测试          │
└───────────────────────────────┬────────────────────────────────────┘
                                │ REST API (/api/*)
┌───────────────────────────────▼────────────────────────────────────┐
│  Backend: FastAPI + SQLAlchemy 2 + Alembic + Biopython + MAFFT     │
│  - analysis.py : FASTA 校验、GC 统计、NCBI Table 2 线粒体 ORF 质控   │
│  - evolution.py: MAFFT 比对、p-distance/JC69/K2P、外群定根、Bootstrap│
│  - simulation.py: 随机片段化、端部损伤与已知位置多数共识教学模拟      │
│  - stats.py    : Table 1/SMD/FDR/OR/KM-Cox/Correlation/ROC          │
└───────────────────────────────┬────────────────────────────────────┘
                                │
┌───────────────────────────────▼────────────────────────────────────┐
│  Persistence: PostgreSQL 17 (14 业务表 + b20 科研诚信触发器)         │
│  + 本地 UUID 哈希校验文件仓 + pg_dump 备份恢复验证脚本               │
└────────────────────────────────────────────────────────────────────┘
```

---

## 四、快速开始（本地一键运行）

### 环境要求
- Python 3.12+、Node.js 20+、PostgreSQL 17、MAFFT 7.526

### Windows 一键启动
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1
```
启动后访问 `http://127.0.0.1:5173`（后端健康检查：`http://127.0.0.1:18000/api/health`）。

### 手动安装与启动（通用）
```bash
# 1. 配置环境变量
cp .env.example .env

# 2. 后端依赖与数据库迁移
python -m venv .venv
.venv/Scripts/pip install -r backend/requirements.txt
.venv/Scripts/python -m alembic -c backend/alembic.ini upgrade head
.venv/Scripts/python -m app.seed

# 3. 启动后端与前端
.venv/Scripts/uvicorn app.main:app --app-dir backend --port 18000
npm --prefix frontend install && npm --prefix frontend run dev
```

---

## 五、测试与论文结果复现

### 运行自动化测试
```powershell
# 后端单元测试（含 K2P/JC69 饱和校验、外群定根、Table 2 ORF 质控与数据库触发器测试）
.\.venv\Scripts\python.exe -m pytest -q --tb=short

# 前端构建、格式检查与单元测试
npm --prefix frontend run format:check
npm --prefix frontend run build
npm --prefix frontend test
```

### 论文核心实验复现（5 条现代鸟类 *COX1*）
1. 进入 **分子实验 → 序列统计**，点击「加载鸟类 COX1 ↗」并运行统计：5 条序列均命中 `+1` 线粒体读码框（515–516 aa），内部终止密码子均为 `0`（排除 NUMTs）。
2. 切换至 **比对与演化**，分别选择 `p-distance`、`JC69` 与 `K2P` 模型，外群选择 `NC_002785.1_Struthio_camelus_COX1`（鸵鸟）运行：
   - `p-distance`：`0.1279–0.1789`（均值 `0.1687`），Bootstrap `66% / 100%`
   - `JC69`：`0.1402–0.2044`（均值 `0.1914`，增幅 `+13.5%`），Bootstrap `66% / 100%`
   - `K2P`：`0.1408–0.2059`（均值 `0.1926`，增幅 `+14.2%`，平均 `Ts/Tv = 1.073`），Bootstrap `64% / 100%`

---

## 六、开源协议与文档导航

- 代码采用 [MIT License](./LICENSE) 开源；恐龙博物馆照片与 GBIF 标本影像保留原 CC0 / CC BY / CC BY-SA 署名授权（详见 `frontend/public/media/CREDITS.md`）。
- 详细文档：[数据库说明](docs/DATABASE.md) · [科学方法说明](docs/SCIENCE_METHODS.md) · [使用指南](docs/USAGE.md) · [部署说明](docs/DEPLOY-20261108.md)
