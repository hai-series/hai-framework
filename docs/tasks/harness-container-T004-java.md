# T004 · Java Testcontainers 私有 API 验收

- [任务清单](../harness-container-tasks.md) · [方案 E](../harness-container-execution-plan.md)
- 当前状态为待执行。依赖 T002 的硬配额与回收证据。

## 验收

- 用固定版本 JDK、JUnit 和 Testcontainers 经任务私有 Unix Socket 启动 Redis 或 PostgreSQL。验证服务响应和从 Harness 可达的映射端口。
- 保存 V5 的真实命令退出码、截图和强制终止后的独立回收核验。
