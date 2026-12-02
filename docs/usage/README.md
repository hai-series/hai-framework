# hai-framework 使用指南

从订单运营台开始，用 TypeScript 把一条订单从入库做到可查询、可处理、可交付。已有项目可以直接查开发场景、模块配置和 API。

[跟做订单运营台](getting-started/README.md) [查看框架能做什么](overview/README.md#application-structure)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="文档章节"></a>
<a id="不同职责如何开始"></a>
<a id="start-by-task"></a>

## 按今天要做的事开始

- **[跟做订单运营台](getting-started/README.md)**
  生成同一个应用，逐步加入订单 API、登录、附件、后台任务和 AI，再构建发布。
- **[开发业务功能](development/README.md)**
  连接接口、身份和数据。给应用加模型、Agent、支付或原生功能时，按场景接入。
- **[部署与排查](operations/README.md)**
  先检查目标和依赖，再发布、验证和恢复。通过反馈关联日志、请求和页面操作。
- **[维护框架](governance/README.md)**
  核对公共契约、权限边界和变更的验收证据。

<a id="reference"></a>

## 按模块查参考

| 你正在查找 | 去哪里看 |
| --- | --- |
| 配置放在哪里，改完什么时候生效 | [配置手册](configuration/README.md)，先读[来源与覆盖顺序](configuration/runtime.md) |
| 用哪个入口，怎么处理成功和失败 | [模块 API](function/README.md)，每页包含依赖、快速开始与接口清单 |
| 记录存在哪里，谁负责清理 | [数据结构](data/README.md)，按模块查数据库表、缓存键、文件与返回结构 |

<a id="版本示例与验证"></a>
<a id="versions-and-examples"></a>

## 版本与示例

命令以 npm 发布标签选版本。团队可用 `pnpm view @h-ai/cli@latest version` 查询实际版本并固定。复制示例前，确认所装模块与手册对应的公开契约一致。浏览器截图、测试替身和真实外部服务各能证明什么，见 [验证说明](governance/verification.md)。
