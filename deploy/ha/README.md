# 跨故障域部署与恢复演练

现有 Docker SSH 和 Agent 单机 Compose 适合快速部署。这里的 Compose 文件各自在一台主机上运行。入口、副本、数据库与执行节点分别部署。上线前必须有两个独立故障域、可切换的外部服务和发布协调器。单独启动任意一份文件不会产生高可用集群。

## 应用和入口

1. 为同一版本的 API 或 Fullstack Serv 镜像准备两个应用节点 A、B，分别放在两个故障域。每台使用不同的 `HAI_INSTANCE_ID`，例如 `api-a` 和 `api-b`。设置 `HAI_APP_IMAGE` 为已验签的不可变镜像引用，`HAI_PRIVATE_IP` 为仅入口可达的私网地址，`HAI_APP_PORT` 默认 3000，`HAI_RUNTIME_FILE` 为该节点私有配置的绝对路径。Compose 需要支持 `env_file.format: raw`，文件中每行写 `NAME=value`，无外层引号。使用密钥管理服务下发，权限 0600，禁止提交、输出展开后的 Compose 或把文件打入镜像。
2. 运行文件使用应用实际的配置键。所有节点连接同一 PostgreSQL 或 MySQL 写端点、共享 Redis、私有 S3 桶、传输密钥环及版本登记。用到向量时连接同一 Qdrant 集群。禁止指向本机 SQLite、Memory 或本地文件。使用每个角色的最小授权和 TLS，代理链限定可信地址。先在隔离环境执行 `docker compose -p hai-api -f deploy/ha/compose.node.yaml config --quiet`，再在两台机器分别执行 `docker compose -p hai-api -f deploy/ha/compose.node.yaml up -d --wait`。不依赖固定容器名、会话粘滞或宿主间共享文件锁。
3. 对每个池使用跨故障域托管负载均衡，或在两台入口机上各运行一份 `haproxy.cfg` 并由上游健康路由接入两台。后者设置 `HAI_LISTEN` 为私网监听地址和端口，`HAI_BACKEND_A`、`HAI_BACKEND_B` 分别为两台应用的 `IP:端口`，`HAI_PROBE_HOST` 为应用接受的主机名，`HAI_PROBE_PATH=/ready`。先运行 `haproxy -c -f deploy/ha/haproxy.cfg`，再由服务管理器以非特权身份运行 `haproxy -db -f deploy/ha/haproxy.cfg`。入口前终止 HTTPS，内部走受控加密网络。关闭 SSE 缓冲，不自动重发已转交的写入。两个入口都必须接流，单个入口前的静态单地址仍会形成单点。
4. `/health` 只检查存活。`/ready` 合并 500 毫秒内的检查，单轮上限 1 秒，异常、超时或依赖未恢复时返回 503，失败后要求连续两轮通过。Serv 宿主通过 `readiness(signal)` 按业务检查关键依赖，支持取消并设置驱动层超时。数据库和缓存成功不能代表对象和模型服务也可用。入口探针每 2 秒一次，连续两次失败摘流，连续两次成功恢复。实际恢复时间还受连接和路由更新影响。

## Agent 分角色部署

- 按 [Agent 构建说明](../../apps/agent/deploy/README.md) 构建 `app`、`worker` 和任务镜像。Web 和 Runner API 分别创建独立的双节点应用池，设置 `HAI_PROBE_PATH=/api/runner/ready`。两个角色使用不同部署名。Web 的 `ORIGIN` 为公共 HTTPS 源，`HAI_AGENT_RUNNERAPI` 以 JSON 指定 `role=web`、`origin` 为内部 API 高可用入口、`token` 为随机服务凭据。API 仅允许 Web 私网访问，设置 `role=api` 和相同服务凭据。新库仅在 API 引导期间注入 `HAI_ADMIN_DEFAULT_PASSWORD`。服务就绪检查访问数据库和 Redis，业务探针另查登录、私有对象和任务状态。
- 从 [单机角色配置](../../apps/agent/deploy/compose.yaml) 复用应用所需的 `HAI_DB_*`、`HAI_CACHE_*`、`HAI_VECDB_*`、`HAI_STORAGE_*` 和 AI 配置，替换所有本机服务名。预建桶，关闭自动建桶。各节点的 `HAI_RUNNER_ENVIRONMENTS`、`HAI_RUNNER_LEASEMS`、`HAI_AI_ACP_AGENTS` 和模型 ID 保持一致。移除测试专用配置，任务镜像使用已校验的 sha256 ID。内部中继仍使用任务私网。服务凭据、模型中继凭据和上游密钥分别生成。
- 每个 Worker 单独使用一台可信、可替换的 Linux 执行虚拟机。至少两台，分布到不同故障域。禁止与 Web、API、数据库或其他租户共机。由外部防火墙限制出站到私有后端、DNS 与模型上游，拒绝元数据服务和管理网。外层保留 `privileged` 用于 cgroup v2 委托和 ext4 任务盘，不能靠容器本身隔离宿主。每台 VM 只给一个槽位，限制 3 CPU、5 GiB、1400 PID，另给镜像存储与任务盘所在虚拟磁盘设置独立硬配额和水位告警。仅挂只读任务归档和本机专属卷，禁止挂 Docker 套接字或宿主根目录。
- 设置 `HAI_AGENT_WORKER_IMAGE`、唯一的 `HAI_WORKER_VM_ID`、`HAI_WORKER_SUBID_START`、`HAI_CODEX_ARCHIVE`、`HAI_CODEX_IMAGE` 与 `HAI_WORKER_RUNTIME_FILE`。Worker 的私有配置按实际初始化需要注入数据库、缓存、对象、向量和模型配置，另加 `HAI_CODEX_UPSTREAM_URL`、`HAI_CODEX_UPSTREAM_KEY`、`HAI_CODEX_RELAY_TOKEN`。禁止传入管理员口令、Web 服务令牌和云管理凭据。执行 `docker compose -p hai-executor -f deploy/ha/compose.worker.yaml config --quiet` 后在专机执行 `docker compose -p hai-executor -f deploy/ha/compose.worker.yaml up -d --wait`。替换前隔离旧 VM，核对任务归属和外部效果，清退内层进程、挂载、临时凭据和本地卷，再销毁旧 VM。未确认旧节点停止前不得复用节点 ID。

## 后端、容量和迁移

| 依赖               | 上线前核对                                                                                                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL / MySQL | 跨域同步副本、独立仲裁、旧主隔离、唯一可写入口、时间点恢复和离线备份。连接预算按发布峰值进程数乘每个池上限，加上后台与维护连接，必须低于切换后单主容量。MySQL 使用校验主机名的可信 TLS。                                                                                                      |
| Redis              | 采用托管故障切换或带独立仲裁的主从拓扑，客户端使用相应的发现方式。启用 AOF 与 noeviction，留足内存、磁盘和重写空间。异步复制切换仍可能丢失已确认写入。会话、撤销、幂等记录或 IAM 代次不确定时隔离写入，核对或作废会话，执行[离线恢复](../../docs/usage/data/iam.md#iam-read-cache-recovery)。 |
| S3 / Qdrant        | 规划跨域复制、读写仲裁与备份还原，校验私有桶版本、对象摘要和向量集合。失去一个域后仍需满足写入仲裁及容量要求。                                                                                                                                                                                |
| Runner / Reach     | 同一队列使用一致的全局上限。普通根任务通过 16 个协调分片受理，临近上限时按序锁定全部分片复核。通知最大在途量按所有节点的 `queue.concurrency` 求和，还需独立配置供应商速率配额。未知投递和未知执行先人工或按供应商回执核对。                                                                   |

**已有单机 Redis 升级**。停止写入但保留旧容器，记录实际 `/data` 挂载、键前缀、DB 编号和持久化状态。无 AOF 时在旧实例在线开启 AOF，等待重写和刷盘成功，检查 `INFO persistence`，制作一致备份。停旧实例，把完整数据目录连同多段 AOF 清单及权限迁入新 Compose 逻辑卷 `<项目名>-cache-data`，核对 Compose 实际卷名前缀。隔离启动后核对关键键、剩余 TTL 和 IAM 代次再接流。禁止直接用空卷替换，不要执行 `down -v`。旧实例只能在新实例隔离且确认没有未同步写入后回切。`appendfsync always` 增加磁盘同步开销，`noeviction` 在内存耗尽时拒绝写入，必须验证峰值延迟和告警。

**升级顺序**。使用跨主机发布互斥，先备份和核对旧时间列。暂停休眠任务，把无时区的账号创建和最后登录时间按原写入时区转换为 UTC，来源混杂时先对账。排空旧 IAM 管理写、Runner 提交和 A2A 执行与订阅，初始化新表和分片，先切内部 API 再开入口。旧内联日志仍可读，新的分表执行不能由旧二进制继续运行。回滚前再次排空，按同一恢复点还原数据库、缓存、对象和密钥登记，核对已产生的外部效果。其他兼容版本逐台摘流，等在途请求与任务结束，更新并验证就绪后再处理下一台。

## 演练与验收

本机安装 HAProxy 后运行 `node --test deploy/ha/verify.mjs`。测试使用两个回环端口模拟就绪失败、退出与恢复。

在仓库根目录执行 `pnpm --filter @h-ai/cache... build` 后运行 `node --test deploy/ha/verify-redis.mjs`。默认使用 Docker，设置 `HAI_TEST_CONTAINER_ENGINE=podman` 可以选择 Podman。脚本启动一个临时容器，运行一主两从与三个 Sentinel，并在本机回环地址分配六个端口。两个独立缓存实例先验证写入，待样本已复制到两个副本后停止旧主，等待选主和重连，验证只有一个实例能用条件更新领取同一条记录。它只验证已复制的样本，无法证明异步复制窗口内的写入都能保留。

### 在本机复现数据库、存储和执行节点故障

在 Linux 上使用本机 Docker，预留四个容器的资源和可用的回环端口。脚本会拉取缺失的测试镜像，创建临时网络和随机凭据，按本轮创建的容器 ID 注入故障并清理。Worker 以普通用户只读挂载本仓库构建产物及依赖，不挂载 Docker 套接字。命令需在仓库根目录执行。

```sh
pnpm --filter @h-ai/runner... --filter @h-ai/storage... --filter @h-ai/vecdb... build
node --test --test-concurrency=1 deploy/ha/verify-{database,storage,vector,worker}.mjs
```

- PostgreSQL 同步复制确认后强杀旧主，脚本提升备库并切换 TCP 入口。检查已提交记录保留、在途事务失败且未重放、新写入成功及新备库追平。生产选主、旧主隔离和入口更新仍由部署系统负责。
- 四节点 MinIO 先失去一台，再失去写入仲裁。验证剩余节点读写、调用方 8 秒截止时间，恢复后经四个入口逐字节核对已确认对象。超时的写入结果未知。独立的静默 HTTP 服务实测 S3 默认空闲超时与调用方提前取消。
- 三节点 Qdrant 使用三副本和两个写入确认。停止当前领导节点，等待集群选主并更新演练入口，经框架执行检索和写入，恢复后逐节点以全副本一致性核对数据。
- 两个 Runner Worker 争用同一幂等任务。在写入副作用后强杀执行容器，检查幸存节点接单、旧任务进入 `unknown`、重复提交不重放。原节点重启后用另一个名额处理定向任务。新 PID 命名空间无法核验旧宿主进程，旧名额仍被占用。部署时预留故障容量，并按[资源核验流程](../../docs/usage/function/runner.md#reconciliation)处理，不能仅凭租约过期释放名额。

这些演练共享同一台宿主机。演练中的 TCP 转发只模拟路由更新。生产须另外验证跨宿主机故障和独立执行 VM 隔离。

部署方需根据业务写入等级确定 RPO 和 RTO，再在预发布环境逐项演练。对每次故障记录最后一笔已确认写入、拒绝与恢复时间、剩余容量、重复副作用数和恢复后的版本。关键权限与已确认交易要求无静默丢失，无法核实时保持拒绝状态。

| 故障动作                                   | 检查内容                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| 依次停止任一 Web、API、入口、应用宿主      | 另一故障域继续服务，检查 SSE 重连、会话和幂等请求。测量摘流与恢复时间。                |
| 停止或耗尽一台执行 VM                      | API 和数据库仍可用，其他节点继续领取，恢复的旧任务不能写入，外部结果未知时不自动重放。 |
| 按提供方流程切换数据库主节点、Redis 主节点 | 先确认旧主无法写，核对已确认数据、缓存代次、会话、任务租约、连接数和排队时长。         |
| 停止一台对象或向量服务节点                 | 校验剩余仲裁、私有读写、引用完整性、补偿队列和备份还原。                               |
| 逐台发布并回滚                             | 记录排空时长、版本、峰值连接与投递并发。确认没有新旧协议写入者并存。                   |
