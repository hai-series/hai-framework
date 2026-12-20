# hai Framework

**用 TypeScript 创建带认证和权限的应用，按需接入 AI，再把同一套服务交付到 Web、移动端和桌面端。**

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm 最新版](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml)
[![Documentation website](https://github.com/hai-series/hai-framework/actions/workflows/pages.yml/badge.svg?branch=main)](https://framework.hai-infra.com/)
[![License](https://img.shields.io/github/license/hai-series/hai-framework)](LICENSE)

[查看模板实景](https://framework.hai-infra.com/#template-previews) · [在线手册](https://framework.hai-infra.com/docs/) · [仓库手册](docs/usage/README.md) · [发布记录](https://github.com/hai-series/hai-framework/releases/latest)

## 创建第一个应用

准备 Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` 和 pnpm `>=12.11.2`。在 Windows PowerShell 中使用 `pnpm.cmd`。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

这会创建 Web 前端、Node 服务和两端共用的 API 契约。CLI 默认安装依赖并初始化 Git。打开终端显示的 Web 地址，用 `admin` 登录。初始随机密码在工程根目录 `.env.dev.local` 的 `HAI_ADMIN_DEFAULT_PASSWORD` 中，登录后可从头像菜单打开个人资料并更换密码。 [环境要求](docs/usage/overview/environment.md) · [快速开始](docs/usage/getting-started/README.md)

`@latest` 跟随 npm 发布标签。团队要复现同一版本时，先用 `pnpm view @h-ai/cli@latest version` 查询，再在命令中填写返回的版本。

### 选择适合的模板

| 你要做的应用            | 创建选项                           | 生成内容                                                   |
| ----------------------- | ---------------------------------- | ---------------------------------------------------------- |
| 共享 API 的多端业务系统 | `--type fullstack --frontends web` | Node 服务、共享契约、所选客户端。还可选 `app` 和 `desktop` |
| 独立后端                | `--type api`                       | Node 服务与可单独引用的接口契约                            |
| 同源管理后台            | `--type admin`                     | SvelteKit、登录和管理界面                                  |
| 企业官网或产品站        | `--type website`                   | SvelteKit 站点，默认 SSR，可配置静态构建                   |
| 移动网站或原生应用      | `--type h5` / `--type mobile-app`  | SvelteKit 移动网页 / Capacitor 客户端                      |

各模板按自身需要安装依赖。AI、支付、向量库和数据处理按需添加。小程序选项提供预留说明，原生安装包需要对应平台工具链。 [模板与目录](docs/usage/getting-started/create.md#project-layout) · [原生构建](docs/usage/getting-started/build.md#native-builds)

## 为什么选择 hai

| 特点                                 | 在工程里怎么用                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **AI 同时参与开发和应用运行**        | 生成工程附带 `AGENTS.md`、模块 Skills 和验证流程。应用可组合模型调用、MCP 工具、RAG、会话记忆、图像和语音；通过 ACP 接入本机、容器或远程智能体。 |
| **配置决定数据和服务接在哪里**       | 在 YAML 与 `HAI_*` 环境变量中配置连接、模型和策略。按模块切换 SQLite/PostgreSQL/MySQL、Memory/Redis、Local/S3，启动时由 Schema 校验实际配置。    |
| **认证、授权和审计在同一工程里配套** | 使用 IAM 会话和 RBAC，为账号管理、业务操作和审计查询分配不同角色。Crypto 提供 SM2/SM3/SM4 及应用层传输加密能力，服务端执行访问与权限判断。       |
| **共享接口契约，支持私有部署**       | 服务端和各客户端共用输入输出类型。可经 SSH 发布或生成服务器本地离线包，按服务增量更新，失败时按发布基线恢复服务与配置。                          |

![Fullstack 工程中开发规范、Web／移动／桌面客户端、接口契约与业务模块的关系](docs/images/framework-overview.zh-CN.svg)

### 看三个正在使用这些能力的界面

| AI 实验台                                                      | Fullstack 管理台                                                      | 用户反馈诊断                                                    |
| -------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------- |
| 模型对话与当前主体的记忆                                       | 账号、角色、配置和审计分工                                            | 处理人员查看已遮挡输入的操作回放                                |
| ![AI 实验台的模型对话和记忆](docs/images/runtime-ai.zh-CN.png) | ![Fullstack 管理台的用户管理](docs/images/runtime-identity.zh-CN.png) | ![反馈详情中的脱敏回放](docs/images/runtime-feedback.zh-CN.png) |
| [AI 接入指南](docs/usage/development/ai.md)                    | [身份与权限指南](docs/usage/development/authentication.md)            | [反馈与排查指南](docs/usage/operations/feedback.md)             |

截图使用演示账号与数据。[Agent 工作台](apps/agent/README.md)进一步展示如何让智能体在受管工作区里执行任务，续读多节点事件，经授权运行工具并保存可编辑的成果。

### 从本地构建到发布

在配置好 `hai.json`、目标环境和所需部署凭据的项目中，可先构建镜像并检查发布计划。

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
```

计划列出目标、服务及恢复条件。确认后执行 `pnpm run deploy --env prod`。加 `--services` 可选择增量发布的服务，加 `--bundle-only` 可生成离线包。数据库迁移和支付等外部操作需单独准备恢复方案。 [构建与部署指南](docs/usage/operations/deployment.md) · [交付流程图](docs/images/delivery-flow.zh-CN.svg)

## 按领域查找模块

在已有项目中可按需安装 `@h-ai/*`。CLI 生成项目也可用 `hai add <module>` 添加受支持的模块。每个模块 README 都链接到依赖顺序、可运行的接入示例、配置、API 和数据归属。

| 领域       | 模块                                                                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 基础与安全 | [core](packages/core/README.md) 配置、日志与结果 · [crypto](packages/crypto/README.md) 密码与加密 · [iam](packages/iam/README.md) 认证、会话和 RBAC                                                                                                                      |
| 数据       | [reldb](packages/reldb/README.md) SQL 与事务 · [cache](packages/cache/README.md) 缓存与锁 · [storage](packages/storage/README.md) 文件存储 · [vecdb](packages/vecdb/README.md) 向量检索 · [datapipe](packages/datapipe/README.md) 文本处理与分块                         |
| AI 与工具  | [ai](packages/ai/README.md) 模型、MCP、RAG、记忆、多模态、A2A 和 ACP · [tools](packages/tools/README.md) 工具定义与授权 · [runner](packages/runner/README.md) 持久任务与容器执行 · [tools-runner](packages/tools-runner/README.md) 工具任务与可恢复回执                  |
| 业务与运营 | [feedback](packages/feedback/README.md) 反馈诊断 · [audit](packages/audit/README.md) 审计与告警 · [reach](packages/reach/README.md) 消息触达 · [scheduler](packages/scheduler/README.md) 定时任务 · [payment](packages/payment/README.md) 支付                           |
| 接口与多端 | [api-contract](packages/api-contract/README.md) 共享契约 · [serv](packages/serv/README.md) Hono/oRPC 服务 · [api-client](packages/api-client/README.md) 类型化客户端 · [kit](packages/kit/README.md) SvelteKit 集成 · [capacitor](packages/capacitor/README.md) 原生桥接 |
| 界面与交付 | [ui](packages/ui/README.md) Svelte 组件与主题 · [cli](packages/cli/README.md) 创建、生成与升级 · [deploy](packages/deploy/README.md) Vercel 与 Docker SSH 交付                                                                                                           |

有生命周期的模块按依赖顺序 `init → use → close`，返回 `HaiResult` 的调用先判断 `success`。契约、工厂和组件各有入口与使用方式。 [模块功能索引](docs/usage/function/README.md)

## 按角色阅读文档

| 你的任务             | 阅读路线                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| 评估和创建应用       | [框架概览](docs/usage/overview/README.md) → [快速开始](docs/usage/getting-started/README.md)       |
| 跟做完整示例         | [构建订单运营台](docs/usage/getting-started/tutorial.md)                                           |
| 实现业务或接入智能体 | [按业务场景开发](docs/usage/development/README.md) → [模块 API](docs/usage/function/README.md)     |
| 管理配置、部署和排查 | [配置与默认值](docs/usage/configuration/README.md) → [发布与运维](docs/usage/operations/README.md) |
| 维护框架或与 AI 协作 | [工程规范](AGENTS.md) → [AI 文档入口](LLMS.txt) → [贡献指南](docs/usage/governance/README.md)      |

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
