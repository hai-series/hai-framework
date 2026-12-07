# @h-ai/tools-runner

[简体中文](./README.md) | [English](./README.en.md) | [日本語](./README.ja.md)

[框架首页](../../README.md) · [Tools](../tools/README.md) · [Runner](../runner/README.md) · [AI 智能体](../ai/README.md)

Tools Runner 是“工具”和“Runner”之间的适配层：向下用 `@h-ai/tools` 定义、校验和授权工具，用 `@h-ai/runner` 的持久队列和固定容器执行；向上给 ACP/Agent 工作台、HTTP 路由和 AI 内置工具编排提供可恢复的调用回执。任务、事件和结果沿用 Runner 的表，产物字节由宿主文件接口保存。

```text
ACP/Agent 工作台、HTTP 路由、AI 内置编排
        │  catalog / submit / inspect / cancel / invoke
Tools Runner（服务、目录、两阶段授权、回执投影）
        │  tools.define / registry、runner.submit / get / events
@h-ai/tools  +  @h-ai/runner（RelDB、容器、额度）
```

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
```

[依赖与接入顺序](../../docs/usage/function/tools-runner.md#module-dependencies) · [提交工具任务、用回执续查并验证取消](../../docs/usage/function/tools-runner.md#quick-start)

## 配置清单

配置分两层：服务 ID、工具集合、启用范围和授权策略写在 `createService` 参数里；容器环境、节点、容量和保留期由注入的 Runner 管理。 [Tools Runner 配置](../../docs/usage/configuration/tools-runner.md) · [Runner 配置](../../docs/usage/configuration/runner.md)

## 功能说明

[查 API 清单](../../docs/usage/function/tools-runner.md#api-reference)

- `toolsRunner.createService(options)`：把工具集合变成可提交、查询、恢复和取消的服务；目录与授权分离，提交和执行各查一次授权。 [工具服务](../../docs/usage/function/tools-runner.md#services)
- `toolsRunner.createJobTools(options)`：组装文档、Office、OCR、浏览器、网页、预览和视频容器工具；镜像由部署方准备，环境能力必须匹配。 [容器作业工具](../../docs/usage/function/tools-runner.md#job-tools)
- `toolsRunner.runDocumentJob(input)` 在现有 Runner 处理器中执行固定离线文档作业，容器关闭后返回文本或待发布文件。 [容器作业工具](../../docs/usage/function/tools-runner.md#job-tools)
- 嵌套编排：一个外层工具可以 `invoke` 多个容器作业，例如 `website_video` 组合 `web_capture` 与 `video_render`。 [视频编排](../../docs/usage/function/tools-runner.md#website-video)
- 真实接入：agent 应用把服务投影成工作台 HTTP 与 MCP 入口，ACP 会话里的 agent 通过 MCP broker 调用同一套工具。 [工作台接入](../../docs/usage/function/tools-runner.md#agent-workbench)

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
