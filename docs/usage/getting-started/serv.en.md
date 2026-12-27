# Store orders and expose the API

[Tutorial contents](tutorial.en.md) · [Previous chapter](create.en.md)

Add an orders feature to the full-stack project from the previous chapter. Define what the browser and server exchange, persist the data, and connect the handlers to Serv. Work from the `order-console` root. The example stores a customer display name and an amount.

<a id="quick-start"></a>
<a id="orders-console-validation"></a>

## Define the order contract

Create `packages/order-console-contract/src/orders-contract.ts`. Express amounts in cents. For example, send `1250` for 12.50.

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

// The client and server share the schema. The server validates every input.
export const OrderInputSchema = z.object({
  customer: z.string().trim().min(1).max(80),
  amountCents: z.number().int().min(1).max(10_000_000),
}).strict()
export const OrderSchema = OrderInputSchema.extend({ id: z.uuid() })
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

Try `{ customer: "Demo customer", amountCents: 1250 }`. The schema trims the name and rejects blank names, zero, fractional cents and extra fields. After a successful create, `result.data` also has a server-generated `id`. A successful list returns an array in `result.data`, empty before the first order.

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
    amount_cents: { type: 'INTEGER', notNull: true },
    created_at: { type: 'TEXT', notNull: true },
  })
}

export function listOrders() {
  // Read the 20 newest orders and break timestamp ties with the order ID.
  return reldb.sql.query<Order>(
    'SELECT id, customer, amount_cents AS "amountCents" FROM orders ORDER BY created_at DESC, id DESC LIMIT 20',
  )
}

export async function createOrder(input: OrderInput) {
  const order: Order = { ...input, id: randomUUID() }
  // Bind operator input as parameters and set the creation time on the server.
  const saved = await reldb.sql.execute(
    'INSERT INTO orders (id, customer, amount_cents, created_at) VALUES (?, ?, ?, ?)',
    [order.id, order.customer, order.amountCents, new Date().toISOString()],
  )
  return saved.success ? core.ok(order) : saved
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
    .route('list').permission('orders:read').handle(() => listOrders())
    .route('create').permission('orders:create').handle(({ input }) => createOrder(input))
    .build()
}
```

Import `createOrdersProcedures` in `index.ts` in the same directory. Add `orders: createOrdersProcedures(),` to the object returned by `createServerProcedures(options)`. In `src/server/modules/users/security-roles.ts`, keep the existing permissions in `APP_DUTIES` and add those in the table.

| Built-in account / role | Permissions to add |
| --- | --- |
| `business_operator` | `orders:read`, `orders:create` |
| `audit_admin` | `orders:read` |

At startup, `seedAppDuties()` synchronizes `APP_DUTIES` with IAM. The `admin` account can manage users and has no order grants here. Sign in again after changing the role grants.

<a id="check-orders-api"></a>

## Check your changes

Stop the old `pnpm dev` process, type-check the project, and start it again. Startup creates the table and updates role permissions. With the template’s `/api/v1` prefix, both endpoints live at `/api/v1/orders`, with GET and POST respectively. The next chapter uses the encrypted, typed client to verify both endpoints and permissions.

```sh
# Type-checking rebuilds the shared contract first.
pnpm typecheck

# Restart to apply changes to the database and roles.
pnpm dev
```

[Next chapter, create your first order from the browser](kit.en.md) · [Serv API](../function/serv.en.md) · [RelDB API](../function/reldb.en.md)
