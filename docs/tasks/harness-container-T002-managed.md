# T002 · 受管 ACP 的双层 Rootless Podman

- [任务清单](../harness-container-tasks.md) · [Runner 接入方案](../harness-container-execution-plan.md)
- 当前状态为待执行。依赖 T001 的双层 Rootless 通过证据。

## 验收

- 用专用镜像和授权环境，从现有单轮受管 ACP API 运行内层 Podman，完成原生测试和固定 Provider 的 Compose 代表项目。检查项目原命令的失败、修复、通过和实际补丁。
- 验证普通环境回归和新建存储的资源账本。证明节点探针、授权、任务间隔离、调度硬限额和异常释放条件生效。测试退出码与清理状态分别留存。
- 通过相关 typecheck、lint、build、test 及强制实际执行的自有 E2E，留存运行截图和脱敏日志。
