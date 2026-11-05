# 自有 Linux 服务器部署

本机已经完成真实 Windows PostgreSQL 迁移与业务验收。Docker 不在本机可用环境中，未执行 Docker 镜像构建或服务器部署。

1. 将源码放入服务器用户可写的新目录，保留 data 样本与原始 GenBank。不要上传 Windows .venv、node_modules、.env 或 .runtime。
2. 复制 .env.example 为 .env，自行生成两个不同的随机密码，填写 POSTGRES_PASSWORD 与 POSTGRES_ADMIN_PASSWORD。不要公开 .env。
3. 执行 `docker compose up -d --build`。启动顺序：PostgreSQL 健康→文件 Volume 初始化→Alembic 与种子导入→API 健康→Nginx 前端。
4. 执行 `docker compose ps`，并检查 `curl http://127.0.0.1:8080/api/health`。
5. 先通过 SSH 转发预览，之后根据实际域名和服务器已有代理配置 HTTPS 与个人访问认证。数据库不发布端口，网站只绑定服务器回环地址 8080。尚未实现用户账户，不能未经认证公开科研记录接口。

PostgreSQL 管理员仅用于初始化；应用使用独立非超级用户。数据库密码不硬编码。两个命名卷分别保存数据库与科研文件；storage-init 仅初始化本项目新建文件卷的所有权，不修改用户宿主机磁盘权限。

修改已有数据库的角色密码需要执行实际 ALTER ROLE，单纯修改 .env 不会更改持久卷中的密码。不得为重置密码而删除数据卷。

容器备份示例（Linux shell）：

```sh
mkdir -p backups
# 数据库快照，使用容器内本地连接，不把密码写在命令中。
docker compose exec -T db sh -c 'pg_dump -U postgres -Fc "$POSTGRES_DB"' > backups/database.dump
# 文件卷需要单独归档，可从 api 容器复制 /storage 至备份位置。
docker compose cp api:/storage backups/storage
```

恢复使用新数据库和新文件卷，先验证校验和、迁移版本、任务结果、Newick 及文件下载，再切换流量。具体备份恢复脚本和 API 说明见 DATABASE.md。配置、资源限额与健康检查已提供，但 Linux 容器实际验收和公网部署仍需在你的服务器完成。
