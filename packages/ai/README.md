# @h-ai/ai

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

AI 能力模块，提供统一的 `ai` 服务对象，覆盖 LLM 对话、文生图、工具调用、MCP、Embedding、记忆、检索/RAG、知识库、上下文管理、文件解析、Rerank、语音（ASR/TTS）、A2A 与 ACP。Node.js 侧通过 `ai.init()` 初始化，浏览器侧通过应用 API 和客户端访问。

工具定义与执行由 [Tools](../tools/README.md) 统一提供；`ai.tools.adapt` 负责模型协议，`createBuiltinTools` 包装图片、语音、文档改写及可选完整网址视频，`createMcpTools/createBroker` 复用现有 MCP。工厂不立即执行模型，启用集合、资源权限与 Runner 仍由宿主装配。见 [AI 工具指南](../cli/templates/skills/hai-ai/tools.md)。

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

用 `session.steer` 给运行中的任务追加指令。没有原生注入能力的适配器会排队续轮，调用方应按返回的投递状态展示。

可选的 `execution.nodeId` 只用于顶层 Worker。部署端必须用 `acpPolicy.allowNode(scope, agentId, nodeId)` 批准，默认拒绝，共享模式还要允许共享主体。审批和表单通过 `approvals.respond`、`elicitations.respond` 提交。以数据库时间计，同一主体对同一编号、同一内容在 24 小时内重试得到原 `{ id, acceptedAt }`，不同内容返回 `ACP_CONFLICT`。接收不代表授权生效，执行端还会重新检查权限。消费后只保留归属、摘要和回执时间，过期分批清理。

断线续读用 `scoped.tasks.eventsPage`。保存执行标识和最后序号，遇到 `cursorExpired` 时清空旧进度并从头重读。

[查 API 清单](../../docs/usage/function/ai.md#api-reference)，包含调用入口、输入、返回值和用法。
私有文件可在 [Node 本地解析](../../docs/usage/function/ai.md#bounded-local-files)。模型流可预览指定 JSON 字段，[浏览器录音](../../docs/usage/function/ai.md#browser-recording)支持麦克风生命周期和有界 WAV 转换。

- 用共享 HTTP 契约提供聊天流、记忆编辑、图像和语音。 [扩展 HTTP 契约](../../docs/usage/function/ai.md#http-contract-extensions)
- 用 `await ai.audio.getCapabilities(...)` 查询当前目录中已登记的语音模型能力。 [Node 语音接入](../../docs/usage/function/ai.md#audio)
- 注册执行器后用 Serv 或 Kit 发布 A2A。订单助手从 `ai.a2a.getCallerIdentity(context)` 读取合作方身份和当前有效权限，再按该主体查询订单。 [发布与调用订单助手](../../docs/usage/function/ai.md#a2a-http-example)
- 通过 ACP 连接智能体，管理工作区与会话。 [ACP 接入](../../docs/usage/function/ai.md#acp)
- 受管 ACP 会话向工作台提供工具、计划和交互请求。 [事件与交互](../../docs/usage/development/ai-acp.md#managed-acp-interactions) · [Agent 支持清单](../../docs/usage/development/ai-acp.md#agent-compatibility)

- 可信宿主可使用 `ACPPlatformPolicy.openToolDisplay` 在已授权的独占文字轮次写入有序的应用展示事件。 [ACP](../../docs/usage/development/ai-acp.md#managed-tool-display)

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
