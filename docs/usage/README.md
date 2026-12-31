<a id="hai-framework-使用指南"></a>
<a id="不同职责如何开始"></a>
<a id="按今天要做的事开始"></a>

# Hai Framework 文档

用 Hai 和 TypeScript 构建 AI 全栈应用。Web、移动端和桌面端可以共用页面和 API。订单教程从 Web 端录单开始，带你把订单查询接入智能体，每次调用都要检查权限。

![三个客户端并排预览，Web 用户表格、手机用户卡片和桌面角色管理。](images/terminals.zh-CN.png)

[新建应用](getting-started/README.md) [接入一个包](getting-started/package.md) [查配置或 API](reference/README.md) [部署与排查](operations/README.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="start-by-task"></a>

## 按能力上手

- **AI 智能体**　[运行 Hai Agent](function/agent.md#quick-start)。在自己的应用里，让模型[查询订单金额](getting-started/acp-tools.md#order-chat)，或用[知识库检索](function/ai.md#rag)为回答提供依据。
- **全栈开发**　[定义订单契约和 API](getting-started/serv.md)，在 [Svelte 页面](getting-started/kit.md#order-page)提交订单，再[切换账号验证只读权限](getting-started/kit.md#verify-orders)。
- **多终端**　[选择 Web、移动和桌面客户端](function/cli.md#cli-projects-arguments)，在一个工程里共享页面和 API 调用，再[构建原生应用](getting-started/build.md#native-builds)。

<a id="文档章节"></a>
<a id="学习和开发"></a>
<a id="chapters"></a>

## 章节导航

- **[开始使用](overview/README.md)** 选择工程结构，创建应用并登录，或在已有项目中接入一个包。
- **[订单运营台教程](getting-started/tutorial.md)** 从空项目做到订单录入、查询与权限验证，再按需添加审计、通知和 AI。
- **[开发指南](development/README.md)** 查找页面与 API、认证、事务、附件、模型调用和智能体的实现方法。
- **[技术参考](reference/README.md)** 按包名定位最小接入示例、方法签名、配置字段和数据结构。
- **[部署与运维](operations/README.md)** 构建并发布应用，验收结果，排查故障或回退版本。
- **[贡献指南](governance/README.md)** 修改框架或模板时，核对公共契约、权限边界和验证范围。

<a id="按模块查参考"></a>
<a id="reference"></a>

## 技术参考

[模块索引](reference/README.md) · [API 和用法](function/README.md) · [配置项](configuration/README.md) · [数据结构](data/README.md)

[界面设计规范](design/README.md)提供 AI 生成清单和[完整的成员 CRUD 示例](design/workflows.md#members)。

<a id="版本示例与验证"></a>
<a id="versions-and-examples"></a>

## 版本与示例

升级前请阅读[版本记录与迁移说明](../../CHANGELOG.md)，核对接口、配置和数据准备要求。

[核对 Node.js、pnpm 和 CLI 版本](overview/environment.md#development-tools)后，按[快速开始](getting-started/README.md)登录应用，或[用内存缓存验证单包接入](getting-started/package.md)。
