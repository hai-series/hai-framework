# Agent 工作台与双 Worker 容器部署

[English](README.en.md) · [日本語](README.ja.md)

这套 Compose 将 Agent 工作台拆为 Web A、Runner API B 和两个 Worker C/D。每个 Worker 同时可执行一个 Codex 容器测试任务。任务通过专属 Rootless Podman 运行 `docker compose`，供 Codex 启动应用依赖并执行测试。

<a id="deployment"></a>

## 部署图

```mermaid
flowchart TB
    Browser["浏览器 · 对话、活动与 ACP 控件"]
    Model["外部 Responses 模型服务"]
    subgraph Host["Linux 宿主 · Docker Engine / Compose"]
        direction TB
        A["Docker A · web<br/>SvelteKit、IAM 登录、工作区反向代理"]
        B["Docker B · runner-api<br/>工作区 API、ACP 会话与任务入口、Tools 目录"]
        PG[("共享 PostgreSQL<br/>用户、工作区、队列、租约、事件、结果")]
        Shared[("共享 Redis · 会话与限流<br/>Qdrant · 向量<br/>RustFS/S3 · 文件及产物")]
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
        R <-->|"SQL 领取、续租、写回事件与结果"| PG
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
    participant P as 共享 PostgreSQL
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
    W->>P: 按序追加事件和最终结果
    loop 有进展时推送
        B->>P: 按回执和事件序号增量读取
        B-->>A: SSE workspace 事件
        A-->>U: 同源 SSE · 更新对话与活动
    end
    U->>A: POST 授权、回复询问或取消
    A->>B: 内部 HTTP 转发操作
    B->>P: 持久化授权、回复或取消请求
    W->>C: 按 ACP 能力转交决定或取消
    Note over W,C: 收到终态后回收 Codex 容器、内层引擎和任务盘
```

- PostgreSQL 是工作区及 Runner 状态来源。C/D 用 SQL 领取、续租和写回。B 每个活跃订阅按游标增量查询，再把进度以 SSE 推给 A 和浏览器。任务恢复时浏览器先取 JSON 快照，实时订阅用 `Last-Event-ID` 续读。
- ACP 在 Worker 与 Codex 之间传递会话、文本、计划、工具进展、权限和取消。界面按实际事件显示控件。手动 Tools 工作台经 A 调用 B 的目录与提交接口，启用并登记工具环境后，由 Worker 执行对应的受管作业。
- 共享 PostgreSQL 和 Redis 服务保存工作台数据。Codex 测试里的 PostgreSQL 和 Redis 随各轮测试独立启动和清理。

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

打开 `HAI_AGENT_ORIGIN`，用管理员登录，创建任务并发送消息。部署默认选择 Codex 单轮工作区模式。容器测试所需的镜像和项目依赖随测试准备，Codex 任务网络仅接入私有模型中继。服务启动失败时查看同一 Compose 项目的 `logs web runner-api worker-c worker-d`。`down` 会停止服务并保留持久卷。

B 在全新的 IAM 数据库上创建 Redis 缓存代次。已有 IAM 数据库丢失缓存标记时使用框架的离线修复。各 Worker 启动时从 Docker 网络解析模型上游的 IPv4 地址，上游换址后重启 C/D。 [IAM 缓存恢复](../../../docs/usage/data/iam.md#iam-read-cache-recovery)

同一宿主并行导入和运行镜像时会产生磁盘争用。Compose 给 Redis 命令预留 30 秒，Runner 租约为 60 秒。先看 A/B 的缓存错误和 C/D 的租约日志，再核对数据库中的最终回执。

## 双 Worker 验收

```bash
pnpm --filter agent exec playwright install chromium
pnpm --filter agent test:compose
```

浏览器登录真实工作台、创建两个任务并行发送，校验两个 SSE 响应。实际 Codex CLI 通过 ACP 执行 `hai create`，使用专属引擎运行 Docker Compose 内的 PostgreSQL、Redis 和集成测试，再构建启动应用并验证健康和数据读写。测试模型服务提供可复现的工具调用序列。验收核对 C/D 各自持有一条成功回执及其父执行终态。截图、执行回执与日志保存在命令打印的 `tmp/agent-compose-e2e.*` 目录，测试项目和容器资源由脚本清理。
