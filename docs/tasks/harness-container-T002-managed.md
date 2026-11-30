# T002 · 独占受管 Harness Compose 运行

- [任务清单](../harness-container-tasks.md) · [方案 C](../harness-container-execution-plan.md)
- 当前状态为待执行。依赖 T001 的实测配置和生产预设确认。

## 验收

- 用专用镜像和授权环境，从现有单轮受管 ACP API 运行 Compose。检查项目原命令的失败、修复、通过和实际补丁。
- 覆盖 V1、V2、V3、V4。验证普通环境、旧队列和数据库兼容，并证明探针、授权、调度预算和释放条件生效。
- 通过相关 typecheck、lint、build、test 及强制实际执行的自有 E2E，留存运行截图和脱敏日志。
