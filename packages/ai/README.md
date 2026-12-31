# @h-ai/ai

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

从 Node.js 服务端调用模型，让对话引用文档、记住用户偏好或使用授权工具。浏览器通过应用 API 访问模型，长任务可交由 ACP 会话执行。

[框架首页](../../README.md) · [@h-ai/api-contract](../api-contract/README.md) · [@h-ai/core](../core/README.md) · [@h-ai/datapipe](../datapipe/README.md) · [@h-ai/reldb](../reldb/README.md) · [@h-ai/vecdb](../vecdb/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/ai
```

示例需要支持 Chat Completions 的测试凭据。

[依赖与接入顺序](../../docs/usage/function/ai.md#module-dependencies) · [用测试模型发起一次对话](../../docs/usage/function/ai.md#quick-start)

## 配置清单

生成的项目在 `config/_ai.yml` 中设置模型列表、模型名称和服务地址。应用启动代码读取该文件，把配置对象传给 `ai.init(config, options)`。

在[模块配置清单](../../docs/usage/configuration/ai.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

PostgreSQL 和 SQLite 可用 `ai.prepareSchema()` 预建关系表。运行账号通过 `ai.init(config, { schemaMode: 'validate' })` 只校验结构。受管 ACP 的审批与表单事件 `deadline`、回执 `acceptedAt` 和授权 `expiresAt` 均为 UTC 字符串。

浏览器中的 `ai.resolveModelEntry`、`ai.resolveAudioModel` 和 `ai.resolveImageModel` 只使用传入的配置和参数。只有服务端会在缺少配置时读取环境变量。

原生数据库记忆提取可用 `latestOnly` 限制同一主体的旧任务写入。PostgreSQL 无向量文本排序下推，网络库批量更新访问量。PostgreSQL 后台向量巡检遇到其他节点正在领取时，下一轮再检查。A2A 数据库快照与增量事件在同一事务提交，旧内联执行可继续读取。

[敏感表单](../../docs/usage/function/ai.md#acp-replies)使用 `elicitations.respond`，仅在原进程交付一次，回执不含输入。

关闭会先停止接单。若资源释放失败，`ai.close()` 会拒绝，再次调用会从失败步骤重试。

| 任务                 | 调用入口                | 专节                                                |
| -------------------- | ----------------------- | --------------------------------------------------- |
| 对话并读取回复       | `ai.llm.chat`           | [用法](../../docs/usage/function/ai.md#chat)        |
| 逐段显示输出         | `ai.llm.chatStream`     | [用法](../../docs/usage/function/ai.md#streams)     |
| 检索已发布的资料     | `ai.knowledge.retrieve` | [用法](../../docs/usage/function/ai.md#knowledge)   |
| 让模型使用已注册工具 | `ai.tools.adapt`        | [用法](../../docs/usage/function/ai.md#model-tools) |
| 以当前主体恢复会话   | `ai.acp.scoped`         | [用法](../../docs/usage/function/ai.md#acp)         |

[受管 ACP 事件交付与续读](../../docs/usage/function/ai.md#acp-event-storage)

[MCP](../../docs/usage/function/ai.md#mcp) · [A2A](../../docs/usage/function/ai.md#a2a) · [ACP](../../docs/usage/function/ai.md#acp-resume) · [Audio](../../docs/usage/function/ai.md#audio) · [Image](../../docs/usage/function/ai.md#images)

[全部接口、参数与示例](../../docs/usage/function/ai.md#api-reference)

## 数据结构

查看[数据结构](../../docs/usage/data/ai.md)，了解内置 DB Store、向量集合与原生记忆命名空间。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/ai typecheck
pnpm --filter @h-ai/ai lint
pnpm --filter @h-ai/ai test
pnpm --filter @h-ai/ai build
```

源码 JSDoc 的公开示例从实际包入口导入，内部工厂示例标记“模块内部上下文”，分别按真实声明编译。根目录执行 `pnpm check:jsdoc --package ai` 核验覆盖与示例类型；普通业务方法检查 HaiResult，流式与浏览器 AudioClient 保留显式抛错契约。

## 许可证

Apache-2.0
