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
  "order_customer": "客户显示名",
  "order_amount": "金额（分）",
  "order_create": "录入订单",
  "order_empty": "还没有订单",
  "order_failed": "暂时无法完成订单操作"
}
```

<a id="order-page"></a>

## 编写订单页

新建 `src/lib/pages/orders.svelte`。生成项目会扫描这个目录，添加文件就会有 `#/orders`。示例在组件中保存当前表单和最近 20 条记录，路由导航和登录仍交给模板。

```svelte
<script lang="ts">
  import type { Order } from 'order-console-contract'
  import type { ManagementStore } from '../stores/management-store.svelte.js'
  import { Button } from '@h-ai/ui'
  import { onMount } from 'svelte'
  import { managementApi } from '../api/api-client.js'
  import * as m from '../paraglide/messages.js'

  const { store }: { store: ManagementStore } = $props()
  let orders = $state<Order[]>([])
  let customer = $state('')
  let amountCents = $state<number | undefined>(undefined)
  let loading = $state(true)
  let saving = $state(false)
  let failed = $state(false)

  async function refresh() {
    loading = true
    try {
      // 类型化客户端处理 token、加密和失败结果。
      const result = await managementApi.orders.list()
      failed = !result.success
      if (result.success)
        orders = result.data
    }
    catch {
      failed = true
    }
    finally {
      loading = false
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving || amountCents === undefined)
      return
    saving = true
    try {
      const result = await managementApi.orders.create({ customer, amountCents })
      failed = !result.success
      if (result.success) {
        // 提交失败保留输入。只有收到成功回执才更新列表。
        orders = [result.data, ...orders].slice(0, 20)
        customer = ''
        amountCents = undefined
      }
    }
    catch {
      failed = true
    }
    finally {
      saving = false
    }
  }

  onMount(() => { void refresh() })
</script>

{#if store.hasPermission('orders:create')}
  <form class="flex flex-wrap items-end gap-3" onsubmit={submit}>
    <label class="grid gap-1">
      <span>{m.order_customer()}</span>
      <input class="input" name="customer" bind:value={customer} maxlength="80" required />
    </label>
    <label class="grid gap-1">
      <span>{m.order_amount()}</span>
      <input class="input" name="amountCents" type="number" bind:value={amountCents}
        min="1" max="10000000" step="1" required />
    </label>
    <Button type="submit" variant="primary" disabled={saving || loading}>{m.order_create()}</Button>
  </form>
{/if}

{#if failed}
  <p role="alert">{m.order_failed()}</p>
  <Button onclick={refresh} disabled={saving || loading}>{m.home_refresh()}</Button>
{/if}
{#if loading}
  <p role="status">{m.home_loading()}</p>
{:else if orders.length}
  <ul class="grid gap-2">
    {#each orders as order (order.id)}
      <li class="rounded-box bg-base-100 p-3">
        {order.customer} · {order.amountCents} <span class="break-all text-sm">{order.id}</span>
      </li>
    {/each}
  </ul>
{:else if !failed}
  <p>{m.order_empty()}</p>
{/if}
```

<a id="verify-orders"></a>

## 试一遍录单与只读访问

停止运行中的开发服务，再运行 `pnpm typecheck` 和 `pnpm dev`。消息文件会在启动前编译。

业务角色密码来自项目根目录的 `.env.dev.local`。操作员使用 `HAI_BUSINESS_OPERATOR_PASSWORD`，审计员使用 `HAI_AUDIT_ADMIN_PASSWORD`。使用一个普通窗口和一个无痕窗口，或先登出再换号。同一浏览器的多个无痕窗口可能共享登录状态。

1. 用 `business_operator` 登录，打开订单。第一次应看到空列表。录入客户“演示客户”，金额 `1250`。页面显示订单号和 1250 分。
2. 刷新页面并重启应用，记录仍在。故意留空金额，表单应要求补填。服务端还会独立校验输入范围。
3. 换成 `audit_admin`，确认能找到记录，页面上没有录入按钮。要确认服务端权限，在同一测试会话里用已初始化的 `managementApi.orders.create({ customer: 'Demo', amountCents: 1250 })` 直接发请求，期望 `success: false` 且 `error.httpStatus === 403`。
4. 用独立浏览器会话访问 `/#/orders`，应用会先显示登录。

![订单运营台显示四笔订单，最近录入的 1250 分订单排在首位。](../images/fullstack-order.zh-CN.png)

看客户端结果时，先检查 `success`。加密响应在网络面板里可能是 HTTP 200，此时仍要看 `result.error.httpStatus` 判断授权失败。`managementApi` 是应用导入的模块变量，在测试代码里调用它。

<a id="orders-sveltekit"></a>

## 已有 SvelteKit 项目怎么接

保留同一个订单服务。用 `+page.server.ts` 执行已授权的列表读取，用 action 承接写入，并在服务端用 Kit/IAM 验证读取与创建权限。SvelteKit 表单增强、Hook 和请求守卫见开发指南。

[下一章保留订单审计并添加后台能力](develop.md) · [Kit API](../function/kit.md) · [前后端与接口授权](../development/README.md)
