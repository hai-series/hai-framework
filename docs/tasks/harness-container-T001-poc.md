# T001 · 固定节点的 Rootless Podman-in-Podman PoC

这份记录保存两轮固定节点验证。实际配置使用[节点配置与运行验收](../usage/development/ai-acp.md#nested-rootless-podman)，记录中的版本与资源用量按当时的 VM 环境解读。

- [任务清单](../harness-container-tasks.md) · [固定节点 PoC 方案](../harness-container-execution-plan.md#4-p0-双层-rootless-poc)
- 第 1 轮集成起点 `7ea1177cf`，目标文档提交 `4f60393127ff2407c0f398aeb9bca8360e3d5f1d`。第 2 轮依据 2026-12-01 修订方案在 `main` 完成。

## 验收

- 在选定节点复测普通受管 DSH。模型夹具覆盖原生 ACP 握手、项目读取与 Shell 调用。
- 在固定版本的 Linux、Podman 和 OCI runtime 上验证内外两层实际 rootless 与 UID/GID 映射。验证内层构建、工作区挂载、网络、真实测试退出、跨任务隔离、资源硬上限及回收。记录通过和失败的配置。
- 将运行环境、退出结果和真实截图关联到本轮源码及镜像身份。根据通过条件确定是否进入 T002。

## 第 1 轮 · 2026-11-30 实机 PoC

在 QEMU/KVM 的一次性 Ubuntu 24.04.5 x64 VM 上验证。来宾内核为 `6.8.0-147-generic`，cgroup v2，外层引擎为 Rootless Podman 4.9.3，测试的内层引擎为 Bookworm Podman 4.3.1。DSH 0.2.1-rc.5 使用仓库当前 Dockerfile 新构建的 OCI 配置 ID `sha256:65f74fa925dbe03c4d9e61f5903af298da97e298c935b4ea09007f1c15c2204a`。构建依赖和成功结果均来自本轮。

| 验收 | 实际结果 | 脱敏日志 |
| --- | --- | --- |
| 受管原生 DSH | VM 内执行现有 `ai-acp-managed-native.e2e.test.ts -t deepseek-harness`，1 通过，另两个适配器由过滤器排除。覆盖原生会话、独占任务与受控 Shell 调用。依赖构建 9/9 通过。 | `vm/managed-native.log`、`vm/baseline-build.log` |
| Rootless PiP | 普通 Runner 安全参数下，内层 `newuidmap` 写入 UID 映射失败，退出 125。调整到外层可映射的 UID/GID 范围，分别试验窄 capability 和 keep-id 的诊断组合，仍在建立 UID 映射时退出 125。每次探针均核对无遗留容器。 | `vm/outer-probe.log`、`vm/mapped-probe.log`、`vm/dac-probe.log`、`vm/keep-id-probe.log` |
| VM 私有 API 与实际 DSH | 同一 VM 中由专属用户启动 Podman Unix API，使用 DSH embedded ACP 和确定性模型夹具发出三次 Bash 调用。同一 Compose 测试在修改工作区前退出 37，修改后退出 0。独立读取退出码文件及改后内容进行断言。 | `vm/native-dsh-compose-r4.log`、`vm/vm-compose-api.log` |
| 构建、挂载与资源释放 | Docker CLI 29.10.0 和 Compose v5.8.0 通过 VM 内 Unix Socket 验证多阶段 Dockerfile 的 `RUN`、非默认 UID、当前工作区的读写挂载以及 Redis 具名卷重启持久性。Compose 结束后容器、网络和卷均为 0，DSH 用例的 API 进程与 Socket 已释放。 | `vm/vm-dockerfile.log`、`vm/vm-compose-api.log`、`vm/final-resources.log` |

同一普通受管测试在本机 Podman 6.1.4 的试跑中出现共享会话启动或夹具清理失败。本轮通过范围限定于上述 VM 与版本。独占 VM 试验使用实际 Harness 和合成模型，Landlock 在该内核中报告部分限制生效。生产隔离须另验 VM 边界、宿主 cgroup 与磁盘硬限额、网络出口、双任务并发及失租和重启后的回收。真实模型和代表工程同样待试点验证。

第 1 轮产物位于 Git 忽略目录 `tmp/harness-container-20261130/`，截图为 `acceptance/vm-acceptance.png`。第 1 轮只验证运行并记录当时的接入判断。

## 第 2 轮 · 双层 Rootless 为发布门槛

2026-12-01 明确双层 Rootless Podman 为必需项。第 1 轮的四次映射失败保留为诊断对照，独占 VM 功能通过仍有独立证据。按修订方案 P0.1–P0.4 选择固定节点和候选组合。取得双层通过证据并确认生产运行预设后，T002 开始。

## 第 2 轮 · 2026-12-01 实机验收

在 Ubuntu 24.04、内核 6.8.0-147、crun 1.14.1 上验证外层 Podman 4.9.3 与内层 Podman 4.3.1 均报告 rootless。内层 UID/GID 的两段映射分别为 `0 → 1000` 和 `1..32768 → 20000..52767`。固定映射 helper 具备各自的文件 capability。Agent 进程以零有效 capability 和 `NoNewPrivs=1` 运行。

原生探针通过多阶段构建、非默认 UID 运行、绑定读取工作区、Redis DNS 和 PING、PostgreSQL 就绪，以及私有 API 握手。Runner 的两个并发任务使用各自的 ext4 文件系统，能创建同名内层网络并独立取消。另一个用例实测强制终止 Runner 后保留磁盘预约，经原节点核验后释放。 [Runner 任务验收](harness-container-T002-managed.md)
