# Sign in and process orders

[Tutorial contents](tutorial.en.md) · [Previous chapter](serv.en.md)

The order API is ready. Add a browser page that uses the generated app’s login, session refresh, and encrypted client. Full-stack uses Vite and Svelte for the frontend and Serv for the backend. The page belongs in the shared package so mobile and desktop hosts can use it later.

<a id="orders-console-iam"></a>

## Add a menu item and translations

The following paths are relative to `packages/order-console-shared/`.

- Add `orders: 'orders:read',` to the permission map inside `canOpenPage()` in `src/lib/stores/management-store.svelte.ts`.
- Add this item to the `primary` array in `src/lib/components/AppShell.svelte`.

  ```ts
  {
    id: 'orders',
    label: m.nav_orders(),
    icon: 'icon-[tabler--list-details]',
  },
  ```

- Merge the entries below into the existing message JSON. Use the same keys in all three locale files and translate the values in `messages/zh-CN.json` and `messages/ja-JP.json`. Switch the tutorial language to see the translations.

`messages/en-US.json`

```json
{
  "nav_orders": "Orders",
  "order_label": "order",
  "order_customer": "Customer",
  "order_amount": "Total",
  "order_id": "Order ID",
  "order_search": "Search last 20 by ID, customer or product",
  "order_number_invalid": "Enter a whole number from 1 to 10000000",
  "order_invalid": "Check the order details",
  "order_failed": "Could not complete the order operation",
  "order_product": "Product",
  "order_quantity": "Qty",
  "order_amount_hint": "Enter whole fen. Use 1250 for CNY 12.50.",
  "order_created": "Ordered at"
}
```

<a id="order-page"></a>

## Build the orders page

Create `src/lib/pages/orders.svelte`. The template registers it at `#/orders`. Define fields and API calls with `ui.defineCrud` and let `ui.createCrudController` manage queries and loading state. `CrudPage` provides the create dialog, table, detail view and pagination. On narrow screens, cards show the same results.

The table and cards show the last six characters of each ID. Open the desktop detail view for the full ID. Suffixes can repeat. Use the full ID for lookups and check permissions on the server. The page searches the 20 most recent orders by ID, customer or product, showing 10 per page by default. For the full history, filter and paginate on the server and return the total match count.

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

## Try creating and reading an order

Stop any running development process, then run `pnpm typecheck`, `pnpm lint` and `pnpm dev`. The message files compile before startup.

Read both role passwords in `.env.dev.local` at the project root. Use `HAI_BUSINESS_OPERATOR_PASSWORD` for the operator and `HAI_AUDIT_ADMIN_PASSWORD` for the auditor. Use separate browser sessions to keep the logins independent.

1. Sign in as `business_operator` and open Orders. Select Create. Enter “Demo customer”, “Grid notebook”, quantity `1` and a total of `1250` fen. Submit and check that the first row shows CNY 12.50 and the order time. Open the details and compare the last six characters of the ID with the first column.
2. Reload the page, restart the app and search for the customer. The order should still appear. Open Create again and try a blank amount or `1.5`. The form should block submission. The server also validates the amount.
3. Sign in as `audit_admin`. You can see the order, and the create button is hidden. To verify server authorization, use the initialized `managementApi.orders.create({ customer: 'Demo', product: 'Notebook', quantity: 1, amountCents: 1250 })` directly in an audit-user test session and expect `success: false` with `error.httpStatus === 403`.
4. Open `/#/orders` in a clean browser session. The app asks you to sign in.

![The first column shows the last six characters of each order ID, followed by customer, product, quantity, total and order time. A CNY 12.50 notebook appears first.](../images/fullstack-order.en-US.png)

Check `success` first. The encrypted response can travel over HTTP 200 while `result.error.httpStatus` reports a permission failure. Call `managementApi` from test code that imports the initialized client.

<a id="orders-sveltekit"></a>

## Using an existing SvelteKit project

Keep the order service. Read the list from `+page.server.ts` and handle writes with an action. Use Kit and IAM to check permissions on the server for both operations. The development guide covers SvelteKit form enhancement, hooks, and guards.

[Next chapter, audit orders and add background features](develop.en.md) · [Kit API](../function/kit.en.md) · [Frontend, backend, and API authorization](../development/README.en.md)
