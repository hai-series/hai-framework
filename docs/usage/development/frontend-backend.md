# 页面与 API

先用数条订单把“按编号查询”跑通，再增加列表、分页和状态筛选。表单负责收集条件，HTTP 接口校验输入和身份，订单服务决定这次请求能读哪条记录。

<a id="选择宿主"></a>
<a id="choose-host"></a>

## 选择从哪里接收 HTTP 请求

| 你的应用形态 | 接入方式 | 何时选它 |
| --- | --- | --- |
| 管理页面和 API 一起部署 | 用 SvelteKit 文件路由接收请求，在 `hooks.server.ts` 装配 Kit | 同一个站点提供页面、会话和业务路由 |
| 网页、手机和桌面共享一组 API | 用 API Contract 定义接口、用 Serv 装配 API，各端使用 API Client | 服务端和客户端需要独立发布或复用 |
| API 已独立，管理台仍使用 SvelteKit | 保留同一个契约，将处理器装配到需要的宿主 | 新旧客户端逐步迁移 |

在各端都能导入的 TypeScript 包中安装 `@h-ai/api-contract` 和 `zod@^4`，将下例保存为 `orders-contract.mts`。服务端以同一个 schema 解析查询参数、校验返回值，浏览器从同一契约生成类型化客户端。

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

export const contract = apiContract.create({
  orders: {
    // 应用只接受非空订单编号，响应只公开状态。
    summary: apiContract.route({ method: 'GET', path: '/orders/summary' })
      .input(z.object({ orderId: z.string().min(1).max(80) }))
      .output(apiContract.haiResultSchema(z.object({
        status: z.enum(['pending', 'paid', 'shipped']),
      }))),
  },
})
```

以该节点为例，调用方传入订单编号时，服务端仍要从已认证会话取用户 ID，再查该用户可访问的订单。若需要区分接口授权与资源范围，见[登录与授权](authentication.md#resource-authorization)。[Serv 装配](../function/serv.md) · [Kit 装配](../function/kit.md) · [客户端](../function/api-client.md)

下例用于已挂载标准 IAM 路由的同源浏览器应用。启动时调用 `ordersApi.init({ baseUrl: '/api/v1', auth: {} })` 并检查结果。应用把这个实例交给 `apiClient.createAuthActions(ordersApi)` 登录，销毁应用时调用 `ordersApi.close()`。

```ts
import { apiClient } from '@h-ai/api-client'
import { apiContract } from '@h-ai/api-contract'
import { contract } from './orders-contract.mjs'

// 合并业务契约与标准 IAM 路由，登录和查单共用同一个客户端。
export const ordersApi = apiClient.create({ ...contract, iam: apiContract.iam })

export function readOrderStatus(orderId: string) {
  // 类型化客户端按契约发送 orderId，调用方检查 success 后读取 data.status。
  return ordersApi.orders.summary({ orderId })
}
```

<a id="ui"></a>

## 做一个可重试的查询页

把下例保存为 `OrderQuery.svelte`。页面传入翻译后的 `fieldLabel`、`submitLabel`，并将 `onsearch` 接到已声明的订单接口。异步请求状态由页面管理，查询期间传入 `pending`。

```svelte
<script lang="ts">
  import { FormField, FormLayout, Input } from '@h-ai/ui'

  let {
    fieldLabel,
    submitLabel,
    pending = false,
    onsearch,
  }: {
    fieldLabel: string
    submitLabel: string
    pending?: boolean
    onsearch: (orderId: string) => void
  } = $props()
  let orderId = $state('')

  function submit(event: SubmitEvent) {
    event.preventDefault()
    // 由外层页面查询订单。保留输入，便于请求失败后重试。
    const query = orderId.trim()
    if (!pending && query)
      onsearch(query)
  }
</script>

<form onsubmit={submit}>
  <FormLayout columns={1}>
    <FormField label={fieldLabel} for="order-id">
      <Input id="order-id" bind:value={orderId} maxlength={80} required />
    </FormField>
  </FormLayout>
  <button type="submit" disabled={pending}>{submitLabel}</button>
</form>
```

增加列表后使用 `CrudPage` 统一筛选、分页和数据状态。用户改筛选条件时先保留草稿，按 Enter 或点查询时提交。翻页沿用上次提交的筛选条件。返回失败时保留条件和重试入口，通过根布局已有的 `ToastContainer` 显示请求结果。可把原始安全业务错误交给 `ui.notifyError(error)`，便于保留追踪编号。

SvelteKit 由路由加载数据。纯客户端用 `ui.createCrudController`，已有共享查询状态的工程沿用同一来源。不要给同一页面再加挂载查询。业务服务放在 `src/server/modules/<领域>`，接口负责校验、授权和委托。运行 `pnpm check:app`，再核对首次加载、筛选、翻页各自的请求次数、参数和三语反馈。

![管理台组件示例中的失败状态和重试按钮](../images/ui-list-error.png)

<a id="代码工作区"></a>
<a id="code-workspace"></a>

要在订单页展示较长的故障报告，可用 `CodeWorkspace` 读取服务端已授权的文件。宿主负责文件访问和加载取消；界面负责文件树、标签页和选区。图表与报表可组合 `MetricCard`、`DashboardGrid` 和 `ReportCard`。[页面与工作区组件](../function/ui.md)

## 验证实际部署入口

- 从浏览器实际访问的地址请求健康检查，确认代理、路径和监听端口都正确。登录后用授权订单、其他账号的订单和无效参数各请求一次。
- 跨源 Cookie 需要具体的允许来源和 credentials 配置。通过受信代理传递来源 IP 时，先核对代理地址和头字段的可信边界。
- 验证超时、网络失败、无匹配及重试。双击写操作后检查数据库结果，应用用稳定业务编号识别重复提交。

[HTTP 配置](../configuration/http.md) · [接口访问、限流和加密配置](../configuration/request-access.md) · [发布与回退](../operations/deployment.md)
