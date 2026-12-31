# @h-ai/api-service-contract

## 简介

`api-service` 与移动端、桌面端共享的 HTTP API 契约包。

## 核心功能清单

- `apiServiceContract`：组合 `iam`、`storage`、`ai` 与 api-service 自有 `app` contract。
- `appContract`：api-service 自有端点，包含 `app.info` 与 `app.echo`。
- `App*Schema` / `App*` 类型：跨 procedure 与实现层复用的输入/数据 Schema 与类型。

## 使用入门

契约错误里的 `traceId` 对应当前 W3C 链路。使用 Serv 或 Kit 提供的上下文，保留单次请求自己的 `requestId`。 [分布式追踪配置与验证](../../docs/usage/operations/tracing.md)

### 快速开始

先按快速开始启动本机服务。随后在客户端建立加密连接并获取公开服务信息。 [API 服务](../api-service/README.md#快速开始)

```ts
import { apiClient } from '@h-ai/api-client'
import { apiServiceContract } from '@h-ai/api-service-contract'
import { crypto } from '@h-ai/crypto'

// 无参数初始化加密模块；成功后可供客户端传输使用，失败时终止示例。
const initialized = await crypto.init()
if (!initialized.success)
  throw new Error(initialized.error.message)
// 传入服务契约，返回带对应端点的独立客户端。下一步初始化连接配置。
const client = apiClient.create(apiServiceContract)
try {
  // 以本地 /api/v1 和已就绪的 crypto 配置客户端；成功无业务数据，失败抛出错误。
  const ready = await client.init({
    baseUrl: 'http://localhost:3000/api/v1',
    transport: { crypto },
  })
  if (!ready.success)
    throw new Error(ready.error.message)
  // 公开服务信息端点无需参数；成功 data 为服务名称、版本等元信息。
  const info = await client.app.info()
  if (!info.success)
    throw new Error(info.error.message)
}
finally {
  // 无参数关闭该客户端及其传输会话；完成后可释放 crypto。
  await client.close()
  // 无参数释放加密模块；关闭结果报告资源清理是否成功。
  await crypto.close()
}
```

`app.info` 可匿名访问。调用 `app.echo` 前先登录，并通过认证动作将登录令牌保存到客户端。 [共享客户端完整示例](../api-service/README.md#用共享契约创建客户端)

### API 契约

```ts
import { apiServiceContract } from '@h-ai/api-service-contract'

apiServiceContract.iam.auth.login
apiServiceContract.storage.presignedUrls.createUpload
apiServiceContract.ai.chats.createCompletion
apiServiceContract.app.info
apiServiceContract.app.echo
```

### API 概览

- `apiServiceContract`：完整应用级 contract，供 `@h-ai/serv` 与 `@h-ai/api-client` 共同使用。
- `appContract.info`：`POST /app/info`，公开服务元信息。
- `appContract.echo`：`POST /app/echo`，需登录后回显消息与调用者上下文。

### 配置

本包无运行时配置，不读取环境变量。API 前缀、基础设施路径、CORS Header 与加密传输设置由服务端 `config/_serv.yml` 管理。

### 错误处理

Contract 只描述输入输出结构。业务错误由 api-service procedure 返回 `HaiResult<T>` 表达。

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                                        | 本应用相关能力         |
| ----------------------------------------------------------- | ---------------------- |
| [@h-ai/api-contract](../../packages/api-contract/README.md) | 共享接口与输入输出定义 |

## 开发测试

```bash
pnpm --filter @h-ai/api-service-contract test
pnpm --filter @h-ai/api-service-contract typecheck
pnpm --filter @h-ai/api-service-contract lint
```

## 许可证

Apache-2.0
