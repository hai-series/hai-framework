# @h-ai/tools-runner

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tools Runner 是“工具”和“Runner”之间的适配层：向下用 `@h-ai/tools` 定义、校验和授权工具，用 `@h-ai/runner` 的持久队列和固定容器执行；向上给 ACP/Agent 工作台、HTTP 路由和 AI 内置工具编排提供可恢复的调用回执。任务、事件和结果沿用 Runner 的表，产物字节由宿主文件接口保存。

[框架首页](../../README.md) · [Tools](../tools/README.md) · [Runner](../runner/README.md) · [AI 智能体](../ai/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
```

[依赖与接入顺序](../../docs/usage/function/tools-runner.md#module-dependencies) · [提交工具任务、用回执续查并验证取消](../../docs/usage/function/tools-runner.md#quick-start)

## 配置清单

配置分两层：服务 ID、工具集合、启用范围和授权策略写在 `createService` 参数里；容器环境、节点、容量和保留期由注入的 Runner 管理。 [Tools Runner 配置](../../docs/usage/configuration/tools-runner.md) · [Runner 配置](../../docs/usage/configuration/runner.md)

## 功能说明

[连续浏览器操作](../../docs/usage/function/tools-runner.md#browser-session)通过 `toolsRunner.createBrowserSessionTools` 接入宿主隔离的浏览器。

显式指定幂等键后，取消等待仍保留共享任务。保存含 `id`、`key`、`revision` 的完整回执，用于查询和停止任务。旧回执需用 `find` 找回当前任务并核对。外部仅投影时仍可查状态，`eventsAvailable` 为 `false`。

| 任务           | 调用入口                    | 专节                                                       |
| -------------- | --------------------------- | ---------------------------------------------------------- |
| 装配工具服务   | `toolsRunner.createService` | [用法](../../docs/usage/function/tools-runner.md#services) |
| 提交并保留回执 | `service.submit`            | [用法](../../docs/usage/function/tools-runner.md#services) |
| 恢复进度       | `service.inspect`           | [用法](../../docs/usage/function/tools-runner.md#services) |
| 请求取消       | `service.cancel`            | [用法](../../docs/usage/function/tools-runner.md#services) |

[全部接口、参数与示例](../../docs/usage/function/tools-runner.md#api-reference)

## 数据结构

不新建表：工具任务沿用 Runner 的执行、事件、幂等记录和协调行，回执与 `ToolRun` 是运行时投影，产物字节存宿主存储。 [工具回执与数据边界](../../docs/usage/data/tools-runner.md) · [Runner 持久记录](../runner/README.md)

## 开发测试

在仓库根目录执行（PowerShell 使用 `pnpm.cmd`）。单元测试覆盖服务、幂等与容器作业；真实容器作业需要 Podman 或 Docker 和已构建的作业镜像。

```sh
pnpm --filter @h-ai/tools-runner typecheck
pnpm --filter @h-ai/tools-runner lint
pnpm --filter @h-ai/tools-runner build
pnpm --filter @h-ai/tools-runner test
```

## 许可证

Apache-2.0
