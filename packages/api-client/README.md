# @h-ai/api-client

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

面向浏览器、Node.js 和移动应用的类型化 HTTP 客户端。它按共享的 oRPC/OpenAPI 契约调用接口，支持凭据存储、自动刷新、应用层加密和请求观察。运行环境须提供 Fetch，也可注入兼容实现。

[框架首页](../../README.md) · [@h-ai/api-contract](../api-contract/README.md) · [@h-ai/core](../core/README.md) · [@h-ai/crypto](../crypto/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/api-client
```

自定义契约的调用方直接导入 `@h-ai/api-contract` 时，也把它加入依赖。

[依赖与接入顺序](../../docs/usage/function/api-client.md#module-dependencies) · [从浏览器登录、读取本人资料和退出](../../docs/usage/function/api-client.md#quick-start)

## 配置清单

应用负责读取运行配置，并向 `apiClient.init(config)` 或独立实例的 `client.init(config)` 提供 API 地址和所需选项。见[配置来源](../../docs/usage/configuration/api-client.md)和[调用参数](../../docs/usage/function/api-client.md#call-options)。

## 功能说明

客户端在出站请求中注入子 Span 的 `traceparent`。用 `tracing.propagateHeaders` 限定业务关联头。`ApiRequestRecord` 分别记录 `requestId` 和 `traceId`。 令牌刷新、重试和 SSE 重连会各自创建请求号和 Span。重试后，记录中的 `requestId` 指向最后一次请求。

调用方主动中止返回 `CANCELLED`，请求超时返回 `TIMEOUT`。请求观察器可通过 `errorCode` 区分两者。

| 任务                   | 调用入口                      | 专节                                                             |
| ---------------------- | ----------------------------- | ---------------------------------------------------------------- |
| 绑定共享契约           | `apiClient.create`            | [用法](../../docs/usage/function/api-client.md#client-lifecycle) |
| 用表单登录并保存凭据   | `apiClient.createAuthActions` | [用法](../../docs/usage/function/api-client.md#auth-actions)     |
| 直接调用并自行保存凭据 | `apiClient.iam.auth.login`    | [用法](../../docs/usage/function/api-client.md#password-sign-in) |

[全部接口、参数与示例](../../docs/usage/function/api-client.md#api-reference)

## 数据结构

应用选择令牌存储，服务端保存会话与业务数据，调用方决定是否保存响应和观察记录。见[数据结构](../../docs/usage/data/api-client.md)。

## 开发测试

在已安装工作区依赖的仓库根目录运行以下命令。

```bash
pnpm --filter @h-ai/api-client typecheck
pnpm --filter @h-ai/api-client test
```

## 许可证

Apache-2.0
