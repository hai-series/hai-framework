# 保存订单并发布 API

[教程目录](tutorial.md) · [上一步](create.md)

在上一章生成的 Fullstack 工程中添加一个订单领域。先约定浏览器和服务端传什么，再把数据落库，最后把接口交给 Serv。所有操作都在 `order-console` 根目录进行。每笔订单只含一种商品，记录客户名称、商品、数量和订单总额。

<a id="quick-start"></a>
<a id="orders-console-validation"></a>

## 声明订单契约

新建 `packages/order-console-contract/src/orders-contract.ts`。金额用整数分。比如 12.50 元传 `1250`。

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

// 前端和后端共用一套字段约束，服务端会重新校验输入。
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
  // 这里声明业务路径，Serv 会加上应用配置的 API 前缀。
  list: apiContract.route({ method: 'GET', path: '/orders' })
    .output(apiContract.haiResultSchema(z.array(OrderSchema))),
  create: apiContract.route({ method: 'POST', path: '/orders' })
    .input(OrderInputSchema)
    .output(apiContract.haiResultSchema(OrderSchema)),
}
```

在同目录的 `index.ts` 增加 `export * from './orders-contract.js'`。在 `order-console-contract.ts` 导入 `ordersContract`，再在 `orderConsoleContract` 的顶层对象加 `orders: ordersContract,`。这样前端会看到 `managementApi.orders.list()` 和 `managementApi.orders.create(input)`。

试着提交 `{ customer: "演示客户", product: "方格笔记本", quantity: 1, amountCents: 1250 }`。客户名称和商品去掉首尾空白后不能为空，数量和总额都要填正整数。创建成功后，`result.data` 包含服务端生成的 `id` 和下单时间 `createdAt`。查询返回数组，创建第一单前为空数组。

<a id="orders-db"></a>

## 在数据库保存订单

新建 `packages/order-console-serv/src/server/orders.ts`。开发环境已有 SQLite，沿用模板初始化的 RelDB。

```ts
import type { Order, OrderInput } from 'order-console-contract'
import { randomUUID } from 'node:crypto'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'

export function initOrders() {
  // 首次运行建表，重启时沿用已有订单。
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
  // 只读最近 20 条。同一时间的订单按 ID 打破排序并列。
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
  // 操作员输入通过参数绑定，创建时间由服务端提供。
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

在 `packages/order-console-serv/src/server/infrastructure/runtime.ts` 添加 `import { initOrders } from '../orders.js'`。在 `bootstrap` 的 `start` 内，紧跟 `initBusinessSettings()` 的检查加上 `requireInitialized(await initOrders(), 'orders')`。建表异常时，进程启动就会报错。表结构开始变动后，用版本化迁移更新已有数据库。

<a id="orders-console-auth"></a>

## 按职责开放接口

新建 `packages/order-console-serv/src/server/procedures/orders-procedures.ts`。读和写采用不同权限。

```ts
import type { ServContext } from '@h-ai/serv'
import { serv } from '@h-ai/serv'
import { ordersContract } from 'order-console-contract'
import { createOrder, listOrders } from '../orders.js'

export function createOrdersProcedures() {
  // 每次请求都由服务端检查权限，包括直接调用 API 的请求。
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

在同目录的 `index.ts` 导入 `createOrdersProcedures`，在 `createServerProcedures(options)` 返回的对象里增加 `orders: createOrdersProcedures(),`。然后找到 `src/server/modules/users/security-roles.ts` 的 `APP_DUTIES`，保留现有权限并追加下表中的权限。

| 模板自带账户 / 角色 | 追加权限 |
| --- | --- |
| `business_operator` | `orders:read`, `orders:create` |
| `audit_admin` | `orders:read` |

启动时 `seedAppDuties()` 会把 `APP_DUTIES` 同步到 IAM。用 `admin` 看到用户列表，不代表它有订单权限。新增权限后重新登录，使用当前角色的权限验证。

在各文件现有的相对导入末尾添加新导入。保持权限数组原有的格式，每行一个权限时也将新增权限分行写。

<a id="check-orders-api"></a>

## 检查改动

结束之前的 `pnpm dev`，再运行类型检查和代码检查，通过后重新启动。启动时会建表并更新角色情况。配置以模板的 `/api/v1` 为前缀，两个接口都在 `/api/v1/orders`，分别接受 GET 和 POST。下一章通过已加密的类型化客户端验证这两个接口和读写权限。

```sh
# 跑类型检查会先重新构建共享契约。
pnpm typecheck
pnpm lint

# 重启服务以更新数据库和角色。
pnpm dev
```

[下一章从浏览器写入第一单](kit.md) · [Serv 功能说明](../function/serv.md) · [RelDB 功能说明](../function/reldb.md)
