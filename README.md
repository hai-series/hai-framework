# Hai Framework

**用 TypeScript 构建 AI 全栈应用，一套业务覆盖 Web、移动端和桌面端。**

一份 API 契约连接 Svelte 页面和 Node.js 服务，三个客户端复用业务界面。把已有的查询封装成工具，用户就能在对话里查订单、看趋势、核对数据来源。

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm 最新版](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)

**[创建第一个应用](#first-app)** · [AI 智能体](#ai-agent) · [全栈示例](#fullstack) · [多端预览](#clients) · [单独接入一个包](docs/usage/getting-started/package.md)

![Hai 架构示意图。AI 智能体通过授权工具访问业务服务，Web、移动端和桌面端共用 API 与数据。](docs/usage/images/hai-framework.png)

<a id="为什么选择-hai"></a>
<a id="看三个正在使用这些能力的界面"></a>
<a id="ai-agent"></a>

## 让 AI 查资料、调工具、交付结果

“本周哪天订单最多？跟前一天比一比。” 在 [Hai Agent](apps/agent/README.md) 工作台里，用户可以直接在对话中切换柱状图和折线图，也可以展开右侧的工具记录，核对查询条件和统计结果。

![Hai Agent 在对话中绘制一周订单量，右侧显示查询订单和绘制图表两次工具调用](docs/usage/images/runtime-agent.zh-CN.png)

_工作台截图，使用示例数据和模拟工具回执。周六 168 单，比周五多 63 单，增长 60%。_

- **接入模型。** 用[统一的对话接口](docs/usage/function/ai.md#chat)接入 Chat Completions、OpenAI Responses 或 Anthropic Messages，按需返回流式文本或结构化结果。还可以接入[语音](docs/usage/function/ai.md#audio)和[图像](docs/usage/function/ai.md#images)。
- **让回答有据可查。** 将文件加入[知识库](docs/usage/function/ai.md#knowledge)，通过[检索增强生成（RAG）](docs/usage/function/ai.md#rag)让模型参考用户有权读取的片段。工作台展示引用来源，并按账号保存[记忆](docs/usage/function/ai.md#memory)。
- **让助手执行任务。** 把业务函数注册为[工具](docs/usage/getting-started/acp-tools.md#order-tool)，或连接 [MCP 服务](docs/usage/function/ai.md#mcp)。通过 ACP 接入 [Codex、DeepSeek Harness 等智能体](docs/usage/development/ai-acp.md#agent-compatibility)，在工作台审批操作、审阅代码差异、下载产物。

[运行 Hai Agent](docs/usage/function/agent.md#quick-start) · [查看 AI 实验台](docs/images/runtime-ai.zh-CN.png) · [给订单系统接入 AI](docs/usage/getting-started/acp-tools.md)

<a id="用一笔订单理解-hai"></a>
<a id="fullstack"></a>

## 一份 API 契约贯穿全栈

Fullstack 模板已接好登录、用户管理和角色权限。[订单运营台教程](docs/usage/getting-started/tutorial.md)带你在这个基础上增加第一项业务，从 Svelte 表单一直写到数据库。

![创建订单的请求流程。页面提交 1250 分，服务端校验输入和创建权限，业务操作员可以写入，审计管理员没有创建权限。](docs/usage/images/order-flow.zh-CN.svg)

1. **定义一次输入和返回值。** 在[共享契约](docs/usage/getting-started/serv.md)中用 Zod 定义订单。`amountCents` 只能传正整数，12.50 元写成 `1250`。客户端得到调用类型，服务端按同一规则校验。
2. **在服务端决定谁能写。** 业务操作员提交后得到订单号。审计管理员有查询权，尝试[直接调用创建接口](docs/usage/getting-started/kit.md)会得到 `success: false` 和 `error.httpStatus: 403`。
3. **让助手也能查这笔订单。** [把金额查询封装成只读工具](docs/usage/getting-started/acp-tools.md#order-chat)，由服务端核验查询权限。工具只返回订单号和金额，客户姓名留在服务端。

[查看订单页面](docs/usage/images/fullstack-order.png) · [添加事务、审计和通知](docs/usage/getting-started/develop.md) · [从构建到部署](docs/usage/operations/deployment.md)

<a id="clients"></a>

## 同一个项目，交付三个终端

把页面、菜单、语言资源和 API 调用放在 `*-shared` 包里，三端连接同一个 Node.js 服务。Web 直接在浏览器运行，移动端用 Capacitor 构建 Android 和 iOS 应用，桌面端用 Tauri 打包到 Windows、macOS 和 Linux。

![同一个 Fullstack 工程的三个客户端。Web 使用用户表格，手机上改为用户卡片，桌面端展示角色管理。](docs/usage/images/terminals.zh-CN.png)

_三个客户端的浏览器预览。左边和中间是同一张用户管理页在不同宽度下的布局，右边是桌面端的角色管理页。_

创建项目时用 `--frontends web,app,desktop` 一次生成三端，也可以只选需要的客户端。[查看工程目录](docs/usage/getting-started/create.md#project-layout) · [准备移动端和桌面端工具链](docs/usage/getting-started/build.md#native-builds)

<a id="first-app"></a>

## 创建第一个应用

准备 Git、Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` 和 pnpm `>=12.11.2`。在 Windows PowerShell 中使用 `pnpm.cmd`。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

这会创建 Web 前端、Node 服务和两端共用的 API 契约。CLI 默认安装依赖并初始化 Git。打开终端显示的 Web 地址，用 `admin` 登录。初始随机密码在工程根目录 `.env.dev.local` 的 `HAI_ADMIN_DEFAULT_PASSWORD` 中，登录后可从头像菜单打开个人资料并更换密码。 [环境要求](docs/usage/overview/environment.md) · [快速开始](docs/usage/getting-started/README.md)

在「用户管理」搜索 `admin`，找到自己的记录，就完成了第一次查询。接着可以[跟踪请求的处理过程](docs/usage/getting-started/README.md#project-layout)。如果应用没能启动，请查看[启动排查](docs/usage/getting-started/README.md#troubleshooting)。

`@latest` 跟随 npm 发布标签。团队要复现同一版本时，先用 `pnpm view @h-ai/cli@latest version` 查询，再在命令中填写返回的版本。

生成工程中的 `AGENTS.md` 和 Skills 会指引编码助手找到接口契约、调用方和验证命令。上文展示的 [Hai Agent](apps/agent/README.md) 是独立应用，需另行配置模型和执行环境。

## 选择适合的模板

| 你要做的应用            | 创建选项                           | 生成内容                                                   |
| ----------------------- | ---------------------------------- | ---------------------------------------------------------- |
| 共享 API 的多端业务系统 | `--type fullstack --frontends web` | Node 服务、共享契约、所选客户端。还可选 `app` 和 `desktop` |
| 独立后端                | `--type api`                       | Node 服务与可单独引用的接口契约                            |
| 同源管理后台            | `--type admin`                     | SvelteKit、登录和管理界面                                  |
| 企业官网或产品站        | `--type website`                   | SvelteKit 站点，默认 SSR，可配置静态构建                   |
| 移动网站或原生应用      | `--type h5` / `--type mobile-app`  | SvelteKit 移动网页 / Capacitor 客户端                      |

各模板按自身需要安装依赖。AI、支付、向量库和数据处理按需添加。小程序选项提供预留说明，原生安装包需要对应平台工具链。 [模板与目录](docs/usage/getting-started/create.md#project-layout) · [原生构建](docs/usage/getting-started/build.md#native-builds)

<a id="按领域查找模块"></a>

## 已有 TypeScript 项目

单独安装 `@h-ai/cache`，用内存后端读回 `Alice`，再根据共享需求选择 Redis。也可以从共享 API、登录鉴权、SQL 事务或模型检索开始。

[在现有项目接入一个包](docs/usage/getting-started/package.md) · [按任务选包](docs/usage/reference/README.md)

## 配置与环境变量

先查[模块配置文件与变量前缀](docs/usage/configuration/README.md#file-map)，再到[根目录变量总表](.env.example)搜索变量名。仓库示例各自读取应用目录中的环境文件。例如只想调整本机 Agent 开发日志，在 `apps/agent/.env.dev.local` 写入 `HAI_CORE_LOGGING_LEVEL=info`，重启 `pnpm --filter agent dev`。进程中已设置的同名变量优先。

维护本仓库时，先构建涉及的模块，再运行 `pnpm generate:env` 更新清单和示例，用 `pnpm check:env` 核对结果。实际生效值还取决于[环境文件优先级和应用启动代码](docs/usage/configuration/runtime.md#sources)。

<a id="按角色阅读文档"></a>

## 从本地构建到发布

在配置好 `hai.json`、目标环境和所需部署凭据的项目中，可先构建镜像并检查发布计划。

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
```

计划列出目标、服务及恢复条件。确认后执行 `pnpm run deploy --env prod`。加 `--services` 可选择增量发布的服务，加 `--bundle-only` 可生成离线包。数据库迁移和支付等外部操作需单独准备恢复方案。 [构建与部署指南](docs/usage/operations/deployment.md) · [交付流程图](docs/images/delivery-flow.zh-CN.svg)

[反馈排查](docs/usage/operations/feedback.md) · [操作回放](docs/images/runtime-feedback.zh-CN.png) · [贡献指南](docs/usage/governance/README.md) · [LLMS.txt](LLMS.txt)

[查看模板实景](https://framework.hai-infra.com/#template-previews) · [在线手册](https://framework.hai-infra.com/docs/) · [仓库手册](docs/usage/README.md) · [发布记录](https://github.com/hai-series/hai-framework/releases/latest)

[![CodeQL](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml)
[![Documentation website](https://github.com/hai-series/hai-framework/actions/workflows/pages.yml/badge.svg?branch=main)](https://framework.hai-infra.com/)
[![License](https://img.shields.io/github/license/hai-series/hai-framework)](LICENSE)

## 开发测试

仓库用 pnpm 管理。`packages/*` 是框架包，`apps/*` 是示例应用与官网，`packages/cli/templates/` 是应用模板及随工程交付的 Skills。

```sh
pnpm install --frozen-lockfile
pnpm --filter admin-console dev
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter @h-ai/cli test:scaffold-gates
```

CI 按阶段验证类型、构建、运行和浏览器流程；原生打包由独立工作流验证。真实容器、中间件、模型和设备验收的环境条件与证据见 [CI 说明](.agents/instructions/ci.md) 和 [验证说明](docs/usage/governance/verification.md)。CI 在运行 [Tools 作业测试](packages/tools/README.md#开发测试) 前单独安装固定版本的预览编译器。

## 许可证

[Apache-2.0](LICENSE)
