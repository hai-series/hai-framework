# T003 · 受管 Codex 构建并测试 PostgreSQL 与 Redis 应用

这份试点记录对应一次性测试 VM，保存创建和测试示例应用的结果。节点和任务前提见[当前接入步骤](../usage/development/ai-acp.md#nested-rootless-podman)。

- [任务清单](../harness-container-tasks.md) · [执行方案](../harness-container-execution-plan.md)
- 已通过。2026-12-01 使用一次性 Ubuntu 24.04 VM 作为 Runner 验收节点。

## 验收

- 通过受管 ACP 让实际 Codex CLI 运行 `hai create` 创建代表应用，经私有内层 Podman 启动 PostgreSQL 与 Redis，再启动应用。核对应用实际健康响应、PostgreSQL 写读、Redis 写读和集成测试真实退出码。
- 保存 ACP 工具调用及测试结果、运行截图、源码提交与镜像摘要。模型夹具与真实模型的结果分别记录。
- 保存两任务并发、取消、失租和重启后的实机隔离与回收证据。验证节点停用后不接新任务，旧任务可以回收或保留待核验状态。

## 验收结果

实际 Codex CLI 0.166.0 经 codex-acp 2.6.0 和 `ai.acp.scoped(...).run()` 执行 `hai create`。生成的 `pip-acceptance` 使用内层 Podman 启动 PostgreSQL 17 和 Redis 7.4.11。服务的 `/health`、`/ready` 与 `/openapi.json` 返回 HTTP 200。生成工程的 Contract 2 个用例、Service 10 个用例通过，包含 PostgreSQL 和 Redis 真实写读，测试退出码为 0。验收记录从 ACP 返回的工作区补丁中独立核对。

固定 Responses 夹具提供模型工具调用，其他组件使用实际程序。验收镜像为 `sha256:5800afbaa1a7b61b6433733083c8a7d9ca331b8dd61389c77580b3308b8010b0`。三项受管实机用例通过。验收截图与日志保存在 `tmp/harness-pip-20261201/acceptance/`。 [复现步骤](../../packages/ai/tests/fixtures/acp-podman/README.md)
