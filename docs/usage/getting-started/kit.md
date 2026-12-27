# 登录后处理订单

[教程目录](tutorial.md) · [上一步](serv.md)

上一章已接好订单 API。现在来做一个浏览器页面，直接复用生成项目的登录、会话刷新和加密客户端。Fullstack 的前端是 Vite + Svelte，后端仍由 Serv 提供。页面放在共享包，之后加入移动端或桌面端时可以继续使用。

<a id="orders-console-iam"></a>

## 添加菜单和文字

下面说的文件均相对于 `packages/order-console-shared/`。

- 在 `src/lib/stores/management-store.svelte.ts` 的 `canOpenPage()` 权限表加入 `orders: 'orders:read',`。
- 在 `src/lib/components/AppShell.svelte` 的 `primary` 数组加入 `{ id: 'orders', label: m.nav_orders(), icon: 'icon-[tabler--list-details]' },`。需要这条菜单让运营和审计员找到订单页。
- 把下列条目合并进已有消息 JSON。三个语言文件用相同的键，在 `messages/en-US.json` 和 `messages/ja-JP.json` 填对应语言（可切换本教程语言查看译文）。

`messages/zh-CN.json`

```json
{
  "nav_orders": "订单",
  "order_label": "订单",
  "order_customer": "客户名称",
  "order_amount": "金额（分）",
  "order_id": "订单号",
  "order_search": "最近 20 笔中搜索客户或订单号",
  "order_amount_invalid": "请输入 1 至 10000000 的整数",
  "order_invalid": "请核对客户名称和金额",
  "order_failed": "暂时无法完成订单操作"
}
```

<a id="order-page"></a>

## 编写订单页

新建 `src/lib/pages/orders.svelte`。模板会把这个文件注册为 `#/orders`。用 `ui.defineCrud` 声明订单字段和接口，`ui.createCrudController` 管理查询和加载状态，`CrudPage` 提供新建弹窗、表格、详情和分页。窄屏改用卡片，共用同一份查询结果。

上一章的列表接口只返回最近 20 笔订单。示例在这 20 笔中按客户名或订单号搜索，默认每页 10 笔。查全部历史订单时，把筛选和分页交给服务端，并返回符合条件的总数。

```svelte
<script lang="ts">
  import type { Order } from 'order-console-contract'
  import type { ManagementStore } from '../stores/management-store.svelte.js'
  import { Card, CrudPage, ui } from '@h-ai/ui'
  import { OrderInputSchema } from 'order-console-contract'
  import { MediaQuery } from 'svelte/reactivity'
  import { managementApi } from '../api/api-client.js'
  import * as m from '../paraglide/messages.js'

  const { store }: { store: ManagementStore } = $props()
  const compact = new MediaQuery('(max-width: 767px)')
  const crud = ui.defineCrud<Order>({
    name: 'orders',
    label: m.order_label,
    searchPlaceholder: m.order_search,
    fields: [
      {
        id: 'customer',
        label: m.order_customer,
        type: 'text',
        width: '18rem',
        validation: { required: true, max: 80 },
      },
      {
        id: 'id',
        label: m.order_id,
        type: 'text',
        inCreate: false,
      },
      {
        id: 'amountCents',
        label: m.order_amount,
        type: 'number',
        align: 'right',
        width: '12rem',
        validation: {
          required: true,
          validate: value => OrderInputSchema.shape.amountCents.safeParse(value).success
            ? undefined
            : m.order_amount_invalid(),
        },
      },
    ],
    api: {
      async list(params, options) {
        const result = await managementApi.orders.list(undefined, { signal: options?.signal })
        if (!result.success)
          throw new Error(m.order_failed(), { cause: result.error })

        const term = String(params.search ?? '').trim().toLowerCase()
        const rows = result.data.filter(order =>
          order.customer.toLowerCase().includes(term) || order.id.includes(term))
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
/>

{#snippet orderCard(row: Record<string, unknown>)}
  <Card bordered shadow={false}>
    <strong>{row.customer}</strong>
    <p>{m.order_amount()} · {row.amountCents}</p>
    <p class="break-all text-sm">{m.order_id()} · {row.id}</p>
  </Card>
{/snippet}
```

<a id="verify-orders"></a>

## 试一遍录单与只读访问

停止运行中的开发服务，再运行 `pnpm typecheck` 和 `pnpm dev`。消息文件会在启动前编译。

业务角色密码来自项目根目录的 `.env.dev.local`。操作员使用 `HAI_BUSINESS_OPERATOR_PASSWORD`，审计员使用 `HAI_AUDIT_ADMIN_PASSWORD`。使用一个普通窗口和一个无痕窗口，或先登出再换号。同一浏览器的多个无痕窗口可能共享登录状态。

1. 用 `business_operator` 登录，打开“订单”，点击“新建”。客户名称填“演示客户”，金额填 `1250`。提交后打开详情，核对服务端生成的订单号和金额。
2. 刷新页面并重启应用，按客户名称搜索，确认订单还在。再点“新建”，把金额留空或输入 `1.5`，表单应阻止提交。服务端也会校验金额。
3. 换成 `audit_admin`，确认能找到记录，页面上没有“新建”按钮。要确认服务端权限，在同一测试会话里用已初始化的 `managementApi.orders.create({ customer: 'Demo', amountCents: 1250 })` 直接发请求，期望 `success: false` 且 `error.httpStatus === 403`。
4. 用独立浏览器会话访问 `/#/orders`，应用会先显示登录。

![订单列表按时间倒序排列。首行是演示客户的 1250 分订单，表格上方可新建和搜索，下方可翻页。](../images/fullstack-order.zh-CN.png)

看客户端结果时，先检查 `success`。加密响应在网络面板里可能是 HTTP 200，此时仍要看 `result.error.httpStatus` 判断授权失败。`managementApi` 是应用导入的模块变量，在测试代码里调用它。

<a id="orders-sveltekit"></a>

## 已有 SvelteKit 项目怎么接

保留同一个订单服务。用 `+page.server.ts` 执行已授权的列表读取，用 action 承接写入，并在服务端用 Kit/IAM 验证读取与创建权限。SvelteKit 表单增强、Hook 和请求守卫见开发指南。

[下一章保留订单审计并添加后台能力](develop.md) · [Kit API](../function/kit.md) · [前后端与接口授权](../development/README.md)
