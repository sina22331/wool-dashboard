# 🧶 羊毛监控看板

轻量看板：展示 Cloudflare Worker「羊毛监控 API」的状态、监控源与关键词，并提供手动检查 / 测试推送等管理操作。

- 数据源：`https://wool-monitor.jrcrah5h.workers.dev`（Worker 已上线，Telegram 机器人 @myTetris20261bot 的 webhook 就挂在它上面）
- 部署目标：**orkestr.eu 免费 Starter 档**（1 个项目、约 0.5 vCPU / 1GB 内存、闲置 30 分钟休眠、冷启动约 3 秒）
- 技术栈：Node 20 + Express（仅此一个依赖），无数据库、无构建步骤

## 功能（v1）

- 状态卡片：监控源数量、正向/反向关键词数、历史条数、今日推送数（从 Worker `/status` 的 data 字符串解析，`/list` 数组作兜底）
- 监控源列表 + 添加 / 删除；关键词列表 + 添加（正向/反向）/ 删除
- 手动检查（POST `/check`）、测试推送（POST `/test`），操作结果用 toast 提示
- 每 60 秒自动刷新状态；显示最后更新时间与 Worker 地址
- Telegram webhook 状态卡（仅在设置了 `TELEGRAM_BOT_TOKEN` 时显示待处理更新数与 webhook 地址）

**v1 没有历史记录功能**：Worker 没有提供历史/最近条目接口，本看板不编造该接口。历史记录是 v2 选项（orkestr Postgres 插件 + 定期拉取写入）。

## 本地运行

```bash
npm install
PORT=3000 node server.js
# 打开 http://localhost:3000
```

可选环境变量（本地可用 `.env`，不要提交进 git；见 `.gitignore`）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `WORKER_URL` | `https://wool-monitor.jrcrah5h.workers.dev` | Worker 地址 |
| `PORT` | `3000` | 监听端口 |
| `DASHBOARD_PASSWORD` | （空） | 见下文鉴权说明 |
| `TELEGRAM_BOT_TOKEN` | （空） | 可选，仅用于查询 webhook 状态；**绝不把 token 写进代码或仓库** |

## 鉴权规则

- 设置了 `DASHBOARD_PASSWORD`：全部路由走 HTTP Basic Auth，用户名 `admin`，密码即该变量。**部署时务必设置。**
- 没设置：GET（查看状态/列表）开放；POST 管理操作（检查、测试、增删源与关键词）一律返回 401 并提示去设置密码。

## 部署到 orkestr（免费 Starter）

1. **建 GitHub 仓库**：把本目录推到一个新的 GitHub 仓库（公开或私有均可，orkestr 连接时会授权）。
   ```bash
   git init && git add . && git commit -m "wool-dashboard v1"
   git remote add origin https://github.com/<你的用户名>/wool-dashboard.git
   git push -u origin main
   ```
   注意：不要提交 `node_modules/`、`.env`（已在 `.gitignore` 里），更不要提交任何 Telegram token。
2. **orkestr 建项目**：登录 https://orkestr.eu/ → New Project → 连接上面那个 GitHub 仓库。orkestr 会自动识别 Node 项目并生成 Dockerfile；Node 项目监听端口默认 3000，若部署失败检查环境变量。
3. **设环境变量**（orkestr 项目 → Environment）：
   - `WORKER_URL` = `https://wool-monitor.jrcrah5h.workers.dev`
   - `PORT` = `3000`
   - `DASHBOARD_PASSWORD` = 自己设一个强密码（看板登录用，用户名 `admin`）
   - `TELEGRAM_BOT_TOKEN` = （可选）机器人的 token，只用来显示 webhook 状态；不填则不显示该卡片
4. **部署**：点 Deploy，等状态 Live，访问分配的 `xxx.orkestr.run` 域名即可。免费档闲置 30 分钟会休眠，首次访问约 3 秒冷启动，属正常现象。
5. **自定义域名**（可选）：orkestr Starter 支持自定义域名 + 自动 SSL，在项目域名设置里添加即可。

## 接口（本站代理，避免浏览器跨域）

| 方法 | 路径 | 转发到 Worker |
| --- | --- | --- |
| GET | `/api/status` | `GET /status` |
| GET | `/api/list` | `GET /list` |
| POST | `/api/check` | `POST /check`（空 JSON） |
| POST | `/api/test` | `POST /test` |
| POST | `/api/source/add` | `POST /source/add` `{"url","name"}` |
| POST | `/api/source/remove` | `POST /source/remove` `{"url"}` |
| POST | `/api/keyword/add` | `POST /keyword/add` `{"keyword","positive":true/false}` |
| POST | `/api/keyword/remove` | `POST /keyword/remove` `{"id":1}` |
| GET | `/api/telegram-webhook` | Telegram `getWebhookInfo`，只返回 `url` 与 `pending_update_count`，**永不返回 token** |
| GET | `/health` | 本站健康检查 |
