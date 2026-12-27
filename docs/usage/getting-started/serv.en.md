# Store orders and expose the API

[Tutorial contents](tutorial.en.md) · [Previous chapter](create.en.md)

Add an orders feature to the full-stack project from the previous chapter. Define what the browser and server exchange, persist the data, and connect the handlers to Serv. Work from the `order-console` root. Each order covers one product and stores the customer, product, quantity and total.

<a id="quick-start"></a>
<a id="orders-console-validation"></a>

## Define the order contract

Create `packages/order-console-contract/src/orders-contract.ts`. The API stores the order total in fen. Send `1250` for CNY 12.50.

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

// The client and server share the schema. The server validates every input.
export const OrderInputSchema = z.object({
  customer: z.string().trim().min(1).max(80),
  product: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(1).max(10_000_000),
  amountCents: z.number().int().min(1).max(10_000_000),
}).strict()
export const OrderSchema = OrderInputSchema.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
})
export type OrderInput = z.infer<typeof OrderInputSchema>
export type Order = z.infer<typeof OrderSchema>

export const ordersContract = {
  // Serv adds the application’s API prefix to the route path.
  list: apiContract.route({ method: 'GET', path: '/orders' })
    .output(apiContract.haiResultSchema(z.array(OrderSchema))),
  create: apiContract.route({ method: 'POST', path: '/orders' })
    .input(OrderInputSchema)
    .output(apiContract.haiResultSchema(OrderSchema)),
}
```

Add `export * from './orders-contract.js'` to `index.ts` in the same directory. In `order-console-contract.ts`, import `ordersContract` and add `orders: ordersContract,` to the top-level object in `orderConsoleContract`. The browser client now has `managementApi.orders.list()` and `managementApi.orders.create(input)`.

Submit `{ customer: "Demo customer", product: "Grid notebook", quantity: 1, amountCents: 1250 }`. Both names must contain text after trimming. Quantity and total must be positive integers. On success, `result.data` includes the server-generated `id` and `createdAt`. The list returns an array, empty before the first order.

<a id="orders-db"></a>

## Save orders in the database

Create `packages/order-console-serv/src/server/orders.ts`. Reuse RelDB from the template, which already configures SQLite for development.

```ts
import type { Order, OrderInput } from 'order-console-contract'
import { randomUUID } from 'node:crypto'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'

export function initOrders() {
  // Create the table on first startup and keep existing orders on restart.
  return reldb.ddl.createTable('orders', {
    id: { type: 'TEXT', primaryKey: true },
    customer: { type: 'TEXT', notNull: true },
    product: { type: 'TEXT', notNull: true },
    quantity: { type: 'INTEGER', notNull: true },
    amount_cents: { type: 'INTEGER', notNull: true },
    created_at: { type: 'TEXT', notNull: true },
  })
}

export function listOrders() {
  // Read the 20 newest orders and break timestamp ties with the order ID.
  return reldb.sql.query<Order>(
    `SELECT id, customer, product, quantity, amount_cents AS "amountCents", created_at AS "createdAt"
     FROM orders ORDER BY created_at DESC, id DESC LIMIT 20`,
  )
}

export async function createOrder(input: OrderInput) {
  const order: Order = {
    ...input,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  }
  // Bind operator input as parameters and set the creation time on the server.
  const saved = await reldb.sql.execute(
    'INSERT INTO orders (id, customer, product, quantity, amount_cents, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      order.id,
      order.customer,
      order.product,
      order.quantity,
      order.amountCents,
      order.createdAt,
    ],
  )
  return saved.success
    ? core.ok(order)
    : saved
}
```

In `packages/order-console-serv/src/server/infrastructure/runtime.ts`, add `import { initOrders } from '../orders.js'`. In the `bootstrap` step’s `start` function, add `requireInitialized(await initOrders(), 'orders')` after the `initBusinessSettings()` check. A table creation failure now stops startup. Use versioned migrations when you need to change tables in an existing deployment.

<a id="orders-console-auth"></a>

## Authorize the endpoints by role

Create `packages/order-console-serv/src/server/procedures/orders-procedures.ts`. Use separate permissions for reading and writing.

```ts
import type { ServContext } from '@h-ai/serv'
import { serv } from '@h-ai/serv'
import { ordersContract } from 'order-console-contract'
import { createOrder, listOrders } from '../orders.js'

export function createOrdersProcedures() {
  // The server checks permissions on every request, including direct API calls.
  return serv.implement(ordersContract)
    .context<ServContext>()
    .route('list')
    .permission('orders:read')
    .handle(() => listOrders())
    .route('create')
    .permission('orders:create')
    .handle(({ input }) => createOrder(input))
    .build()
}
```

Import `createOrdersProcedures` in `index.ts` in the same directory. Add `orders: createOrdersProcedures(),` to the object returned by `createServerProcedures(options)`. In `src/server/modules/users/security-roles.ts`, keep the existing permissions in `APP_DUTIES` and add those in the table.

| Built-in account / role | Permissions to add |
| --- | --- |
| `business_operator` | `orders:read`, `orders:create` |
| `audit_admin` | `orders:read` |

At startup, `seedAppDuties()` synchronizes `APP_DUTIES` with IAM. The `admin` account can manage users and has no order grants here. Sign in again after changing the role grants.

Place the new relative imports after the existing ones. Match each permissions array’s layout and keep one permission per line in multiline arrays.

<a id="check-orders-api"></a>

## Check your changes

Stop the old `pnpm dev` process, run the type checker and linter, then restart the app. Startup creates the table and updates role permissions. With the template’s `/api/v1` prefix, both endpoints live at `/api/v1/orders`, with GET and POST respectively. The next chapter uses the encrypted, typed client to verify both endpoints and permissions.

```sh
# Type-checking rebuilds the shared contract first.
pnpm typecheck
pnpm lint

# Restart to apply changes to the database and roles.
pnpm dev
```

[Next chapter, create your first order from the browser](kit.en.md) · [Serv API](../function/serv.en.md) · [RelDB API](../function/reldb.en.md)
