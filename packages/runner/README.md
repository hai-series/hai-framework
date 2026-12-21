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

`maxEventBytes` (512 KiB) 单条事件的 UTF-8 JSON 字节数。超限返回 `EVENT_LIMIT`，可改发摘要和引用。

## 功能说明

可信服务端可用 `runner.getWithInput` 读取提交输入与回执，用 `runner.listInputs` 扫描各状态的输入。默认按保留期自动清理。提交时选 `retentionMode: 'manual'` 后，由应用按执行代次调用 `runner.purge`。[输入读取和手动清理](../../docs/usage/function/runner.md#stored-inputs)

本版面向新执行库。表中新增 `execution_token` 和 `manual_retention`，初始化不会迁移旧表。共享执行库的 API 节点和执行节点须使用同一版表结构，禁止与旧节点混用。

断线续读用 `runner.eventsPage`。保存执行标识和最后序号，遇到 `cursorExpired` 时清空旧进度并从头重读。

[查 API 清单](../../docs/usage/function/runner.md#api-reference)，包含调用入口、输入、返回值和用法。

- 提交、查询、续读和取消：任务存在共享数据库里，页面断线后按执行编号或幂等键接着读。
- 分开部署：API 节点只提交，执行节点领取并写回结果；节点重启后按 `nodeId` 核验没结算的任务。
- 隔离执行：用固定镜像和资源上限运行命令，读回 `/output` 产物或抓取工作区快照。
- 工具任务与预热池：给高频工具单独预留并发和资源，并提前启动容器；失联任务在原节点核验后释放额度。
- Rootless Podman-in-Podman 在授权的 Codex 单轮任务内提供测试引擎和专属限额盘。 [配置与验收](../../docs/usage/development/ai-acp.md#nested-rootless-podman)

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
