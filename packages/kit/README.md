# @h-ai/kit

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

在 SvelteKit 同源应用中，用 `@h-ai/kit` 处理服务端请求和会话。浏览器操作从 `@h-ai/kit/client` 导入，构建适配器从 `@h-ai/kit/adapter` 导入。独立 API 服务可选 [Serv](../serv/README.md)。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md) · [@h-ai/crypto](../crypto/README.md) · [@h-ai/iam](../iam/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/kit
```

将 Kit 装在已有的 SvelteKit 项目中。

[依赖与接入顺序](../../docs/usage/function/kit.md#module-dependencies) · [在 SvelteKit 中接入 Hook 并返回就绪响应](../../docs/usage/function/kit.md#quick-start)

由应用负责启动和关闭依赖。会话验证使用 `iam.auth.verifyToken`，只检查令牌非空无法确认身份。

## 配置清单

生成项目的 Node 服务从 `HOST` 和 `PORT` 读取监听地址和端口。应用从 `config/_kit.yml` 读取 `http` 和 `transport`，传给 `kit.createHandle({ http, transport })`。启用传输时，服务端注入已初始化的 Crypto、密钥环和共享密钥登记存储。其中 `http` 包含可信代理与访问控制，`transport.keyExchangePath` 使用从站点根开始的绝对路径。

在[模块配置清单](../../docs/usage/configuration/kit.md)中查阅监听、可信代理、访问控制和传输加密的字段与部署示例。配置独立 HTTP 服务时，参见 [Serv 配置清单](../../docs/usage/configuration/serv.md)。

Kit 的请求访问、可信代理与限流均通过 `http` 配置。启用 `http.rateLimit` 时，应用提供计数存储。 [限流与恢复示例](../../docs/usage/function/kit.md#rate-limit-example)

启用传输后，Kit 自动加密挂载的契约 API。使用自定义前缀时，把同一完整路径交给浏览器安装器。 [子目录中的报告示例](../../docs/usage/function/kit.md#kit-custom-contract-transport)

## 功能说明

`kit.createHandle` 把 `requestId` 和 `traceId` 分别写入 `event.locals`。`kit.client.create` 在同源请求中注入子 Span 的 `traceparent`。两端可配置 `tracing`。

`kit.crud.define` 中将枚举字段设为 `filterable: true, filterMultiple: true` 即可使用多选。服务端用 `URLSearchParams.getAll()` 读取同名参数。

用 `hint` 提前说明格式，`validation.message` 解释字段规则。需要关联字段时，`validation.validate(value, values)` 可读取当前草稿，返回具体错误文字或 `undefined`。 [字段规则与时间列](../../docs/usage/function/ui.md#crud-field-rules)

请求体支持异步校验。字段校验失败时可从 HTTP 400 响应的 `error.cause` 读取字段名和提示。

| 任务                 | 调用入口                    | 专节                                                 |
| -------------------- | --------------------------- | ---------------------------------------------------- |
| 在服务端解析会话     | `kit.createHandle`          | [用法](../../docs/usage/function/kit.md#hooks)       |
| 判断页面能否显示按钮 | `kit.guard.matchPermission` | [用法](../../docs/usage/function/kit.md#kit-guard)   |
| 在服务端校验权限     | `kit.guard.require`         | [用法](../../docs/usage/function/kit.md#kit-guard)   |
| 统一处理端点错误     | `kit.handler`               | [用法](../../docs/usage/function/kit.md#kit-handler) |

[全部接口、参数与示例](../../docs/usage/function/kit.md#api-reference)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/kit.md)，了解请求上下文、Cookie 和应用侧持久化。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/kit test
```

## 许可证

Apache-2.0
