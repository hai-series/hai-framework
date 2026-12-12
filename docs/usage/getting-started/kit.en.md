# Sign in and process orders

[Tutorial contents](tutorial.en.md) · [Previous chapter](serv.en.md)

The order API is ready. Add a browser page that uses the generated app’s login, session refresh, and encrypted client. Full-stack uses Vite and Svelte for the frontend and Serv for the backend. The page belongs in the shared package so mobile and desktop hosts can use it later.

<a id="orders-console-iam"></a>

## Add a menu item and translations

The following paths are relative to `packages/order-console-shared/`.

- Add `orders: 'orders:read',` to the permission map inside `canOpenPage()` in `src/lib/stores/management-store.svelte.ts`.
- Add `{ id: 'orders', label: m.nav_orders(), icon: 'icon-[tabler--list-details]' },` to the `items` array in `src/lib/components/AppShell.svelte`. This gives operators and auditors a way to open the page.
- Merge the entries below into the existing message JSON. Use the same keys in all three locale files and translate the values in `messages/zh-CN.json` and `messages/ja-JP.json`. Switch the tutorial language to see the translations.

`messages/en-US.json`

```json
{
  "nav_orders": "Orders",
  "order_customer": "Customer display name",
  "order_amount": "Amount (cents)",
  "order_create": "Create order",
  "order_empty": "No orders yet",
  "order_failed": "Could not complete the order operation"
}
```

<a id="order-page"></a>

## Build the orders page

Create `src/lib/pages/orders.svelte`. The app scans this folder and picks up the new `#/orders` route. The component holds a form and the 20 latest orders. The template continues to handle navigation and sign-in.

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
      // The typed client handles tokens, encryption, and failure results.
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
        // Preserve the form on failure. Update the list after the server confirms success.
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

## Try creating and reading an order

Stop any running development process, then run `pnpm typecheck` and `pnpm dev`. The message files compile before startup.

Read both role passwords in `.env.dev.local` at the project root. Use `HAI_BUSINESS_OPERATOR_PASSWORD` for the operator and `HAI_AUDIT_ADMIN_PASSWORD` for the auditor. Use separate browser sessions to keep the logins independent.

1. Sign in as `business_operator` and open Orders. The list starts empty. Enter “Demo customer” and `1250`. The page shows the order ID and 1250 cents.
2. Refresh the page and restart the app. The order remains. Try submitting with an empty amount and check that the form asks for a value. The server also validates the allowed amount independently.
3. Sign in as `audit_admin`. You can see the order, and the create button is hidden. To verify server authorization, use the initialized `managementApi.orders.create({ customer: 'Demo', amountCents: 1250 })` directly in an audit-user test session and expect `success: false` with `error.httpStatus === 403`.
4. Open `/#/orders` in a clean browser session. The app asks you to sign in.

![Operator view after entering a 1250-cent order with its generated ID (Chinese UI)](../images/fullstack-order.png)

Check `success` first. The encrypted response can travel over HTTP 200 while `result.error.httpStatus` reports a permission failure. Call `managementApi` from test code that imports the initialized client.

<a id="orders-sveltekit"></a>

## Using an existing SvelteKit project

Keep the order service. Read the list from `+page.server.ts` and handle writes with an action. Use Kit and IAM to check permissions on the server for both operations. The development guide covers SvelteKit form enhancement, hooks, and guards.

[Next chapter, audit orders and add background features](develop.en.md) · [Kit API](../function/kit.en.md) · [Frontend, backend, and API authorization](../development/README.en.md)
