# DeepSeek Harness 容器化运行与测试执行方案

**状态**　实施前评审。源码基线 `588da5ba73de`。设计输入为《hai-framework 智能体容器化开发与集成测试技术方案》v1.0，附件基线 `b8ddf5e730c5`。本文将附件中的配置、命令和实施任务视为候选方案。

Harness 已有容器镜像和受管 ACP 运行路径。首批交付让获授权的 DeepSeek Harness 在独占 Runner 任务中运行项目原有的 Dockerfile 和 Compose 集成测试，使用当前工作区内容，完成一次「测试失败 → 诊断 → 修改 → 再测通过 → 导出补丁」。先在专用 Linux VM 验证 Rootless Podman 嵌套运行，再确定 Runner 的权限、网络和存储预设。首批入口采用现有受管 ACP API。浏览器入口和 Java Testcontainers 各有后续任务，Codex、Goose 的适配另行规划。 [Harness 镜像](../packages/ai/models/agents/deepseek-harness/Dockerfile#L12) · [受管运行入口](../packages/ai/src/acp/ai-acp-platform.ts#L2089)

## 1. 设计审查

| 编号 | 附件位置 | 当前证据与实施影响 |
| --- | --- | --- |
| R1 · P0 | §5.1–5.3、§6.2 | ACP 按已登记环境和能力匹配。空能力列表也能命中候选环境，当前应用策略没有环境级主体授权。新增环境必须显式选择、按主体授权，Runner 领取及执行时校验可信的独占任务标记，工具作业、预热和复用请求均拒绝。 [ACP 环境选择](../packages/ai/src/acp/ai-acp-platform.ts#L530) · [应用策略](../apps/agent/src/lib/server/resources.ts#L131) |
| R2 · P0 | §4.2、§5.2、§8 | Runner 的普通预设使用 UID/GID 1000、只读根文件系统、`cap-drop=ALL`、`no-new-privileges`。镜像中安装的 Podman 和写入的 subuid/subgid 仍受外层实际映射、辅助程序权限、LSM、seccomp 和 cgroup 约束。须先以目标节点实测并固化最小预设。 [Runner 启动参数](../packages/runner/src/runner-container.ts#L592) · [Red Hat 嵌套 Podman 参考](https://www.redhat.com/en/blog/podman-inside-container) |
| R3 · P0 | §5.1、§5.3–5.4、§8.2 | Runner 默认节点容量为 4 CPU、4 GiB、512 PID，附件样例请求 4 CPU、8 GiB、1024 PID，按默认值部署会排队超时。当前调度还有 scratch 预算，磁盘需新增节点容量与事务预留，并按新任务分配硬配额。当前 `internal` 只验证引擎网络的内部属性，跨任务隔离和允许出口需另行实测。 [节点容量](../packages/runner/src/runner-config.ts#L71) · [调度预算](../packages/runner/src/runner-store.ts#L923) · [网络校验](../packages/runner/src/runner-container.ts#L485) |
| R4 · P0 | §5.4、§9.5 | 现有 `unknown` 可继续占用额度并由原节点核验。嵌套任务还须证明进程树、挂载、专属网络及磁盘均已释放。资源创建前须持久化可核验的身份，覆盖 create 成功但尚未记录容器 ID、失租及节点重启。 [创建回执](../packages/runner/src/runner-container.ts#L640) · [结算](../packages/runner/src/runner-store.ts#L1286) · [人工核验入口](../packages/runner/src/runner-execution.ts#L631) |
| R5 · P1 | §4.4、§6.2、§7 | `/workspace` 来自已授权 Git 快照，位于受限 tmpfs，无 `.git`。ACP 源树上限 512 个文件、16 MiB。构建缓存写入工作树可能让后续补丁捕获超额。常规 ACP 会话的 Worker 生命周期可达 24 小时，应用轮次上限是 600 秒。首批用单轮 `run`，选择符合现有上限的样板工程，把验证用的缓存和报告放在工作树之外的任务限额目录。 [项目上限](../packages/ai/src/acp/ai-acp-project.ts#L14) · [Runner 快照](../packages/runner/src/runner-workspace.ts#L85) · [Worker 生命周期](../packages/ai/src/acp/ai-acp-platform.ts#L1630) · [应用轮次设置](../apps/agent/src/lib/workspace.ts#L16) |
| R6 · P1 | §4.1–4.3、§6.1、§9.3–9.4 | 构建器支持现有变体，Dockerfile 的构建上下文按 Agent 分开。Runner 强制使用 `/bin/sh` 初始化再执行原生命令，镜像 `ENTRYPOINT` 无法启动预期 API 服务。Compose Provider 决定命令语义，Java Testcontainers 则使用 Docker API。两者分别验收。 [镜像构建器](../packages/ai/models/agents/build.mjs) · [Runner 入口](../packages/runner/src/runner-container.ts#L629) · [Podman Compose](https://docs.podman.io/en/latest/markdown/podman-compose.1.html) · [Testcontainers Java](https://java.testcontainers.org/supported_docker_environment/) |
| R7 · P0 | §6.3 | 固定版 DSH 的 Linux `workspace-write` 为工作区和 `/tmp` 开放写入，ACP 不支持追加目录。按附件把 Podman 存储放在 `/podman`，直接从 Bash 启动的引擎会受写入限制。现有模型凭据变量 `HAI_ACP_MODEL_0` 也未命中该版子进程的默认凭据名称过滤。PoC 需要分别验证私有 API 路线和合成凭据的继承行为。 [固定版 Linux 沙箱](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.1-rc.5/packages/sandbox/sandbox-local/src/profiles.ts#L14-L32) · [ACP 目录限制](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.1-rc.5/packages/acp/acp/README.md) · [子进程环境过滤](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.1-rc.5/packages/subprocess/subprocess/src/index.ts#L41-L69) · [框架适配器](../packages/ai/src/acp/ai-acp-adapters.ts#L154) |
| R8 · P1 | §4.2、§9.3 | Bookworm 软件源的 `podman-compose` 1.0.3 的 `run` 处理器未传播子进程退出码，`down` 未登记 `--remove-orphans`。附件脚本可能把失败算成通过，清理错误也会被 trap 忽略。PoC 固定候选 Provider，用无 TTY 原命令验证非零退出和实际回收。 [Debian 包](https://packages.debian.org/bookworm/podman-compose) · [1.0.3 的 run](https://github.com/containers/podman-compose/blob/v1.0.3/podman_compose.py#L1399-L1444) · [1.0.3 的 down](https://github.com/containers/podman-compose/blob/v1.0.3/podman_compose.py#L1562-L1566) |

设计具备进入 PoC 的条件。运行权限、网络/磁盘隔离、故障回收、应用授权规则仍需定稿后才能进入产品代码实施。

## 2. 按依赖实施

| 阶段 | 任务 | 通过条件和交付证据 |
| --- | --- | --- |
| A · 原生基线 | 在一个可销毁的 Linux x64 VM 上，显式使用 Podman，固定 Harness `0.2.1-rc.5` 的镜像及本地模型夹具。先跑现有受管 DSH 用例。记录宿主内核、外层 Podman 的 rootless/rootful 模式、OCI runtime、cgroup、LSM 与基础镜像 digest。 | 原生 DSH 完成 ACP 握手、项目读取和实际 Shell 调用。可按记录重建同一节点。 |
| B · 嵌套 PoC | 在同一 VM 核对实际 UID/GID 映射、只读根文件系统、辅助程序、存储驱动、网络后端及外层 cgroup。先在 DSH 沙箱外验证内层引擎，再从 DSH 的 `workspace` 权限测试客户端。将固定 digest 的基础镜像和 Redis 导入任务私有内层存储，再用受控代理验证允许的拉取。用 `vfs` 诊断存储问题。 | 记录通过与失败的配置及 stderr。内层执行非 root，就绪后通过真实 Dockerfile `RUN`、多阶段构建、非默认 UID/GID 的文件访问、工作区读写挂载、Compose DNS、具名卷重启保留、端口与退出码验证。两任务隔离、硬配额和取消回收有结果。若只有宿主引擎 Socket、全局放宽安全机制或无法证明资源边界的组合能运行，停止 PiP 集成，改为每任务独立 VM/MicroVM 并重新评估接入。 |
| C · 受管接入 | B 通过并确认预设后，先按验收项写失败用例，再实现 DSH 独立 `developer-container` 镜像、Runner 预设与资源记录、ACP 主体授权。沿用变体构建和 `ai.acp.scoped(...).run`，登记一个专用 Harness Agent 和环境。 | 获授权主体可选择环境并跑完整 Compose 红绿闭环。未授权、错误模式、节点不匹配、磁盘不足及清理未确认分别有明确结果。已有普通环境和旧数据库数据的回归通过。 |
| D · 试点与发布 | 在受信任的专用执行节点做真实模型 smoke，并覆盖最小工程以及一个符合快照和资源预算的代表性项目。用两个并发任务及强制故障演练验证准入、终止和恢复。 | 每项验收均有实际命令结果、补丁及资源回收证据。部署按节点白名单启用。回滚先停止新任务调度，再取消或排空现有任务，核验资源释放和未结算任务后退回普通环境。 |
| E · Java Testcontainers | C 的硬配额和回收能力通过后，用任务私有 Unix Socket 验证锁定版本的 JDK、Testcontainers 与 Podman API。以 Redis 或 PostgreSQL 测试容器和 Agent 访问映射端口为首个兼容目标。 | 实际 Java 测试经 Docker API 启动容器且有业务断言。以官方 rootless 配置在该 fixture 中关闭 Ryuk，测试正常退出和强杀后的回收由 Runner 证明。复测 Socket 权限、端口可达、日志及凭据隔离。 [Podman API](https://docs.podman.io/en/stable/markdown/podman-system-service.1.html) · [Testcontainers Java 的 Podman 设置](https://java.testcontainers.org/supported_docker_environment/#podman) |

### 镜像与网络

只给 DeepSeek Harness 增加 `developer-container` 构建变体，保留 `dsh --profile acp` 和已有适配器参数。镜像登记使用 digest，锁定 Podman、Compose Provider、OCI runtime、网络组件和基础镜像版本。首批把配方放在 Harness 构建上下文内。两种 Compose 入口用同一 Provider，验收非交互命令的参数、输出与退出码。用 `podman-compose` v1.4.1 作为沙箱外基线的候选，再以目标 Podman 实测。 [Harness Dockerfile](../packages/ai/models/agents/deepseek-harness/Dockerfile) · [构建器测试](../scripts/tests/ai-agent-image-build.test.mjs) · [v1.4.1 的 run](https://github.com/containers/podman-compose/blob/v1.4.1/podman_compose.py#L2983-L2991)

针对 R7，优先在 B 中验证由可信任务入口在同一外层容器内启动 Podman API，Bash 只运行连接任务私有 Unix Socket 的 Docker CLI 与 Compose V2。实测 Socket 可见性、API 读到的 `/workspace`、Dockerfile 构建及标准退出码。先探活，再启动 DSH，超时返回有界、脱敏的 Runner 诊断，ACP stdout 只传协议消息。此路线若有兼容缺口，按目标项目实测其他客户端，或转独立 VM 后重新评审隔离配置。Java 验收仍在 E。 [Podman API 安全边界](https://docs.podman.io/en/stable/markdown/podman-system-service.1.html#security) · [当前 stderr 消费](../packages/ai/src/acp/ai-acp-platform.ts#L740)

外层按任务划分网络，节点策略只开放授权的模型、镜像和依赖代理，内层 Compose DNS 单独验证。用试验服务核对任务间、宿主管理面、元数据地址和未授权出口均不可达。私有 Socket 给客户端提供任务用户的完整引擎操作权限，所有实际文件和网络效果都由外层隔离限制。真实模型试点由可信网关持上游 Key，任务只有短期、按任务限权的凭据。先用合成值验证 Shell、内层容器及日志的凭据处理。 [Podman 网络](https://docs.podman.io/en/v4.3/markdown/podman-network-create.1.html)

### Runner 与存量兼容

管理员登记固定镜像和经 B 验证的 `nested-rootless` 预设，以及任务磁盘上限和节点磁盘容量。普通环境省略预设时沿用现有行为及环境哈希，防止旧排队任务失配。执行节点探针通过后才加入该环境的可领取集合，任务启动前复核预设、digest、配额与网络。坏节点停止领取，并在队列超时前提下提供可定位的原因。扩展现有调度事务的磁盘预留和执行尝试记录，数据库按 SQLite、PostgreSQL、MySQL 验证增量迁移、混版和回滚。旧任务视为未预留嵌套磁盘，未结算条目继续按原规则计入容量。 [环境与哈希](../packages/runner/src/runner-store.ts#L444) · [数据库初始化](../packages/runner/src/runner-store.ts#L308)

每个任务创建私有存储和运行目录，硬配额覆盖 Podman 存储、卷及新增的磁盘工作目录。外层限制覆盖 Agent、构建和内层容器的总 CPU、内存、swap、PID。先记录执行 ID、节点、预设版本及可重建的存储/网络身份，再创建资源并补记容器 ID。正常结束、创建失败、超时、取消及崩溃均走同一释放条件。原节点确认进程、挂载、网络和存储已释放后才归还额度，未确认则保留 `unknown` 与资源预留。 [现有释放流程](../packages/runner/src/runner-execution.ts#L122) · [核验证据](../packages/runner/src/runner-store.ts#L1107)

### ACP 授权与调用

由可信应用按主体、租户、Agent、环境和项目授权，缺少策略时拒绝。现有 `capabilities` 负责匹配已登记环境，Runner 另行校验执行类别和可信的独占任务上下文。服务端在提交、排队后启动、轮次执行及恢复入口重验授权，将实际预设版本与预算绑定到执行快照和审批。首批仅接受显式 `task`、显式环境和已授权工作区的单轮 `run`。普通自动选择跳过新环境，指定新环境失败时返回原因。部署前分别核对排队、启动、Bash 命令、ACP 轮次和 Worker 硬时限。Bash 转后台时等待最终退出结果。 [ACP 规划](../packages/ai/src/acp/ai-acp-platform.ts#L530) · [执行快照](../packages/ai/src/acp/ai-acp-platform.ts#L1578) · [DSH Bash](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.1-rc.5/packages/shell/bash-local/src/index.ts#L88-L116)

以测试项目 `fixture-compose` 为例，拟登记的调用条件是 `agentId: 'harness-container'`、`execution: { mode: 'task', environmentId: 'dsh-developer-container' }`、`workspaceId: 'fixture-compose'`、`capabilities: ['container.compose']`，权限采用 `workspace`。这组 Agent 和环境 ID 待实施后登记。获准主体应能执行项目现有 Compose 命令并取得代码补丁，验收另行核对实际进程退出码。对未获准主体的相同请求，在分配容器和任务存储前拒绝。

浏览器如纳入交付，复用现有 Agent 选择器，由服务端将专用 Agent 映射到固定环境与能力，目录按主体授权过滤，直接提交仍重新校验。浏览器当前使用可复用的会话入口。接入时需明确把专用 Agent 路由到单轮 `run`，或先实现并验证该预设的会话硬时限和每轮资源生命周期。 [应用任务映射](../apps/agent/src/lib/server/workspace.ts#L38) · [设置选择器](../apps/agent/src/lib/components/TaskSettings.svelte#L95)

## 3. 验收与门禁

| 编号 | 验收场景 | 证据 |
| --- | --- | --- |
| V1 | 普通 Harness 容器与 `standard` 回归 | 原生 ACP、调用授权和项目补丁通过。普通任务的安全参数、环境哈希和已排队任务兼容。无宿主引擎 Socket。 |
| V2 | Compose 当前工作区闭环 | 预置错误断言令现有测试命令退出非零。由真实 DSH 读取日志、修改受控 fixture，再用同一命令得零。独立校验真实退出码、服务响应、补丁确实包含预期变化，构建和 bind mount 均读到改后内容。先用本地确定性模型夹具覆盖，再做独立真实模型 smoke。 |
| V3 | 授权与隔离 | 未获准主体、共享/普通工具任务、预热和未通过探针的节点均不能启动该环境。两个获准任务使用同名容器、Compose 项目和端口仍各自可用，工作区、存储、Socket 与网络相互隔离。 |
| V4 | 资源与恢复 | 分别触发内存、PID 和磁盘上限，确认 CPU 限制覆盖子进程；在镜像构建和测试容器运行时分别取消，并覆盖超时、创建中断、失租及节点重启。核对进程、挂载、网络、配额，未核验前维持 `unknown` 和占用，之后释放一次。 |
| V5 | Java 路径 | 固定版本 JUnit/Testcontainers 从任务 Socket 启动测试服务，验证服务业务响应、Agent 对映射端口的连接和实际退出码。检查取消后 API 与存储均回收，ACP 消息和诊断日志互不干扰。 |

实施后按相关范围运行 typecheck、lint、build、test、E2E。定向覆盖镜像构建器、Runner schema/数据库/调度/容器、ACP 平台及受管项目。现有受管原生用例是 V1 基线。V2–V5 使用专用 Linux 节点，显式设置 `HAI_TEST_CONTAINER_ENGINE=podman`，准备并记录镜像 digest，在探针失败、测试未收集或被跳过时标记失败。普通 PR 继续跑契约与普通环境回归。真实嵌套门禁直接执行或强制禁用结果复用，保留退出码、版本、耗时和脱敏日志。CI 接入时同步启用变量、测试文件清单、阶段输入归属和必需汇总。 [现有 CI](ci.md#阶段与依赖) · [原生受管 E2E](../packages/ai/tests/ai-acp-managed-native.e2e.test.ts) · [项目 E2E](../packages/ai/tests/ai-acp-workspace.e2e.test.ts) · [Turbo 环境与缓存](../turbo.json)

上线时随实际改动同步 Runner、ACP 使用手册，Harness 镜像 README、示例配置及受影响 skills/LLMS。应用入口如有变化，补应用 README、浏览器验收和中英日用户文案。CLI 生成模板是否需要同步以实际消费者为准。权限策略、资源边界和固定构建配方进入部署说明，PoC 日志与 CI 验收证据保存在受控的测试产物中。

## 4. 实施前确认

1. 确认首批范围为 DeepSeek Harness、独占受管 ACP API、Dockerfile 和 Compose。若首批由浏览器使用或必须跑 Java Testcontainers，相应入口或阶段 E 纳入交付门槛。
2. 确认可用的目标 Linux VM、可用镜像/依赖代理，以及一个要保留原命令的代表工程。PoC 用实测值确定权限组合、节点容量和工作区预算。
3. PoC 通过后，单独确认生产预设、安全例外、主体授权规则、磁盘持久化与迁移方案。依据 [hai-change-plan](../.agents/skills/hai-change-plan/SKILL.md)，这些变更须在修改运行时代码、配置和对应测试前明确确认。
