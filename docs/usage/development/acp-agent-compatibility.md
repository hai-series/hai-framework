# ACP Agent 支持矩阵

[ACP 智能体、工作区与工程会话](ai-acp.md) · [ACP Registry](https://agentclientprotocol.com/get-started/registry)

适用于采用 **ACP v1** 的 Hai 集成。清单记录 Agent 的接入入口、可查证的交互能力和当前验证范围。表中 Registry 版本是 2026 年 11 月 30 日的分发快照，Hai 镜像版本以仓库的 [Agent 镜像清单](../../../packages/ai/models/agents/README.md) 为准。

## Hai 内置接入

下表的实测来自仓库固定版本的本地镜像。验证在禁用网络的临时容器中通过 stdio 进行，覆盖 `initialize` 和 `session/new`。Codex 和 Goose 使用指向本机的测试模型配置创建会话，并收到 `session/close` 的成功响应。模型输出及相关 UI 控件的验证另见下文。

| Agent 与版本 | Hai 接入与认证 | 本地实测 | 其他已知能力与依据 |
| --- | --- | --- | --- |
| Codex CLI `0.165.0` 与 `codex-acp` `2.5.0` | `adapter: codex`，由 ACP 项目适配器启动 Codex App Server。Hai 接入 Responses 模型及其凭据。 | ACP v1 握手和会话创建、关闭成功。会话返回模型和模式选项，并发送斜杠命令列表。握手声明列表、加载和恢复。 | 适配器文档列出思考、工具调用、文件变更、终端输出、计划和授权。AIR 紧凑差异和后台终端管理需要各自的扩展协商。 [固定版本文档](https://github.com/agentclientprotocol/codex-acp/blob/v2.5.0/README.md) |
| DeepSeek Harness `0.2.1-rc.5` | `adapter: deepseek-harness`，`dsh --profile acp`，由 Hai 提供所选模型及凭据。 | ACP v1 握手和会话创建成功，返回模型和推理级别。`agentInfo.version` 报告 `0.0.1`，CLI `--version` 报告镜像固定版本。握手声明列表、恢复和关闭。 | 仓库有针对固定版本的本地模型夹具验收，覆盖文本输出、恢复及受管审批路径。 [固定版本发布](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.1-rc.5)、[原生测试](../../../packages/ai/tests/ai-acp-native.e2e.test.ts)、[受管测试](../../../packages/ai/tests/ai-acp-managed-native.e2e.test.ts) |
| Goose `1.57.0` | `adapter: goose`，`goose acp` 走 stdio，由 Hai 注入模型供应商与凭据。`goose serve` 的远程地址可通过 `custom-service` 接入。 | ACP v1 握手和会话创建、关闭成功，返回模式、模型和推理级别。握手声明列表和加载。 | 上游提供 HTTP 和 WebSocket 接入。仓库有远程工程工具、授权和恢复的真实模型验收用例，需要已配置的模型凭据和镜像。 [固定版本文档](https://github.com/aaif-goose/goose/blob/v1.57.0/documentation/docs/gdk/acp/index.md)、[远程验收](../../../packages/ai/tests/ai-acp-goose.e2e.test.ts) |

## 通过通用 ACP 接入

这些 Agent 有公开的 ACP 入口。本轮核对了 Registry 和上游文档。使用 Hai 时，从 `embedded` 加 `adapter: generic` 的 stdio 接入开始，在 `command` 和 `args` 填入对应入口，留空 `modelIds`，并沿用各自 CLI 的登录及模型配置。下列交互有上游依据，Hai 环境中的端到端交互待验证。远程接入见 [ACP 运行模式和传输](ai-acp.md#选择运行模式和传输)。

| Agent 与 Registry 版本 | ACP 入口与认证 | 上游文档列出的交互 |
| --- | --- | --- |
| Claude Agent `0.113.0` | ACP 项目的 `claude-agent-acp`，基于 Claude Agent SDK。使用 Claude 登录或供应商凭据。 | 工具、授权、计划清单、终端和斜杠命令。紧凑差异通过 AIR 扩展协商。 [适配器文档](https://github.com/agentclientprotocol/claude-agent-acp) |
| Cursor CLI `2026.11.22` | `agent acp`，通过 `cursor_login` 或 CLI 的 API key/令牌认证。 | 流式回答、授权、会话加载和取消。问答、计划审批及待办更新使用 Cursor 扩展方法。 [Cursor ACP 文档](https://cursor.com/docs/cli/acp) |
| GitHub Copilot CLI `1.0.117` | `copilot --acp --stdio`，使用 Copilot CLI 登录或令牌。ACP 接入处于公开预览。 | 流式文本和斜杠命令列表。命令菜单以 `available_commands_update` 下发的条目为准。 [Copilot CLI ACP 文档](https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server) |
| Google Antigravity CLI `1.5.2` | `agy acp`，支持已有 CLI 登录或文档列出的账号/API 凭据。 | 工具、Diff、授权、斜杠命令、表单、模型及推理级别、会话列表与恢复、取消。可用模型取决于账号和客户端。 [Antigravity ACP 文档](https://antigravity.google/docs/ide/extensions/acp/) |
| OpenCode `2.4.3` | `opencode acp`，使用 OpenCode 已配置的模型提供方。 | 工具、Diff、授权、表单、模型和模式、斜杠命令、会话列表与恢复、取消。 [OpenCode ACP 文档](https://opencode.ai/docs/cli/acp/) |
| Qwen Code `0.29.1` | `qwen --acp`，使用 Qwen Code 的模型认证。 | 官方命令文档确认 ACP 启动与会话登记。该版本源码包含流式回答和工具状态更新。 [Qwen Code 命令文档](https://qwenlm.github.io/qwen-code-docs/en/users/features/commands/)、[认证](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/)、[固定版本事件源码](https://github.com/QwenLM/qwen-code/tree/v0.29.1/packages/cli/src/acp-integration/session/emitters) |
| Kimi Code `2.8.1` | `kimi acp`，复用 Kimi Code CLI 已登录的账号。 | 流式文本、工具、计划、授权、`terminal/*`、表单、模型和模式、斜杠命令、会话列表与恢复、取消。 [Kimi Code ACP 方法覆盖](https://moonshotai.github.io/kimi-code/en/reference/kimi-acp) |
| Gemini CLI `0.71.1` | `gemini --acp`。Google 已将个人免费、Google AI Pro 和 AI Ultra 账户迁移至 Antigravity，Gemini CLI 仍面向符合条件的企业和既有 API 用法。 | 既有部署的兼容项。上游文档列出会话加载、取消、审批模式及模型切换。 [Gemini CLI ACP](https://geminicli.com/docs/cli/acp-mode/)、[Google 账户迁移说明](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals) |

## 本轮交互验收

受管 ACP 容器夹具验证了思考、计划、工具差异、终端输出、配置更新、表单回复、URL 完成通知和取消。工作台的 Chromium 测试验证了任务历史、断线恢复、授权与表单回执、斜杠命令、会话配置、取消以及窄屏结果抽屉。浏览器回放可重复的事件，并生成桌面、暗色和窄屏截图。 [受管 ACP 夹具](../../../packages/ai/tests/ai-acp-managed.e2e.test.ts) · [历史与恢复验收](../../../apps/agent/e2e/agent-workspace.spec.ts) · [控件和截图验收](../../../apps/agent/e2e/acp-interactions.spec.ts)

## 如何验收某个控件

1. 用部署版本启动 Agent，记录 `initialize` 返回的协议版本和双方能力。对会话列表、加载、恢复等操作逐项确认声明。创建会话后读取 `configOptions`，根据实际返回显示模式、模型和参数选择。 [初始化](https://agentclientprotocol.com/protocol/v1/initialization)、[会话配置](https://agentclientprotocol.com/protocol/v1/session-config-options)
2. 在临时工程发起受控请求，记录实际到达的消息、思考、工具状态、Diff、计划和斜杠命令。单独触发授权及表单，检查拒绝、取消和回执。终端面板需要宿主提供输出及退出状态，还应单测 `terminal/*` 的能力协商。 [工具调用](https://agentclientprotocol.com/protocol/v1/tool-calls)、[Elicitation](https://agentclientprotocol.com/protocol/v1/elicitation)、[终端](https://agentclientprotocol.com/protocol/v1/terminals)
3. 验证取消后的最终状态，再检查恢复、权限及扩展项。记录实际模型版本和宿主接入方式。当前离线实测覆盖握手与会话元数据，工具、授权、Diff、计划、表单、终端与模型取消尚未针对这些上游版本逐项实测。仓库另有使用本地模型夹具的 [原生 ACP 测试](../../../packages/ai/tests/ai-acp-native.e2e.test.ts) 和需要真实模型凭据的 [OpenRouter 验收](../../../packages/ai/tests/ai-acp-openrouter.e2e.test.ts)。
