# @h-ai/serv

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

hai-framework 的 API 服务运行时：对外暴露稳定的 HTTP App 抽象，把 `@h-ai/api-contract` 契约挂载为跨端可访问的 HTTP API；Hono 仅作为内部运行时实现。

从 `@h-ai/serv` 导入 `serv` 后，可用 `serv.createApp()` 创建 HTTP 应用、用 `serv.listen()` 启动监听。如果应用要为自己的封装标注类型，`ServFunctions` 也从同一包入口导入。

[框架首页](../../README.md) · [@h-ai/ai](../ai/README.md) · [@h-ai/api-contract](../api-contract/README.md) · [@h-ai/core](../core/README.md) · [@h-ai/crypto](../crypto/README.md) · [@h-ai/iam](../iam/README.md) · [@h-ai/storage](../storage/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/serv @h-ai/api-contract
```

[依赖与接入顺序](../../docs/usage/function/serv.md#module-dependencies) · [装配独立 HTTP 应用并验证探活响应](../../docs/usage/function/serv.md#quick-start)

## 配置清单

生成的项目在 `config/_serv.yml` 中设置 HTTP 选项、监听地址和端口。服务端启动时先把 HTTP 选项、接口定义和处理函数传给 `serv.createApp(options)`，再把创建的应用、监听地址和端口交给 `serv.listen()`。

`http.access` 和 `http.trustedProxies` 用于访问控制和可信代理。启用传输加密时，`transport.keyExchangePath` 从站点根开始，默认 `/api/v1/_hai/key-exchange`。

在[模块配置清单](../../docs/usage/configuration/serv.md)中查阅监听、HTTP、跨域和传输加密的字段与部署示例。配置 SvelteKit 站点时，参见 [Kit 配置清单](../../docs/usage/configuration/kit.md)。

Serv 的请求访问、可信代理与限流均通过 `http` 配置。启用 `http.rateLimit` 时，应用提供计数存储。 [限流与恢复示例](../../docs/usage/function/serv.md#rate-limit-example)

## 功能说明

`serv.createApp({ tracing, … })` 为每次请求创建服务端 Span。`X-Request-Id` 标识本次请求，`X-Trace-Id` 与日志、错误和审计中的 `traceId` 一致。

宿主可在 `serv.createApp` 注入 `readiness(signal)`。`/health` 检查存活，`/ready` 合并依赖和限流存储探测，失败返回 503，连续两次成功后恢复。

反馈列表与个人反馈的过程使用同一筛选契约。`FeedbackListInputSchema` 接受 `search` 与可选的 Unix 毫秒边界 `startTime`、`endTime`。同时传入时起点必须早于终点。

| 任务               | 调用入口                     | 专节                                                            |
| ------------------ | ---------------------------- | --------------------------------------------------------------- |
| 装配独立 HTTP 应用 | `serv.createApp`             | [用法](../../docs/usage/function/serv.md#http-app)              |
| 挂载契约           | `serv.createContractHandler` | [用法](../../docs/usage/function/serv.md#serv-contract-handler) |
| 监听端口           | `serv.listen`                | [用法](../../docs/usage/function/serv.md#listen-api)            |
| 对接 Fetch 宿主    | `serv.toFetch`               | [用法](../../docs/usage/function/serv.md#fetch-api)             |

[全部接口、参数与示例](../../docs/usage/function/serv.md#api-reference)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/serv.md)，查阅会话 Cookie、文件和请求数据分别存在哪里。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/serv test
pnpm --filter @h-ai/serv typecheck
pnpm --filter @h-ai/serv lint
```

公开 API 的 JSDoc 示例从 `@h-ai/serv` 导入；内部 Hono/guard/router/transport 示例明确标注“模块内部上下文”，不代表根 API。示例区分工厂的启动配置异常、领域 HaiResult、HTTP middleware 状态码和监听句柄的 Promise<void> 关闭；默认 AI completion 仍只返回非流式 JSON。框架维护运行 `node scripts/check-module-jsdoc.mjs --package serv` 对实际声明和内部词法绑定编译示例，编译不代替真实 HTTP、授权与分布式防重放验收。

## 许可证

Apache-2.0
