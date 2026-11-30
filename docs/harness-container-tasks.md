# DeepSeek Harness 容器化任务清单

- 执行依据为 [容器化执行方案](harness-container-execution-plan.md)及其记录的附件 v1.0。集成分支为 `main`，本轮起点为 `7ea1177cf`。
- 已验收文档和实现基线尚未建立。整体通过后记录验收提交。
- 独占 ACP API 为首批入口。Java Testcontainers 按方案在受管接入后单独验收。浏览器入口待单独确定。

| 编号 | 可验收结果 | 依赖 | 实施分支 | 状态 |
| --- | --- | --- | --- | --- |
| [T001](tasks/harness-container-T001-poc.md) | 专用 Linux VM 上完成原生 DSH、嵌套引擎、Compose 和隔离 PoC | 无 | `codex/harness-container/t001-poc` | 进行中 |
| [T002](tasks/harness-container-T002-managed.md) | 获授权的独占受管 DSH 运行 Compose 并返回项目补丁 | T001、生产预设确认 | `codex/harness-container/t002-managed` | 待执行 |
| [T003](tasks/harness-container-T003-pilot.md) | 真模型、代表工程和故障回收在专用节点通过 | T002 | `codex/harness-container/t003-pilot` | 待执行 |
| [T004](tasks/harness-container-T004-java.md) | 固定 Java Testcontainers 通过私有 API 启动服务并回收 | T002 | `codex/harness-container/t004-java` | 待执行 |

源码和配置按任务提交。整体验收完成后推送。日志和截图保存在 Git 忽略的验收目录。
