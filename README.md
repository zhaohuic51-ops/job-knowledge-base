# 岗位知识库（Job Knowledge Base）

基于 Next.js + SQLite + LLM 的开源招聘岗位知识库：把 JD、会议转录等杂乱信息，整理成标准、完整、可维护、能直接交给招聘团队和 AI 使用的岗位知识图谱，并支持基于全部岗位最新版信息的 AI 对话。

本仓库是通用框架，不含任何公司数据。使用时每个团队自建账号、自配模型 Key，数据保存在自己的数据库里。

## 功能

- 新建岗位：输入岗位名 + 粘贴 JD / 会议转录，AI 多轮追问后生成六大章节图谱
- 岗位管理：岗位列表、搜索、部门分类、批量操作、回收站
- 岗位详情：六大章节编辑、待确认处理、版本管理、AI 润色
- 导出互通：HTML / Markdown / JSON 导出与 JSON 导入
- AI 对话：向量 + 实体检索、来源标注、服务端历史（最多 50 条）
- 账号系统：注册 / 登录 / 账号隔离 / 每账号独立 Key / 默认示例岗位

## 技术栈

- Next.js（App Router）+ TypeScript
- SQLite（better-sqlite3）
- LLM：对话 / 生成 / 润色走 DeepSeek（OpenAI 兼容协议），向量检索走豆包 embedding

## 快速开始

```bash
pnpm install
pnpm dev
```

启动本地服务后访问 [http://localhost:3000](http://localhost:3000)，注册账号后，在设置页配置模型 Key（DeepSeek）和向量 Key（豆包/火山方舟），即可新建岗位并开始使用。

## 测试与构建

```bash
pnpm test
pnpm lint
pnpm build
pnpm e2e
```

## 本地运行

```bash
pnpm install
pnpm dev
```

启动本地服务后访问 [http://localhost:3000](http://localhost:3000)。

## Docker 运行

```bash
docker compose up -d --build
```

启动容器后访问 [http://localhost:3000](http://localhost:3000)。数据保存在宿主机 `./data`，首次启动会自动补齐模板文件。生产环境务必通过环境变量设置 `APP_KEY_SECRET`（强随机值）；如果直接复用现有数据库，需要保持与原来一致的密钥，否则已加密的模型 Key 无法解密。

## License

MIT

## 备份与恢复

```bash
# 备份（默认保留最近 30 份）
bash scripts/backup-db.sh

# 恢复
bash scripts/restore-db.sh data/backups/job-map-20260830-120000.db
```

容器内执行：

```bash
docker exec job-knowledge-base sh -c "DB_PATH=/app/data/job-map.db BACKUP_DIR=/app/data/backups sh /app/scripts/backup-db.sh"
```

建议在服务器上用 cron 每天备份：

```bash
0 3 * * * cd /path/to/项目目录 && bash scripts/backup-db.sh >> data/backups/backup.log 2>&1
```

## 公网部署

1. 云服务器安装 Docker 与 Docker Compose。
2. 上传项目代码，在项目根目录执行 `docker compose up -d --build`。
3. 安装 Nginx，把 [deploy/nginx.conf](deploy/nginx.conf) 复制到 `/etc/nginx/sites-available/`，替换 `your-domain.com` 和证书路径后启用。
4. 用 certbot 申请 HTTPS 证书（或使用云厂商证书）。
5. 打开域名，在设置页配置 DeepSeek 与豆包/火山方舟 Key。

## 功能模块

- 账号系统：注册 / 登录 / 账号隔离 / 每账号独立 Key / 默认示例岗位
- 岗位列表：搜索、部门筛选、批量操作、回收站、岗位数上限 500
- 新建岗位：输入岗位名 + 粘贴 JD / 会议转录，AI 多轮追问后生成六大章节图谱
- 岗位详情：六大章节编辑、待确认处理、版本管理、AI 润色
- 导出互通：HTML / Markdown / JSON 导出与 JSON 导入
- AI 对话：基于全部岗位最新版信息检索问答，向量 + 实体检索，来源标注，历史最多 50 条（服务端保存，换设备可续）
- 设置页：模型 Key、连通性测试、用量统计；导出互通：JSON 导入 + 全量重建向量索引（版本保存 / 导入自动重建）

## 模型配置

本项目默认使用 DeepSeek 作为对话/生成/润色模型，豆包（火山方舟）作为向量检索模型：

- 对话/生成/润色模型：`deepseek-chat`
- 接口地址：`https://api.deepseek.com`
- 向量检索模型：`doubao-embedding-vision-251215`
- 向量接口地址：`https://ark.cn-beijing.volces.com/api/v3`

复制 `.env.example` 为 `.env.local`，填入火山方舟 API Key 后重启服务即可。也可以不写环境变量，直接在应用“设置”页保存模型密钥。

如果火山方舟控制台要求使用推理接入点，把 `DEFAULT_MODEL` 和 `EMBEDDING_MODEL` 改为对应的接入点 ID（`ep-...`）。

未配置 Key 时，AI 对话会自动退回全量速览检索；配置后使用向量检索，只把召回的最相关岗位完整内容发给模型。
