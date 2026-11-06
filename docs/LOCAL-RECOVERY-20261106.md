# 本地数据库与预览恢复 · 2026-11-06

## 原因与恢复

Windows System 事件：14:19:14，1074，RuntimeBroker.exe 代表当前用户发起重启（其他/计划外）；14:19:32 事件日志服务停止，14:20:00 再次启动。PostgreSQL 日志在 14:18:59 出现后端连接被关闭、一个后端进程退出并终止其他后端。停机与本次系统重启时间一致；现有开发服务是临时后台进程，没有开机自动启动配置。未发现本次检查范围内对应的应用崩溃事件，不能由此确定是谁发起了重启。

本次使用既有 PostgreSQL 17 数据目录 `.runtime/postgres` 启动，自动执行 WAL 恢复并于 19:44:26 报告 ready to accept connections。未使用 initdb、重建、数据导入、种子更新或迁移。没有操作机器上其他 PostgreSQL 集群。

随后在本机回环地址启动既有 uvicorn API（18000）和 Vite（5173）。未修改防火墙、安全组、服务器或开机自启。后台进程 ID 记录在 `.runtime/open-ui-dev-services.json`；日志为 `.runtime/recovery-api.log` 和 `.runtime/recovery-frontend.log`。

## 验证

- PostgreSQL：127.0.0.1:15432，迁移版本 d41_comparison_guards。
- API 与前端代理健康检查均为 HTTP 200 / status ok。
- 前端首页 HTTP 200；浏览器中 DNA、真实 COX1 数据、恐龙资料和原有最近实验均已加载；该浏览器检查未捕获 error 日志。
- 实际业务库含 105 条物种、6 条序列、14 个任务、7 条比对结果、7 棵树、2 次重建实验、58 份成果文件元数据、1 个研究项目。
- 启动 API 前后，对全部 14 张公共表（含关联表和迁移版本表）的行数及排序后的行内容 SHA-256 逐一比较，全部一致；.env 文件 SHA-256 一致。未写入测试记录、未执行 pytest，也未改动研究文件。
- 验证明细保存在 .runtime/recovery-validation.json；比较基线 .runtime/recovery-data-before.json，均为本地校验资料，不包含凭据。

## 使用

预览：http://127.0.0.1:5173/
健康检查：http://127.0.0.1:18000/api/health

本轮保持原有手动运行方式。下次 Windows 重启后仍需启动本地服务；本轮没有注册开机任务或系统服务。

本记录解除 STUDIO-LAYOUT-20261106.md 中“本地服务当前不可用”的历史阻塞。阿里云服务器未改动。
