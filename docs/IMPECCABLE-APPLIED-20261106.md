# Impeccable 安装与首次应用（2026-11-06）

## 来源及安装

- 官方仓库：https://github.com/pbakaus/impeccable ，作者 Paul Bakaus。
- 固定源码提交：c3bb418ee38ee49a6b999b7752c1368f3123a2bd。
- Skill 4.8.0，Windows engine 0.1.18。两者是独立版本号。
- 使用 Codex skill-installer 的 git sparse checkout 安装到项目 .agents/skills/impeccable。包含官方 LICENSE。
- 引擎先由官方 launcher 下载到 E:/AI-Platform/toolchain/impeccable，按官方 engine-checksums.txt 验证；同时放置经验证的 E 盘项目内 sibling binary，供后续调用。
- Skill、下载临时目录及引擎均位于 E 盘。未安装 Node/Python 依赖或浏览器扩展，未修改全局 Codex 配置。
- 项目采用手动检测，未启用自动执行 hook。遥测已通过项目配置关闭。
- 打开 E:/AI-Platform/Projects/genesis 并重新加载 Codex 后，项目 Skill 可通过 $impeccable 使用。本轮已直接读取已安装 Skill 和 playbook 应用，无需等待自动发现。

## 实际使用

成功运行官方 context；读取 distill、layout、polish、operate 和 craft-floor。当前已有产品内容与明确视觉约束，采取针对现有网站的公共组件整改，不进行随机主题选择或替换品牌。

新增 PRODUCT.md / DESIGN.md 记录既有真实业务和用户确认的约束；它们不代表用户已验收新版外观。当前会话没有执行 critique 命令或声称完成双代理评分，没有向公网注入 overlay。

本轮已应用：

1. 七个路由共享连续的浏览器画布，移除外层卡片边界与导航分段底色。
2. 主操作统一为圆形箭头标记和文字；文字 hit area 约 50px 高，矩形边框和矩形底色均为零。
3. 次要操作保持文字形态，原生文件选择按钮也移除矩形外观。
4. 键盘 focus 使用文字下划线与圆形 2px 焦点环；禁用、hover、active 仍有可辨识状态。
5. 首页去掉若干独立底色和重复装饰条，保留真实统计、数据来源、DNA 模型及交互；把页脚移到放大的 DNA 下方，避免交叉。
6. 记录选择颜色、输入光标、数值对齐与滚动条的一致规则。

这是第一次按 Impeccable 落地的全站公共样式整改，不表示各页内容布局已经完成新一轮全面重构，也不表示已经达到参考图的主观相似度。

## 真实验证结果

- context：成功，非模拟执行。
- detect --json frontend/src：实际返回 exit 2，报告 1 项 side-tab warning，位于 workspace.css:2 的 .error 2px 侧边条。已改为 1px，保留错误文本和琥珀色状态。按当前流程未额外重复扫描，不宣称存在第二次零告警报告。原始 JSON 位于 .runtime/impeccable/detector.json。
- 前端测试：8 passed，0 failed。
- TypeScript / Vite build：通过，保留已有 Three.js 分块 >500 KB 的提示。
- 桌面实测：首页、工作台、基因实验室、演化、模拟、成果、档案七个路由均使用共享样式。首页/工作台/实验室/演化/模拟/档案的主按钮矩形 border=0、background=transparent、图标 border-radius=50%、hit area=50px；成果页没有强行添加不存在的主操作。
- 手机 390px 实测七页，未见整页横向溢出；文档高度随实际内容自然增长。
- 键盘实测演化运行按钮：BUTTON.primary 获焦，underline，圆形焦点 outline=2px，矩形 border=0。
- 桌面首页 DNA bottom≈812.94px，页脚 top≈850.19px，页脚位于 DNA 下方。
- 浏览器控制台错误 0；保留七页桌面及手机截图于 .runtime/impeccable/。
- 没有运行会写入本机科研库的实验。本轮没有修改数据库、.env 或科研算法；DNA.tsx、ExhibitViewer.tsx 与运行前备份一致。

## 文件

新增：.agents/skills/impeccable/、.impeccable/config.json、PRODUCT.md、DESIGN.md、frontend/src/interface.css、docs/IMPECCABLE-INSTALLATION.json、本说明。

修改：frontend/src/main.tsx（挂载共享样式与类名）、frontend/src/workspace.css（修复旧错误侧边条）、AGENTS.md（E 盘调用约束）、.gitignore、PROGRESS.md 和 docs/PROGRESS.md。

运行前源代码备份：.runtime/impeccable-before.zip。未上传公开网站、未推送仓库，公网服务器尚未更新。

## 后续调用

在项目目录先设置 TEMP/TMP=E:/AI-Platform/tmp、IMPECCABLE_HOME=E:/AI-Platform/toolchain/impeccable、DO_NOT_TRACK=1，再调用 .agents/skills/impeccable/scripts/impeccable.cmd。官方 context 每会话运行一次；细节遵循安装的 SKILL.md。引擎本地文件不进入源码提交或审查压缩包。
