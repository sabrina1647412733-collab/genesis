# 2026-11-06 接手与公网检查

已阅读 HANDOFF-CODEX-20261106.md、USAGE.md 及项目 AGENTS.md；本次不修改前端、科研数据、正式数据库、.env 或部署脚本，不安装 Docker。

## 实测通过

- 本地 pytest：29 passed，耗时 16.95 秒；测试限定隔离的 genesis_test PostgreSQL 数据库，未连接线上数据库。1 条 Starlette/httpx 弃用警告。
- 前端测试：3 passed；TypeScript/Vite 构建通过。DNA 分包仍有超过 500 KB 的提示。
- 公网 http://47.114.60.34:8000/ 与 /api/health：HTTP 200。
- 健康检查返回 status=ok、version=0.3.0、database=postgresql、migration=c30_catalog_fields。
- 首页引用的 JS/CSS 均返回 200，SHA-256 与本地构建产物一致。
- /api/species?non_avian=true：100 条；/api/species/facets?non_avian=true：7 类，计数合计 100（兽脚 30、蜥脚形 20、鸟脚 18、角龙 12、甲龙 8、剑龙 6、肿头龙 6）。不加 non_avian 时总数 105，包含 5 种现代鸟类。
- /api/dataset：5 条真实鸟类序列，长度 1548、1551、1551、1551、1551 bp。
- /api/jobs?limit=1：空列表。未向线上提交新任务、上传或生成实验结果，避免写入正式科研数据。
- 浏览器成功读到线上首页 DOM（DNA 画布、来源信息与 GC 指标）；后续标签页会话丢失，尚未完成 DNA 动画/档案筛选的浏览器视觉验收。
- deploy-windows.ps1 与 update-windows.ps1 原文件均有 UTF-8 BOM，未改动。
- 用户提供服务器截图确认：GENESIS API 状态 Running；LastRunTime 为 2026/11/5 23:12:12，LastTaskResult=267009（0x41301，任务正在运行）。服务器本机健康检查同样返回 ok / postgresql / c30_catalog_fields。状态码依据：https://learn.microsoft.com/en-us/windows/win32/taskschd/task-scheduler-error-and-success-constants 。

## 尚不能宣称完成

- 当前网络可访问 TCP 8000，只证明访问链路有效；未登录阿里云控制台核对安全组来源范围、其他规则。
- 已通过用户截图核对 GENESIS API 计划任务正在运行；仍无服务器管理连接，未核对启动触发器、重启后的服务恢复、服务器日志、备份文件或恢复演练。
- 未在生产环境执行统计/MAFFT/NJ（本地测试通过不能替代服务器上算法环境的验收）。
- 当前是 HTTP IP:8000 地址；没有完成域名与 HTTPS，也未更改 IIS/80 端口。
- 交接及代码显示无登录认证；公开服务的写接口和研究记录访问控制需在正式多人使用前确定。

## 服务器上的只读检查（不输出 .env）

```powershell
Get-ScheduledTask -TaskName 'GENESIS API' | Select-Object TaskName,State
Get-ScheduledTaskInfo -TaskName 'GENESIS API' | Select-Object LastRunTime,LastTaskResult
Invoke-RestMethod http://127.0.0.1:8000/api/health
Get-Service '*postgres*' | Select-Object Name,Status,StartType
Get-ChildItem C:\genesis\backups -File -ErrorAction SilentlyContinue | Select-Object Name,Length,LastWriteTime
```

安全组可在阿里云控制台只读核对 TCP 8000 的来源范围。不要在聊天中提供密码、私钥或 .env 内容。

## 待用户确认的视觉建议（尚未实现）

已查看 docs/design/ 六张参考图。建议档案馆采用大图展陈与紧凑目录；无图处写“暂无可用图源”，不使用草图中的简笔占位。实验室以可读序列与统计结果为主，演化页以真实树图为主。提高小字字号、减少重复 KPI 与底部冗余分区，保留局部冷光和字体层级，不增加虚构科研指标。部署剩余检查后再请用户确认，确认前不动前端。


## 公网更新确认（2026-11-06）

用户已在 Windows Server 执行本轮更新。随后从公网实测：健康检查 ok / postgresql / c30_catalog_fields；20 个前端文件逐一下载并与发布清单比对 SHA256，20/20 一致；OpenAPI 确认 /api/jobs 新 q 参数已生效；非鸟恐龙 100 条、七类计数合计 100。浏览器已实际打开公网新版档案馆并成功显示 SUE 三维骨架。

本轮复核保持只读，未更改 .env、科研数据或提交线上实验。检查时线上无 reconstruction 记录，因此服务器实际模拟算法、MAFFT 与成果导出还待运行验收。远程备份文件完整性、开机恢复、登录权限与 HTTPS 仍未核验。

下一步：用户在网站用鸟类 COX1 完成统计、演化、默认损伤模拟并在研究成果重开/导出；再检查服务器备份目录和启动恢复，随后推进访问控制及域名 HTTPS。不得再将“公网尚未更新”当成当前状态；此前同日记录属于更新前历史。
