# Agent 工作台与双 Worker 容器部署

[English](README.en.md) · [日本語](README.ja.md)

这套 Compose 将 Agent 工作台拆为 Web A、Runner API B 和两个 Worker C/D。每个 Worker 同时可执行一个 Codex 容器测试任务。任务通过专属 Rootless Podman 运行 `docker compose`，供 Codex 启动应用依赖并执行测试。

<a id="deployment"></a>

生产部署请将入口、API 与特权 Worker 分机运行，复制共享后端的实际连接配置。参见[多机部署与切换演练](../../../examples/deployment/ha/README.md)。

## 部署图

```mermaid
flowchart TB
    Browser["浏览器 · 对话、活动与 ACP 控件"]
    Model["外部 Responses 模型服务"]
    subgraph Host["Linux 宿主 · Docker Engine / Compose"]
        direction TB
        A["Docker A · web<br/>SvelteKit、IAM 登录、工作区反向代理"]
        B["Docker B · runner-api<br/>工作区 API、ACP 会话与任务入口、Tools 目录"]
        PG[("共享 RelDB · PostgreSQL 或 MySQL<br/>用户、工作区、队列、租约、事件、结果")]
        Shared[("共享 Redis · 正文片段、会话与限流<br/>Qdrant · 向量<br/>RustFS/S3 · 文件及产物")]
        subgraph W["Docker C / D · 两个独立的 Runner Worker"]
            direction TB
            R["每个 Worker · Runner executor + Rootless Podman"]
            Relay["每个 Worker · Rootless Podman 模型中继"]
            subgraph Task["每轮 · Rootless Podman 管理的 Codex 任务容器"]
                ACP["codex-acp → Codex CLI<br/>工作目录 /workspace"]
                CLI["Docker CLI + Compose 插件"]
                Podman["任务专属 Rootless Podman<br/>/tmp/hai-podman.sock"]
                Deps["任务内层容器 · 测试进程、PostgreSQL、Redis"]
                ACP -->|"执行 shell 命令"| CLI
                CLI -->|"Docker 兼容 HTTP API · Unix socket"| Podman
                Podman -->|"启动、连接、清理任务网络与容器"| Deps
            end
            R -->|"隔离环境、cgroup、专用 ext4 槽位"| Task
            R <-->|"ACP JSON-RPC · stdio"| ACP
            ACP -->|"HTTP Responses · 私有 hai-acp 网络"| Relay
        end
        Browser <-->|"同源 HTTPS / 本地 HTTP · POST、GET、SSE"| A
        A <-->|"内部 HTTP · 服务令牌 + IAM 会话 · 转发 SSE"| B
        A <--> PG
        B <-->|"提交、查询、写授权决定"| PG
        R <-->|"SQL 领取、续租、写回控制事件与结果"| PG
        A & B & R <--> Shared
    end
    Relay -->|"HTTPS Responses · 上游密钥"| Model
```

## 数据通信

```mermaid
sequenceDiagram
    participant U as 浏览器
    participant A as A Web
    participant B as B Runner API
    participant P as 共享 RelDB
    participant R as 共享 Redis Streams
    participant W as C 或 D Worker
    participant C as Codex ACP 容器
    participant T as 任务内层 Compose
    U->>A: POST /api/workspace · send + 轮次 UUID
    A->>B: 内部 HTTP + 服务令牌 + 会话 Cookie
    B->>P: 按幂等键创建执行与轮次
    B-->>A: 返回 Runner 回执
    A-->>U: 返回轮次与回执
    U->>A: GET /api/workspace?task=…&stream=1
    A->>B: 转发长连接及 Last-Event-ID
    W->>P: SQL 领取任务，启动租约续期
    W->>C: ACP initialize / session/new / session/prompt
    C->>T: docker compose up / run / down
    C-->>W: ACP session/update、工具、授权请求、终态
    W->>R: XADD 正文片段 · 回执和执行代次
    W->>P: 保存审批、工具事件和最终结果
    loop 有进展时推送
        B->>P: 读取持久状态和控制事件
        B->>R: 分页读取游标之后的正文
        B-->>A: SSE workspace / fragments
        A-->>U: 同源 SSE · 更新对话与活动
    end
    U->>A: POST 授权、回复询问或取消
    A->>B: 内部 HTTP 转发操作
    B->>P: 持久化授权、回复或取消请求
    W->>C: 按 ACP 能力转交决定或取消
    B->>P: 后台归档回合 · 即使浏览器已经关闭
    Note over W,C: 收到终态后回收 Codex 容器、内层引擎和任务盘
```

- RelDB 使用 PostgreSQL 或 MySQL，保存工作区、队列、租约、控制事件和最终回合。B 依据持久轮次归档已结束任务。Runner 结果默认保留 7 天，B 停机后应在保留期内恢复。
- 浏览器重连时携带 `Last-Event-ID`，包含回执、执行代次、控制事件游标和正文片段游标。A 转发 SSE。Redis 只提供实时正文回放，每轮最多 1,024 条、512 KiB 正文，最后一次写入后保留 1 小时。片段已过期或出现断档时，页面清除实时正文，继续处理审批和进度，最终从 RelDB 加载完整回复和图表。
- ACP 在 Worker 与 Codex 之间传递会话、文本、计划、工具进展、权限和取消。手动 Tools 工作台继续经 A 向 B 提交作业，再由 Worker 执行。
- Codex 测试里的 PostgreSQL 和 Redis 随各轮测试独立启动和清理。

## 启动

准备支持 cgroup v2、用户命名空间、loop 设备和 ext4 的 Linux Docker 宿主。C/D 的外层 Docker 容器需要 `privileged` 来引导本地 cgroup 委托和任务盘。仅在可信执行节点运行 C/D。两个 Worker 使用不同的 subuid/subgid 范围和独立镜像存储，每个 Worker 的 ext4 槽位为 6 GiB。

在仓库根目录构建并导出固定的 Codex 镜像。启动 Compose 前请填写部署环境文件。

```bash
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
mkdir -p tmp
# 用上一步 JSON 输出里的 imageId 替换下面的占位符。
podman save --format docker-archive -o "$PWD/tmp/codex-compose.tar" 'sha256:<imageId 的摘要>'
cp apps/agent/deploy/compose.env.example .env.agent-compose
chmod 600 .env.agent-compose
```

| 环境变量                                                              | 填写方式                                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `HAI_CODEX_IMAGE`、`HAI_CODEX_ARCHIVE`                                | 构建输出的完整 `imageId`、镜像归档绝对路径。使用同一归档引导 C/D。                                                 |
| `HAI_CODEX_MODEL`、`HAI_CODEX_UPSTREAM_URL`、`HAI_CODEX_UPSTREAM_KEY` | 模型名、可从 Worker 到达的 Responses API 基础地址（例如以 `/v1` 结尾）、凭据。上游密钥由各 Worker 的模型中继使用。 |
| `HAI_RUNNER_API_TOKEN`、`HAI_CODEX_RELAY_TOKEN`                       | 分别生成至少 32 字符的独立随机值，例如 `openssl rand -hex 32`。                                                    |
| `HAI_ADMIN_DEFAULT_PASSWORD`、数据库、缓存、Qdrant、S3 各凭据         | 分别注入随机值。B 只在用户表为空时创建 `admin`，后续启动沿用现有数据库。                                           |
| `HAI_AGENT_ORIGIN`、`HAI_AGENT_PORT`                                  | 默认 `http://127.0.0.1:3100`。生产反向代理使用 HTTPS，源地址设为浏览器访问的完整源，关闭 SSE 缓冲并保留流式响应。  |

```bash
docker compose --env-file .env.agent-compose -f apps/agent/deploy/compose.yaml up -d --build --wait
docker compose --env-file .env.agent-compose -f apps/agent/deploy/compose.yaml ps
```

默认部署使用 PostgreSQL。使用 MySQL 时填入 `HAI_AGENT_MYSQL_ROOT_PASSWORD`，以独立项目和数据卷启动。

```bash
docker compose -p hai-agent-mysql --env-file .env.agent-compose \
  -f apps/agent/deploy/compose.yaml -f apps/agent/deploy/compose.mysql.yaml up -d --build --wait
```

打开 `HAI_AGENT_ORIGIN`，用管理员登录，创建任务并发送消息。部署默认选择 Codex 单轮工作区模式。容器测试所需的镜像和项目依赖随测试准备，Codex 任务网络仅接入私有模型中继。服务启动失败时查看同一 Compose 项目的 `logs web runner-api worker-c worker-d`。`down` 会停止服务并保留持久卷。

B 在全新的 IAM 数据库上创建 Redis 缓存代次。已有 IAM 数据库丢失缓存标记时使用框架的离线修复。各 Worker 启动时从 Docker 网络解析模型上游的 IPv4 地址，上游换址后重启 C/D。 [IAM 缓存恢复](../../../docs/usage/data/iam.md#iam-read-cache-recovery)

同一主机并行导入镜像和运行测试时可能出现磁盘争用。Compose 将常规 Redis 命令超时设为 30 秒，Runner 租约设为 60 秒。正文回放客户端单独使用 400 毫秒的命令超时。先看 A/B 的缓存错误和 C/D 的租约日志，再[核对最终回执和数据库锁等待](../../../docs/usage/data/agent.md#events)。

## 存储和性能

ACP 每 50 毫秒合并已到达的正文。此前正文持续产生时，每活跃轮次每秒最多增加约 20 次 Runner 事件写入。现在正文跳过这条 SQL 路径，B 以 250 毫秒节奏分页回放。控制事件沿用 RelDB，B 的工作区状态查询按任务与游标合并同一节点的订阅请求，轮次归档按活跃索引分批执行。

估算 Redis 稳态容量时，用每秒完成轮次乘以 3,600，再乘实测的平均 `MEMORY USAGE`，并加上活跃轮次和 IAM 等共享数据。运行验收后可在 `workbench-receipts.json` 核对样本的片段数、字节数、TTL 和 RelDB 事件行数。正文没有转移审批或历史的增长压力。RelDB 仍需关注历史 JSON 大小、Runner 控制事件保留期和归档积压。Redis 仍需关注内存、AOF 写放大和磁盘延迟。

## 双 Worker 验收

```bash
pnpm --filter agent exec playwright install chromium
pnpm --filter agent test:compose
HAI_AGENT_TEST_DB=mysql pnpm --filter agent test:compose
```

每套部署均登录真实工作台并并行提交两个任务。实际 Codex CLI 通过 ACP 执行 `hai create`，再用各自 Docker Compose 启动 PostgreSQL 与 Redis，运行集成测试并验证应用启动。测试模型提供可复现的工具调用和正文流。浏览器验收覆盖原生 EventSource 断线回放、Redis 片段过期、关闭页面后的独立归档以及重开历史。脚本核对 C/D 各自的成功回执、父执行终态，并直接从 RelDB 验证最终回复和控制事件。截图、回执和日志保存在 `tmp/agent-compose-e2e.*`，退出时清理验收项目。
