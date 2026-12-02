# Rootless Podman-in-Podman 执行方案

这份方案在 2026-12-01 修订。 [当前接入与运行验收](usage/development/ai-acp.md#nested-rootless-podman) · [实施记录](harness-container-tasks.md)

设计输入为附件 `hai-framework-rootless-container-testing-guide.md`。附件引用 `413170e44920`，设计核对在任务工作树 `1e779fdb7` 完成，本次实施从 `main` 的 `3e450c557` 开始。[上一轮实机证据](tasks/harness-container-T001-poc.md)

## 1. 首期交付

Runner 用宿主普通账户运行外层 Podman，为每个获授权的独占 ACP 任务创建一个容器。任务容器内启动 Agent 和本任务的 Rootless Podman，Agent 通过任务私有连接构建镜像、启动测试依赖、修改代码、重跑项目测试并导出补丁。**首期发布要求内外两层 Podman 均为 rootless**。首期验收使用 Podman 原生 CLI。Docker API 客户端通过同一个任务 Socket 连接。Compose v5.8.0 的独立探针可以启动 Redis 并回收网络，测试命令预期退出 37 时返回了 0。Compose 退出状态保留为独立验证项。Docker daemon、RootlessKit、Docker-in-Podman 与 BuildKit 特性移出首期。

从现有 `ai.acp.scoped(...).run()` 提交独占单轮任务。通过 专用镜像中的 Codex 0.166.0 和 codex-acp 2.6.0 的受管 ACP 路径运行 `hai create`，启动新应用，并验证对 PostgreSQL 和 Redis 的真实读写和集成测试。DeepSeek Harness 的原生沙箱另行核验，只有通过测试的适配器才可启用。首期保留单轮执行范围。独占 VM 可用于承载双层 Podman 实验。已有 Agent 直接运行在 VM 内的 PoC 作为独立证据保存。 [Agent 镜像版本](../packages/ai/models/agents/README.md#镜像与工具链)

## 2. 验证过什么

| 原稿位置 | 发现 | 修订后的规则 |
| --- | --- | --- |
| §1、§6、§8、§10 | 原稿同时规划两套内层引擎。Docker CLI、Compose 和 Docker daemon 属于不同组件。 | 首期只配置一个 Podman 预设。Compose 使用选定的 Provider 和 Podman 引擎，通过的兼容命令才进入使用说明。 [Podman Compose](https://docs.podman.io/en/stable/markdown/podman-compose.1.html) |
| §6.4 | 上一轮 Ubuntu 24.04.5、外层 Podman 4.9.3、内层 4.3.1 的四次探针均在 `newuidmap` 阶段退出 `125`。首次请求的父 UID `100000..165535` 超出外层的 `0..65536` 范围。调整到可覆盖范围且 `NoNewPrivs=0` 后，仍出现打开映射文件时的拒绝或写入时的拒绝。 | 分别定位父映射范围、辅助程序有效权限和内核拒绝点。先验证 `uid_map` 和 `gid_map`，再测存储和容器运行。 [T001 第 1 轮](tasks/harness-container-T001-poc.md#第-1-轮--2026-11-30-实机-poc) · [Linux 用户命名空间](https://man7.org/linux/man-pages/man7/user_namespaces.7.html) · [Linux no_new_privs](https://docs.kernel.org/userspace-api/no_new_privs.html) |
| §4 | `up --wait`、`down --remove-orphans` 和测试退出码都由 Provider 实际行为决定。Bookworm 的 `podman-compose` 1.0.3 的 `run` 丢弃子进程退出结果，`down` 未登记 `--remove-orphans`。 | 基础验收用 Podman 原生命令和显式就绪检查。Compose 在固定版本下独立验证非交互执行、非零退出与清理。服务健康与测试通过分别记录。 [1.0.3 的 run 处理](https://github.com/containers/podman-compose/blob/v1.0.3/podman_compose.py#L1399-L1444) · [1.0.3 的 down 参数](https://github.com/containers/podman-compose/blob/v1.0.3/podman_compose.py#L1562-L1566) |
| §7、§8 | Runner 普通容器使用限额 tmpfs、只读根文件系统、`cap-drop=ALL`、`no-new-privileges`，并覆盖镜像 ENTRYPOINT。 | 内层引擎需要经验证的独立运行预设、限额磁盘和可信启动器。普通容器继续使用现有配置与环境身份。 [Runner 容器参数](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-container.ts#L569) |
| §8.1 | 示例默认请求 `full-access`。原始 Podman API 还允许引擎用户执行挂载和进程操作，权限影响涉及整个任务环境。 | 首先用 Agent 的 `workspace` 权限实测，同时对任务引擎访问单独授权。若适配器确需 `full-access`，提交单独的影响分析和确认，并沿用现有 `allowFullAccess`。 [ACP 规划](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/ai/src/acp/ai-acp-platform.ts#L526) · [Podman API 安全边界](https://docs.podman.io/en/stable/markdown/podman-system-service.1.html#security) |

## 3. 目标部署

```mermaid
flowchart TB
    R["Runner"] -->|"宿主用户的 Rootless Podman 创建"| S
    subgraph Task["任务独占外层容器"]
        S["可信启动器"] -->|"启动并验活"| P["内层 Rootless Podman"]
        S -->|"引擎就绪后启动"| A["ACP Agent"]
        A -->|"Podman 客户端，经任务内 Unix Socket"| P
        A -->|"修改代码"| W["任务工作区 /workspace"]
        P -->|"读取同一份工作区"| W
        P --> T["Redis / PostgreSQL 等测试容器"]
    end
```

启动器固化在可信镜像内，由 Runner 在完成挂载后显式执行。引擎以容器内非 root 身份启动，使用任务私有 Unix Socket。用实际客户端查询引擎 rootless 状态和 API 确认就绪，再启动 ACP，握手期间和运行中的引擎失败均以有界错误结束任务。启动器与引擎日志经有界、脱敏通道采集。ACP stdout 专用于协议，当前 ACP 直接消费 stderr，接入时须有可追溯的就绪失败记录。 [现有入口](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-container.ts#L629) · [ACP 进程输出](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/ai/src/acp/ai-acp-platform.ts#L735) · [Podman API 服务](https://docs.podman.io/en/stable/markdown/podman-system-service.1.html)

原生 PoC 在任务内以 `podman --remote --url "$PODMAN_TASK_URL"` 显式连接内层引擎，`PODMAN_TASK_URL` 表示可信启动器提供的任务 Unix Socket URI。若提供 Docker API 客户端，再设置同一 Socket 的 `DOCKER_HOST`。启动本地服务时使用独立的最小环境，连接、存储和运行目录由可信启动器固定，Agent 的环境变量映射不能覆盖。验证服务和子进程的环境及诊断不会泄露模型、Git 或 CI 凭据。 [Podman 远程选项](https://docs.podman.io/en/stable/markdown/podman.1.html) · [Podman Docker API 示例](https://docs.podman.io/en/stable/markdown/podman-system-service.1.html#examples)

任务 Socket 的授权等同于授予本任务引擎控制权。宿主引擎 Socket、跨任务数据和长期凭据处于外层隔离边界之外。生产以可信模型网关持有上游密钥，任务凭据短期、按任务限权。实测 Codex 的 Socket 访问及真实文件效果。DSH 固定版本的 `workspace-write` 对外层工作区外的写入有限制，内层服务由可信启动器承担。Codex 的原生沙箱和 Socket 能力在同一预设下独立实测。 [DSH 固定版 Linux 沙箱](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.1-rc.5/packages/sandbox/sandbox-local/src/profiles.ts#L14-L32) · [Codex 适配器](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/ai/src/acp/ai-acp-adapters.ts#L322)

## 4. P0 双层 Rootless PoC

选择一台可销毁、无生产凭据的 Linux x64 执行节点，记录发行版、kernel、外层与内层 Podman、OCI runtime、镜像 digest、LSM、seccomp、存储及网络后端、用户命名空间配置。两层的 UID/GID 映射必须能追到宿主普通账户或其授权的 subordinate IDs。容器内显示 UID 0 时，仍须检查它最终映射到哪个宿主身份。上游历史示例只提供特定版本可行性的参考。 [Red Hat 嵌套 Podman 说明](https://www.redhat.com/en/blog/podman-inside-container#rootless-podman-running-rootless-podman) · [Podman UID 映射语义](https://docs.podman.io/en/v4.9.3/markdown/podman-run.1.html#uidmap-flags-container-uid-from-uid-amount)

| 顺序 | 验证 | 通过标准 |
| --- | --- | --- |
| P0.1 · 对照 | 保留上一轮失败配置。先证明宿主 Rootless Podman 能启动普通 Agent，再用固定摘要的上游 Podman 镜像在同一节点建立无 ACP 的双层 Rootless 运行对照。每次只调整一类映射或权限变量。 | 配置和产物可复现。记录实际退出码，对失败细分 namespace 创建、映射打开、映射写入、存储和运行时。 |
| P0.2 · 映射 | 记录每层实际 `uid_map`、`gid_map`、有效/边界 capabilities、`NoNewPrivs`、helper 归属和权限、外层可执行挂载选项以及 LSM/seccomp 证据。用子映射在父空间的实际范围核对每一段，检查 UID/GID 1000、自有映射、subid 及真实目录属主。 | 两张映射可用，内层可启动非默认 UID/GID 的进程并正确访问文件。标记每项权限例外的实际用途。 |
| P0.3 · 引擎 | 先以临时存储验证 `podman info` 和真实 `build/run`，再验选定磁盘驱动。把固定 digest 的基础镜像和 Redis 导入内层存储。测多阶段 Dockerfile 的 `RUN`、工作区 bind mount、DNS、具名卷重启、实际映射端口和进程退出。 | 内外两层引擎确认为 rootless，内层容器看到 Agent 刚修改的文件。Podman 状态查询、构建及真实测试分别留下退出结果。 |
| P0.4 · 运行边界 | 在同一候选预设下测两个任务并发、磁盘/inode 和 CPU/RAM/PID 上限、出口控制、取消及强杀构建。再用真实 Codex 验证工作区权限可连接私有 Socket。 | 两任务可重用相同容器名和内部端口，彼此的工作区、引擎和存储隔离。取消可从宿主核验释放，权限范围可审查。 |

`no-new-privileges` 会继承并限制 setuid/filecap 生效。若候选需要例外，识别究竟是容器创建阶段还是可信引擎进程需要，记录实际 Agent 进程和内层负载是否受到预期约束。内层系统服务对命名空间和挂载的需求须与外层模板的 UID 映射、seccomp、LSM 和 cgroup 约束一并评审。生产准入要求无宿主引擎 Socket、宿主 namespace、`--privileged`、广泛 `SYS_ADMIN` 或全局关闭关键安全机制。外层 rootful 可用于独立实验对照，其结果不计入 P0 通过。某个候选无法达到要求时，用固定证据更换候选节点或栈。没有通过 P0 的组合时，Rootless PiP 保持阻塞，禁用该预设，其他布局的结果独立记录。 [Linux no_new_privs](https://docs.kernel.org/userspace-api/no_new_privs.html)

若同容器布局无法隔离 Agent 和引擎初始化权限，可验证同任务双容器布局。宿主 Rootless Podman 分别创建标准 Agent 容器和专属引擎容器，内层引擎仍以 rootless 运行。两容器使用同源、同路径的限额工作区和受控 Socket，并归入同一任务 cgroup、磁盘预约和回收流程。此布局仍需完整通过 P0，且须评审增加的组装和收尾成本。

### 原生测试夹具

使用专用项目中的 `expected.txt` 和一条固定测试命令。通过内层 Podman 创建私有网络并启动已准备的 Redis，用有界重试等待真实 `PING`，设置实际值 `current-workspace`。测试容器通过该网络的 Redis 名称读值，并挂载工作区的 `expected.txt`，用同一命令比较真实结果。初次预置错误期望，测试必须退出 `37`。Agent 修改工作区后重跑，须实际退出 `0`，由测试夹具独立核对退出码、Redis 响应和预期补丁。容器/引擎失败、业务断言失败及回收失败分别记录。Compose 代表项目复用相同红绿验收，固定 Provider 后验证项目的原命令、相对路径、无 TTY 时的退出码，以及是否支持项目实际使用的等待和清理选项。

## 5. Runner 接入与生产约束

| 领域 | 拟实施契约 |
| --- | --- |
| 入口与授权 | 管理员登记采用 `nested-rootless-podman` 运行预设的环境。可信应用按租户、用户、Agent、环境和项目授权。请求本身须显式选择 `task` 与目标环境，默认值、能力标签或 `auto` 无法代替显式选择。授权在规划、排队后启动与变更或恢复时复核。Runner 同时拒绝工具作业、预热和复用路径，保留同一任务的幂等性。 [ACP 环境匹配](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/ai/src/acp/ai-acp-platform.ts#L568) · [Runner 接单](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-store.ts#L901) |
| 节点准入和版本 | 节点初始化探针只有在实际 `run/build`、存储、硬限额和网络验收通过时才公布可领取环境。启动前复查，远端节点不可用时按现有队列时限失败并提供可定位原因。把镜像 digest、已解析预设版本、容量和隔离契约绑定到 Runner 环境身份、ACP 启动快照和审批。本次以新建 Runner 存储初始化，部署 API 节点与执行节点使用同一版本。 [节点环境筛选](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-store.ts#L444) · [ACP 启动快照](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/ai/src/acp/ai-acp-platform.ts#L1578) |
| 存储与限额 | 以任务硬配额限制 `/workspace`、内层 graphroot、构建缓存、卷、磁盘日志和导出暂存，覆盖字节数和 inode。 `/state` 和运行目录保留有界 tmpfs，Socket 路径按任务和账户限制。内层 runroot、FUSE 或 overlay、UID/GID 和读写路径以实际镜像验证。继续使用受管 Git 快照和有界补丁。当前 ACP 源树上限为 512 个普通文件、16 MiB，依赖和构建产物放到工作树之外的任务目录。单独验证补丁导出。 [ACP 工作区与补丁](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/ai/src/acp/ai-acp-project.ts#L14) |
| 资源与持久化 | 将 Agent、内层负载及其可控辅助进程置于任务无法更改的祖先 cgroup，核验 CPU、内存、swap 和 PID 总上限。宿主固定辅助开销单列节点预算。内层各 service 的资源限额和 tmpfs 使用按实测声明，`cgroups=disabled` 仅为 PoC 候选。将磁盘和 inode 预约与任务认领绑定到同一账本，物理存储池统一计量。按新表结构初始化，未核验的任务继续占额度。现有数据库的迁移和版本兼容路径移出本次交付。 [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html) · [Runner 数据库初始化](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-store.ts#L308) |
| 网络 | `offline` 的引擎和构建依赖提前导入，Agent 与实际模型通信的验收使用独立的获准通路。内层镜像存储独立于宿主缓存。`internal` 用任务级网络隔离和获准模型/镜像/依赖代理。容器 DNS、Agent 到映射端口、跨任务拒绝和宿主管理地址不可达分别实测。 `internal` 属性只说明网络类型。 [现有网络检查](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-container.ts#L485) |
| 回收 | 分配前持久化任务、attempt、节点、预设版本及资源身份。正常结束限时导出补丁、退出码与报告，停止引擎和外层任务，并由宿主核对容器、进程、cgroup、挂载、网络、卷和配额。覆盖取消、强杀构建、失租和节点重启，包括创建成功但还未写入容器 ID 的中断。无法确认时记 `unknown` 并保留预留，原节点核验后只归还一次。 [Runner 结算](https://github.com/hai-series/hai-framework/blob/3e450c55716d5a9c6a2a1aa755c6b9d5b508512a/packages/runner/src/runner-store.ts#L1286) · [构建临时容器](https://docs.podman.io/en/stable/markdown/podman-build.1.html) |

将经过探针的镜像和 §5 的运行预设登记为 codex-podman。应用核验主体、Agent、环境和项目，调用方显式选择 task、环境 ID 和 workspace 权限。 [节点与调用配置](usage/development/ai-acp.md#nested-rootless-podman)

## 6. 执行顺序与发布门禁

| 任务 | 可交付结果 | 开始条件 |
| --- | --- | --- |
| T001 · 固定节点 PoC | P0.1–P0.4 的版本、最小权限说明、镜像 digest、真实运行日志和截图。明确能否启用目标配置。 | 双层 Rootless 为已明确的方案目标。 |
| T002 · Runner 与 ACP 接入 | 受管单轮任务执行实际 Podman 工作流，返回测试结果和补丁。覆盖普通任务、授权、并发、硬限额、新建存储和异常回收。 | T001 实测通过。 |
| T003 · Codex 应用验收 | 实际 Codex 经 ACP 执行 `hai create`，在内层启动 PostgreSQL 和 Redis，启动应用并通过依赖服务读写和集成测试。保存实际退出码和应用截图。 | T002 通过，有专用执行节点。 |

实施期按工作区依次验证 typecheck、lint、build、test 和 E2E，覆盖 Runner schema/数据库/调度/容器、镜像、ACP 与真实项目。受管普通测试由现有原生 E2E 提供回归。真实双层 Rootless 门禁在专用节点显式选择 Podman，锁定环境和 digest，验证探针与实际收集的测试结果，准备失败或跳过记失败。该门禁实际运行，保留真实退出码、脱敏日志及验收截图。普通 Runner 配置和 ACP 调用方的回归单独列证据。 [原生受管 E2E](../packages/ai/tests/ai-acp-managed-native.e2e.test.ts) · [现有 CI](ci.md#阶段与依赖)

在 main 逐项完成任务、验收与提交，整体通过后推送。部署预设限于已验证的权限边界，新增例外按 [hai-change-plan](../.agents/skills/hai-change-plan/SKILL.md) 评审。同步 Runner 配置与数据说明、ACP 使用手册、相关镜像 README、调用方及受影响 skills/LLMS。
