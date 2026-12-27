# 登录后处理订单

[教程目录](tutorial.md) · [上一步](serv.md)

上一章已接好订单 API。现在来做一个浏览器页面，直接复用生成项目的登录、会话刷新和加密客户端。Fullstack 的前端是 Vite + Svelte，后端仍由 Serv 提供。页面放在共享包，之后加入移动端或桌面端时可以继续使用。

<a id="orders-console-iam"></a>

## 添加菜单和文字

下面说的文件均相对于 `packages/order-console-shared/`。

- 在 `src/lib/stores/management-store.svelte.ts` 的 `canOpenPage()` 权限表加入 `orders: 'orders:read',`。
- 在 `src/lib/components/AppShell.svelte` 的 `primary` 数组中加入下列菜单项。

  ```ts
  {
    id: 'orders',
    label: m.nav_orders(),
    icon: 'icon-[tabler--list-details]',
  },
  ```

- 把下列条目合并进已有消息 JSON。三个语言文件用相同的键，在 `messages/en-US.json` 和 `messages/ja-JP.json` 填对应语言（可切换本教程语言查看译文）。

`messages/zh-CN.json`

```json
{
  "nav_orders": "订单",
  "order_label": "订单",
  "order_customer": "客户名称",
  "order_amount": "订单金额",
  "order_id": "订单号",
  "order_search": "按订单尾号、客户或商品搜索最近 20 笔",
  "order_number_invalid": "请输入 1 至 10000000 的整数",
  "order_invalid": "请核对订单信息",
  "order_failed": "暂时无法完成订单操作",
  "order_product": "商品",
  "order_quantity": "数量",
  "order_amount_hint": "填整数分，12.50 元填 1250",
  "order_created": "下单时间"
}
```

<a id="order-page"></a>

## 编写订单页

新建 `src/lib/pages/orders.svelte`。模板会把这个文件注册为 `#/orders`。用 `ui.defineCrud` 声明订单字段和接口，`ui.createCrudController` 管理查询和加载状态，`CrudPage` 提供新建弹窗、表格、详情和分页。窄屏改用卡片，共用同一份查询结果。

列表和手机卡片只显示订单号末六位，桌面端打开详情可核对完整编号。尾号可能重复，不能用作唯一标识或授权依据。接口返回最近 20 笔订单，页面按订单号、客户或商品搜索，默认每页 10 笔。要查全部历史订单，请在服务端筛选、分页并返回匹配总数。

```svelte
<script lang="ts">
  import type { Order } from 'order-console-contract'
  import type { ManagementStore } from '../stores/management-store.svelte.js'
  import { Card, CrudPage, ui } from '@h-ai/ui'
  import { OrderInputSchema } from 'order-console-contract'
  import { MediaQuery } from 'svelte/reactivity'
  import { managementApi } from '../api/api-client.js'
  import * as m from '../paraglide/messages.js'
  import { getLocale } from '../paraglide/runtime.js'

  const { store }: { store: ManagementStore } = $props()
  const compact = new MediaQuery('(max-width: 767px)')

  const currency = new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'CNY' })
  const dateTime = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'short', timeStyle: 'short' })

  function maskOrderId(id: unknown) {
    return `•••• ${String(id).slice(-6).toUpperCase()}`
  }

  function amount(value: unknown) {
    return currency.format(Number(value) / 100)
  }

  function orderedAt(value: unknown) {
    return dateTime.format(new Date(String(value)))
  }

  const crud = ui.defineCrud<Order>({
    name: 'orders',
    label: m.order_label,
    searchPlaceholder: m.order_search,
    fields: [
      {
        id: 'id',
        label: m.order_id,
        type: 'text',
        inCreate: false,
        width: '10rem',
      },
      {
        id: 'customer',
        label: m.order_customer,
        type: 'text',
        validation: { required: true, max: 80 },
      },
      {
        id: 'product',
        label: m.order_product,
        type: 'text',
        validation: { required: true, max: 80 },
      },
      {
        id: 'quantity',
        label: m.order_quantity,
        type: 'number',
        align: 'right',
        width: '6rem',
        validation: {
          required: true,
          validate: value => OrderInputSchema.shape.quantity.safeParse(value).success
            ? undefined
            : m.order_number_invalid(),
        },
      },
      {
        id: 'amountCents',
        label: m.order_amount,
        type: 'number',
        align: 'right',
        width: '9rem',
        hint: m.order_amount_hint,
        render: amount,
        validation: {
          required: true,
          validate: value => OrderInputSchema.shape.amountCents.safeParse(value).success
            ? undefined
            : m.order_number_invalid(),
        },
      },
      {
        id: 'createdAt',
        label: m.order_created,
        type: 'datetime',
        inCreate: false,
        render: orderedAt,
      },
    ],
    api: {
      async list(params, options) {
        const result = await managementApi.orders.list(undefined, { signal: options?.signal })
        if (!result.success)
          throw new Error(m.order_failed(), { cause: result.error })

        const term = String(params.search ?? '').trim().toLowerCase()
        const rows = result.data.filter(order =>
          order.id.includes(term) || order.customer.toLowerCase().includes(term)
          || order.product.toLowerCase().includes(term))
        const page = Number(params.page)
        const pageSize = Number(params.pageSize)
        const start = (page - 1) * pageSize
        return {
          items: rows.slice(start, start + pageSize),
          total: rows.length,
          page,
          pageSize,
        }
      },
      async create(values) {
        const input = OrderInputSchema.safeParse(values)
        if (!input.success)
          throw new Error(m.order_invalid())
        const result = await managementApi.orders.create(input.data)
        if (!result.success)
          throw new Error(m.order_failed(), { cause: result.error })
        return result.data
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })
</script>

<CrudPage
  {crud}
  data={controller.data}
  nav={controller.nav}
  loading={controller.loading}
  loaded={controller.loaded}
  error={controller.error}
  onRetry={controller.reload}
  showHeader={false}
  permissions={{
    create: store.hasPermission('orders:create'),
  }}
  form={{ variant: 'modal', errorDisplay: 'inline' }}
  pagination={{
    pageSizeOptions: [10, 20],
  }}
  card={compact.current ? orderCard : undefined}
>
  {#snippet tableCell(row, key)}
    {#if key === 'id'}
      <span class="font-mono">{maskOrderId(row.id)}</span>
    {:else if key === 'amountCents'}
      {amount(row[key])}
    {:else if key === 'createdAt'}
      {orderedAt(row[key])}
    {:else}
      <span class="block truncate">{row[key]}</span>
    {/if}
  {/snippet}
</CrudPage>

{#snippet orderCard(row: Record<string, unknown>)}
  <Card bordered shadow={false}>
    <p class="text-sm">{m.order_id()} {maskOrderId(row.id)}</p>
    <strong>{row.customer}</strong>
    <p>{row.product} × {row.quantity}</p>
    <p>{m.order_amount()} · {amount(row.amountCents)}</p>
    <p class="text-sm">{m.order_created()} · {orderedAt(row.createdAt)}</p>
  </Card>
{/snippet}
```

<a id="verify-orders"></a>

## 试一遍录单与只读访问

停止运行中的开发服务，再运行 `pnpm typecheck`、`pnpm lint` 和 `pnpm dev`。消息文件会在启动前编译。

业务角色密码来自项目根目录的 `.env.dev.local`。操作员使用 `HAI_BUSINESS_OPERATOR_PASSWORD`，审计员使用 `HAI_AUDIT_ADMIN_PASSWORD`。使用一个普通窗口和一个无痕窗口，或先登出再换号。同一浏览器的多个无痕窗口可能共享登录状态。

1. 用 `business_operator` 登录，在“订单”页点击“新建”。客户名称填“演示客户”，商品填“方格笔记本”，数量填 `1`，订单金额填 `1250` 分。提交后首行应显示 ¥12.50 和下单时间。打开详情，核对完整订单号的末六位与首列一致。
2. 刷新页面并重启应用，按客户名称搜索，确认订单还在。再点“新建”，把金额留空或输入 `1.5`，表单应阻止提交。服务端也会校验金额。
3. 换成 `audit_admin`，确认能找到记录，页面上没有“新建”按钮。要确认服务端权限，在同一测试会话里用已初始化的 `managementApi.orders.create({ customer: 'Demo', product: 'Notebook', quantity: 1, amountCents: 1250 })` 直接发请求，期望 `success: false` 且 `error.httpStatus === 403`。
4. 用独立浏览器会话访问 `/#/orders`，应用会先显示登录。

![订单号首列只显示末六位，随后是客户、商品、数量、订单金额和下单时间。第一笔是 12.50 元的方格笔记本。](../images/fullstack-order.zh-CN.png)

看客户端结果时，先检查 `success`。加密响应在网络面板里可能是 HTTP 200，此时仍要看 `result.error.httpStatus` 判断授权失败。`managementApi` 是应用导入的模块变量，在测试代码里调用它。

<a id="orders-sveltekit"></a>

## 已有 SvelteKit 项目怎么接

保留同一个订单服务。用 `+page.server.ts` 执行已授权的列表读取，用 action 承接写入，并在服务端用 Kit/IAM 验证读取与创建权限。SvelteKit 表单增强、Hook 和请求守卫见开发指南。

[下一章保留订单审计并添加后台能力](develop.md) · [Kit API](../function/kit.md) · [前后端与接口授权](../development/README.md)
