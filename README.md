<a id="hai-framework"></a>

# <img src="assets/brand/hai.svg" width="80" height="40" align="middle" alt="Hai" /> Framework

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm 最新版](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)

**Hai 是用 TypeScript 构建 AI 全栈应用的开源框架。** Web、移动端和桌面端共用 Svelte 页面，通过同一份 API 契约调用 Node.js 服务。你可以先在页面查询订单，再让 AI 助手通过授权工具调用同一条查询。

[新建应用](#first-app) · [多端预览](#clients) · [订单教程](#fullstack) · [AI 工具](#ai-agent) · [接入一个包](docs/usage/getting-started/package.md) · [在线手册](https://framework.hai-infra.com/docs/) · [版本与迁移](CHANGELOG.md)

<a id="first-app"></a>

## 创建第一个应用

准备 Git、Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` 和 pnpm `>=12.31.0`。在 Windows PowerShell 中使用 `pnpm.cmd`。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

CLI 会安装依赖、初始化 Git，并创建 Web 前端、独立的 Node.js 服务和共享契约。

1. 打开终端显示的 Web 地址，用 `admin` 登录。初始密码由 CLI 随机生成，保存在项目根目录 `.env.dev.local` 的 `HAI_ADMIN_DEFAULT_PASSWORD` 中。
2. 在「用户管理」搜索 `admin`，确认列表返回自己的账号。从头像菜单进入个人设置，修改初始密码。

[环境要求](docs/usage/overview/environment.md) · [跟踪第一次请求](docs/usage/getting-started/README.md#project-layout) · [排查启动问题](docs/usage/getting-started/README.md#troubleshooting)

<a id="为什么选择-hai"></a>
<a id="看三个正在使用这些能力的界面"></a>
<a id="clients"></a>

## 一个项目，三个客户端

上面的命令只生成 Web 客户端。创建时把 `--frontends web` 换成 `--frontends web,app,desktop`，即可在一个工程里同时生成三个客户端。它们共用 `*-shared` 包中的页面、菜单和 API 调用。

![同一个 Fullstack 工程的三个客户端。Web 使用用户表格，手机上改为用户卡片，桌面端展示角色管理。](docs/usage/images/terminals.zh-CN.png)

浏览器预览中，用户列表在宽屏上显示为表格，在手机上显示为卡片。右侧是桌面端的角色管理。原生构建分别使用 Capacitor 和 Tauri。

[查看工程目录](docs/usage/getting-started/create.md#project-layout) · [准备移动端和桌面端工具链](docs/usage/getting-started/build.md#native-builds)

<a id="用一笔订单理解-hai"></a>
<a id="fullstack"></a>

## 在生成的应用中增加订单页

[订单运营台教程](docs/usage/getting-started/tutorial.md)从 Fullstack 模板开始，用 [`CrudPage`](docs/usage/getting-started/kit.md#order-page) 搭建订单页。给演示客户录入一本 12.50 元的方格笔记本。刷新后按订单尾号搜索，打开详情核对完整编号。

![订单号首列只显示末六位，随后是客户、商品、数量、订单金额和下单时间。第一笔是 12.50 元的方格笔记本。](docs/usage/images/fullstack-order.zh-CN.png)

1. **定义一次输入和返回值。** 在[共享契约](docs/usage/getting-started/serv.md)中用 Zod 定义订单。`amountCents` 只能传正整数，12.50 元写成 `1250`。客户端得到调用类型，服务端按同一规则校验。
2. **在服务端决定谁能写。** 业务操作员提交后得到订单号。审计管理员有查询权，尝试[直接调用创建接口](docs/usage/getting-started/kit.md)会得到 `success: false` 和 `error.httpStatus: 403`。
3. **让助手也能查这笔订单。** [把金额查询封装成只读工具](docs/usage/getting-started/acp-tools.md#order-chat)，由服务端核验查询权限。工具只返回订单号和金额，客户姓名留在服务端。

[查看权限流程图](docs/usage/images/order-flow.zh-CN.svg) · [添加事务、审计和通知](docs/usage/getting-started/develop.md) · [从构建到部署](docs/usage/operations/deployment.md)

<a id="ai-agent"></a>

## 让 AI 解释一周的订单量

[Hai Agent](apps/agent/README.md) 是独立应用，需要另行配置模型和执行环境。将订单查询注册为只读工具后，用户可以直接问「哪天的订单最多？」再展开工具记录，核对查询条件和绘图数据。

![Hai Agent 在对话中绘制一周订单量，右侧显示查询订单和绘制图表两次工具调用](docs/usage/images/runtime-agent.zh-CN.png)

_工作台截图，使用示例数据和模拟工具回执。周六 168 单，比周五多 63 单，增长 60%。_

[运行 Hai Agent](docs/usage/function/agent.md#quick-start) · [查看 AI 实验台](docs/images/runtime-ai.zh-CN.png) · [给订单系统接入 AI](docs/usage/getting-started/acp-tools.md) · [模型接入](docs/usage/function/ai.md#chat) · [RAG](docs/usage/function/ai.md#rag) · [MCP](docs/usage/function/ai.md#mcp) · [ACP](docs/usage/development/ai-acp.md#agent-compatibility)

## 选择适合的模板

| 你要做的应用            | 创建选项                           | 生成内容                                                   |
| ----------------------- | ---------------------------------- | ---------------------------------------------------------- |
| 共享 API 的多端业务系统 | `--type fullstack --frontends web` | Node 服务、共享契约、所选客户端。还可选 `app` 和 `desktop` |
| 独立后端                | `--type api`                       | Node 服务与可单独引用的接口契约                            |
| 同源管理后台            | `--type admin`                     | SvelteKit、登录和管理界面                                  |
| 企业官网或产品站        | `--type website`                   | SvelteKit 站点，默认 SSR，可配置静态构建                   |
| 移动网站或原生应用      | `--type h5` / `--type mobile-app`  | SvelteKit 移动网页 / Capacitor 客户端                      |

各模板按自身需要安装依赖。AI、支付、向量库和数据处理按需添加。小程序选项提供预留说明，原生安装包需要对应平台工具链。 [模板与目录](docs/usage/getting-started/create.md#project-layout) · [原生构建](docs/usage/getting-started/build.md#native-builds)

`@latest` 跟随 npm 发布标签。团队要复现同一版本时，先用 `pnpm view @h-ai/cli@latest version` 查询，再在命令中填写返回的版本。

工程内的 `AGENTS.md` 和 Skills 标明接口契约、调用位置和验证命令，方便编码助手跟随项目规范。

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

计划列出目标、服务及恢复条件。确认后执行 `pnpm run deploy --env prod`。加 `--services` 可选择增量发布的服务，加 `--bundle-only` 可生成离线包。数据库迁移和支付等外部操作需单独准备恢复方案。 [构建与部署指南](docs/usage/operations/deployment.md) · [高可用部署与故障演练](examples/deployment/ha/README.md) · [交付流程图](docs/images/delivery-flow.zh-CN.svg)

[反馈排查](docs/usage/operations/feedback.md) · [操作回放](docs/images/runtime-feedback.zh-CN.png) · [贡献指南](docs/usage/governance/README.md) · [生产发布检查](docs/usage/governance/verification.md#production-release) · [LLMS.txt](LLMS.txt)

[查看模板实景](https://framework.hai-infra.com/#template-previews) · [仓库手册](docs/usage/README.md) · [品牌素材](assets/brand/) · [发布记录](https://github.com/hai-series/hai-framework/releases/latest)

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

CI 分阶段验证类型、构建、运行和浏览器流程。根目录的 `pnpm e2e` 包含脚手架和部署 SDK。[CLI 部署集成](docs/usage/governance/verification.md#repository-deployment-tests)另跑 `pnpm --filter @h-ai/cli test:deploy-gates`。

Linux 验证任务按需下载完整或精简的 zstd 构建包，固定中间件镜像仅在下载遇到临时故障时重试。原生打包由独立工作流验证。真实容器、中间件、模型和设备验收的环境条件与证据见 [CI 说明](.agents/instructions/ci.md) 和 [验证说明](docs/usage/governance/verification.md)。CI 在运行 [Tools 作业测试](packages/tools/README.md#开发测试) 前单独安装固定版本的预览编译器。

## 许可证

[Apache-2.0](LICENSE)
