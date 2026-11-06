# 更新本轮科研展陈版本（仅在服务器操作）

本包为现有 C:\genesis 的增量更新，不是首次部署。不包含 .env、data、.venv、数据库或 toolchain。无需 Docker、Node 安装或服务器前端构建。

## 1. 传包并解压

把 GENESIS-visual-update-20261106.zip 传到服务器，解压到 **C:\genesis-release-20261106**。该目录内应直接有 frontend、backend、scripts、release-manifest.json，不能再多套一层同名文件夹。

不要将包直接覆盖到正在运行的 C:\genesis。接下来由更新脚本在备份后复制已核验的文件。

## 2. 在服务器管理员 PowerShell 执行

先安装更新器与备份助手（它们不会改变正在运行的程序）：

```powershell
Copy-Item -LiteralPath @('C:\genesis-release-20261106\scripts\update-windows.ps1','C:\genesis-release-20261106\scripts\server-release-backup.py') -Destination 'C:\genesis\scripts' -Force
```

再执行清单更新：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\genesis\scripts\update-windows.ps1 -ReleaseDirectory C:\genesis-release-20261106
```

更新器会：
1. 核验文件路径和 SHA256；拒绝覆盖 .env 或科研数据目录。
2. 检查运行中的实验；有任务运行时中止更新。
3. 停止 GENESIS API，并确认旧进程不再占用 8000。
4. 将 PostgreSQL、研究文件、将被替换的旧代码备份到 C:\genesis\backups\时间戳。
5. 只复制清单中的前端构建与两个后端模块。自动跳过安装依赖、数据库迁移和档案导入。
6. 启动 GENESIS API，等待 PostgreSQL 健康检查通过。

成功时应显示健康 JSON 和 Update complete。备份需要额外磁盘空间；如空间不足，备份失败会阻止复制应用代码并尝试恢复服务。

## 3. 验收

刷新 http://47.114.60.34:8000/ 。如浏览器保留旧资源，按 Ctrl+F5。

- 档案馆仍为 100 条，7 类计数正确；霸王龙可以打开 3D 骨架及头部近景。
- 无图档案显示“暂无可用图源”和对应类群线稿。
- 历史实验能重新打开；新模拟可以查看 3D 片段（旧模拟不凭空补造轨迹）。
- 健康检查仍应为 ok / postgresql / c30_catalog_fields。
- 在确认允许创建一次真实任务后，再做服务器统计、MAFFT/NJ 与模拟运行验收。

## 出错时

保留完整输出。更新器在文件替换后失败会尝试恢复此前存在的代码并启动服务；不会删除研究数据或自动恢复数据库。新增加的无引用静态资产/模块会保留。

不要为清空错误而重建数据库或删除 .env。数据库和研究文件快照分别为 database.dump、storage.tar.gz，checksums.json 保存其 SHA256。服务恢复与备份恢复都需要在服务器核验，不能只凭本地测试宣称成功。

## 素材许可

SUE 模型来自 Field Museum，CC BY-NC 4.0，仅限非商业使用。网页中保留作者与许可链接；若以后做商业服务，需重新确认模型授权。
