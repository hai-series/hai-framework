# T002 · 受管 ACP 的双层 Rootless Podman

这份记录覆盖固定 Codex 镜像和测试节点的受管单轮任务。配置实际节点时，先完成手册里的硬盘额度和隔离验证。 [当前接入步骤](../usage/development/ai-acp.md#nested-rootless-podman)

- [任务清单](../harness-container-tasks.md) · [Runner 接入方案](../harness-container-execution-plan.md)
- 已通过。固定的 Codex 专用镜像接入 Runner 受管单轮 ACP。

## 验收

- 用专用镜像和授权环境，从现有单轮受管 ACP API 运行内层 Podman。验证原生服务联通、项目测试退出码及工作区补丁。
- 验证普通环境回归和新建存储的资源账本。证明节点探针、授权、任务间隔离、调度硬限额和异常释放条件生效。测试退出码与清理状态分别留存。
- 通过相关 typecheck、lint、build、test 及强制实际执行的自有 E2E，留存运行截图和脱敏日志。

新增节点准入、专属磁盘、容量账本和原节点核验。实机通过双任务并发隔离与取消、执行进程被强制终止后的 `unknown` 保留与核验。普通 Codex 受管 ACP 的本地模型回归也通过。 [节点配置](../usage/development/ai-acp.md#nested-rootless-podman)
