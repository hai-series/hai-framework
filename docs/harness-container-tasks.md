# DeepSeek Harness 容器化任务清单

- 当前执行依据为 [2026-12-01 修订方案](harness-container-execution-plan.md)。按用户要求直接在 `main` 上分任务实施、验收和提交，集成起点为 `3e450c557`。
- 已验收文档和实现基线尚未建立。整体通过后记录验收提交。
- 独占 ACP API 为首批入口。内外两层 Rootless Podman 为发布条件。按本次要求使用新建 Runner 表结构，范围包括 Codex 经 ACP 创建并启动带 PostgreSQL 和 Redis 的应用，保存实际集成测试与截图。

| 编号 | 可验收结果 | 依赖 | 状态 |
| --- | --- | --- | --- |
| [T001](tasks/harness-container-T001-poc.md) | 固定节点验证双层 rootless 映射、内层构建、集成测试和隔离 | 无 | 第 1 轮失败，第 2 轮进行中 |
| [T002](tasks/harness-container-T002-managed.md) | 获授权的独占受管 ACP 经内层 Podman 运行应用测试，Runner 核验退出和释放 | T001 | 待执行 |
| [T003](tasks/harness-container-T003-pilot.md) | Codex 经 ACP 用 `hai create` 创建并启动应用，PostgreSQL 和 Redis 的实际集成测试通过，截图验收 | T002 | 待执行 |

源码和配置按任务提交。整体验收完成后推送。日志和截图保存在 Git 忽略的验收目录。

当前工作是 T001 的双层 Rootless PoC。上一轮独占 VM 的功能通过结果保留在 T001，当前发布条件以两层引擎的实测为准。
