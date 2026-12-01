# T003 · 受管 Codex 构建并测试 PostgreSQL 与 Redis 应用

- [任务清单](../harness-container-tasks.md) · [执行方案](../harness-container-execution-plan.md)
- 当前状态为待执行。依赖 T002 以及可用的专用执行节点。

## 验收

- 通过受管 ACP 让实际 Codex CLI 运行 `hai create` 创建代表应用，经私有内层 Podman 启动 PostgreSQL 与 Redis，再启动应用。核对应用实际健康响应、PostgreSQL 写读、Redis 写读和集成测试真实退出码。
- 保存 ACP 工具调用及测试结果、运行截图、源码提交与镜像摘要。模型夹具与真实模型的结果分别记录。
- 保存两任务并发、取消、失租和重启后的实机隔离与回收证据。验证节点停用后不接新任务，旧任务可以回收或保留待核验状态。
