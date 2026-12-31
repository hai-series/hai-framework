# @h-ai/runner

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Runner 在 Node.js 服务端运行受管的 Agent Worker 和工具作业。API 节点提交任务、查询状态和发送取消请求，执行节点领取任务并持有实际容器。任务、租约、事件和执行结果通过关系数据库共享。

[框架首页](../../README.md) · [关系数据库](../reldb/README.md) · [AI 智能体](../ai/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/runner @h-ai/reldb
```

[依赖与接入顺序](../../docs/usage/function/runner.md#module-dependencies) · [提交月报任务并查看进度和结果](../../docs/usage/function/runner.md#quick-start)

## 配置清单

<a id="配置"></a>

启动进程时用 `runner.init(options)` 指定这个节点是否执行任务、允许使用的容器环境，以及完成的任务记录保留多久。只提交和查询任务的节点可以关闭执行。

在[模块配置清单](../../docs/usage/configuration/runner.md)中查阅配置入口、默认值、取值限制和生效条件。

`eventStorage.mode` 默认 `internal`。外置事件需要在 API 和 Worker 同时注入 `eventSink`。 [事件交付与恢复](../../docs/usage/function/runner.md#event-delivery)

`maxEventBytes` (512 KiB) 单条事件的 UTF-8 JSON 字节数。超限返回 `EVENT_LIMIT`，可改发摘要和引用。

## 功能说明

执行回执、事件、外置交付、心跳和统计中的绝对时间统一使用 `YYYY-MM-DDTHH:mm:ss.SSSZ`。PostgreSQL 和 SQLite 存储 UTC 文本，MySQL 物理列保留毫秒。旧表不自动转换，结构不符时初始化失败。

普通根任务按主体进入 16 个受理分片。临近队列上限、父子任务、复用和外部事件仍统一协调。所有节点使用相同容量配置，升级前排空旧提交者。

使用 PostgreSQL 时，同一执行的后台续租、事件写入和结算事务依次提交。不同执行可同时结算，普通根任务仍可领取。过期扫尾跳过已锁的执行，保留其名额，释放锁后再按数据库时间核对。

| 任务               | 调用入口                  | 专节                                                       |
| ------------------ | ------------------------- | ---------------------------------------------------------- |
| 提交月报           | `runner.submit`           | [用法](../../docs/usage/function/runner.md#tasks)          |
| 断线后续读事件     | `runner.eventsPage`       | [用法](../../docs/usage/function/runner.md#tasks)          |
| 清理手动保留的记录 | `runner.purge`            | [用法](../../docs/usage/function/runner.md#stored-inputs)  |
| 核对代次与排空进度 | `runner.nodes`            | [用法](../../docs/usage/function/runner.md#drain)          |
| 核验未知任务       | `runner.reconcileUnknown` | [用法](../../docs/usage/function/runner.md#reconciliation) |

需要原始输入时从可信服务端调用 `runner.getWithInput`。更新执行库前阅读 [节点排空](../../docs/usage/operations/nodes.md) · [Podman](../../docs/usage/development/ai-acp.md#nested-rootless-podman)

[全部接口、参数与示例](../../docs/usage/function/runner.md#api-reference) · [排查任务失败但业务已经写入的情况](../../docs/usage/data/runner.md#event-write-failure)

## 数据结构

查看[数据结构](../../docs/usage/data/runner.md)，了解持久任务、执行租约、事件、工作区和容器产物。

滚动升级时先在本节点调用 `runner.drain()`，通过 `runner.nodes()` 确认该代次没有在途任务后再关闭。管理端用 `runner.stats()` 查看积压和清理速度，参考[并发实测](../../docs/usage/function/runner.md#监控和复测并发容量)选择进程数。

## 开发测试

在仓库根目录执行（PowerShell 使用 `pnpm.cmd`）。SQLite 验证任务流程，PostgreSQL/MySQL 验证跨节点归属，Podman/Docker 验证真实容器限制、取消和产物。`HAI_TEST_CONTAINER_ENGINE` 可选择容器引擎；数据库测试还需可用的 Docker 兼容 Testcontainers 接口。`HAI_TEST_RUNNER_ARTIFACT_IMAGE` 指定预先构建的测试工具镜像，启用产物和跨节点预热测试。

```sh
pnpm --filter @h-ai/runner typecheck
pnpm --filter @h-ai/runner lint
pnpm --filter @h-ai/runner build
pnpm --filter @h-ai/runner test
```

## 许可证

Apache-2.0
