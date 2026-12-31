# @h-ai/api-contract

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

hai-framework 的公共 HTTP API 契约包，用 oRPC contract 和 Zod 让前后端共用接口路径、输入输出校验与类型。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/api-contract zod@^4
```

[依赖与接入顺序](../../docs/usage/function/api-contract.md#module-dependencies) · [为查询报告状态定义路径和数据类型](../../docs/usage/function/api-contract.md#quick-start)

## 配置清单

应用通过代码声明契约。HTTP 前缀和传输设置由宿主读取，详情见[配置说明](../../docs/usage/configuration/api-contract.md)。

## 功能说明

Serv 和 Kit 在 `HttpContractContext` 中提供 `traceId` 和 `requestId`。公共错误的 `traceId` 可省略，填写时必须是 32 位小写十六进制数且不能全为零。一次 HTTP 请求的 `requestId` 不能替代它。

通过 `PUT /auth/me` 保存个人资料时，只提交改动过的字段。省略 `email` 会保留原值，传空字符串会清空邮箱。 本人和管理员通过 `metadata` 按键合并扩展属性。传入 `{ metadata: { theme: 'dark' } }` 保留语言等其他设置。传入 `{ metadata: { theme: null } }` 删除主题。 普通资料更新拒绝 `avatar` 和 `avatarUrl`，更换头像请使用专用上传接口。

`FeedbackListInputSchema` 接受 `search` 与可选的 Unix 毫秒边界 `startTime`、`endTime`。同时传入时起点必须早于终点。

| 任务             | 调用入口                           | 专节                                                              |
| ---------------- | ---------------------------------- | ----------------------------------------------------------------- |
| 定义请求与响应   | `apiContract.route`                | [用法](../../docs/usage/function/api-contract.md#declare-routes)  |
| 组合业务路由     | `apiContract.create`               | [用法](../../docs/usage/function/api-contract.md#compose-domains) |
| 计算反馈请求容量 | `apiContract.feedbackRequestBytes` | [用法](../../docs/usage/function/api-contract.md#feedback-budget) |

[全部接口、参数与示例](../../docs/usage/function/api-contract.md#api-reference)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/api-contract.md)，了解公开 HTTP 输入输出与持久化责任。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/api-contract test
pnpm --filter @h-ai/api-contract typecheck
```

Schema、推导类型与组合工具均提供可类型检查的示例；见[模块 JSDoc 约定](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)。Schema 示例使用受约束的本地数据，不代表 provider 已执行。

## 许可证

Apache-2.0
