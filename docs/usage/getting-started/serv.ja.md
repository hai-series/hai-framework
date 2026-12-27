# 注文を保存して API を公開する

[チュートリアル目次](tutorial.ja.md) · [前の章](create.ja.md)

前章で生成したフルスタックプロジェクトに注文機能を追加します。ブラウザーとサーバー間のデータを定義し、DB に保存し、処理を Serv に接続します。作業は `order-console` のルートから行います。この例で保存するのは顧客の表示名と金額です。

<a id="quick-start"></a>
<a id="orders-console-validation"></a>

## 注文 API の契約を定義する

`packages/order-console-contract/src/orders-contract.ts` を作成します。金額はセント単位で扱います。例えば 12.50 は `1250` として送信します。

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

// 画面とサーバーで同じスキーマを共有し、サーバー側でも入力を検証する。
export const OrderInputSchema = z.object({
  customer: z.string().trim().min(1).max(80),
  amountCents: z.number().int().min(1).max(10_000_000),
}).strict()
export const OrderSchema = OrderInputSchema.extend({ id: z.uuid() })
export type OrderInput = z.infer<typeof OrderInputSchema>
export type Order = z.infer<typeof OrderSchema>

export const ordersContract = {
  // Serv が設定された API プレフィックスをパスに付ける。
  list: apiContract.route({ method: 'GET', path: '/orders' })
    .output(apiContract.haiResultSchema(z.array(OrderSchema))),
  create: apiContract.route({ method: 'POST', path: '/orders' })
    .input(OrderInputSchema)
    .output(apiContract.haiResultSchema(OrderSchema)),
}
```

同じディレクトリの `index.ts` に `export * from './orders-contract.js'` を追加します。`order-console-contract.ts` で `ordersContract` をインポートし、`orderConsoleContract` のトップレベルに `orders: ordersContract,` を追加すると、フロントエンドで `managementApi.orders.list()` と `managementApi.orders.create(input)` を呼べます。

画面から `{ customer: "デモ顧客", amountCents: 1250 }` を送ります。顧客名は前後の空白を取り除き、空白だけの名前、0、小数、余分な項目は拒否します。登録成功時の `result.data` にはサーバーが発行した `id` が加わります。一覧取得時の `result.data` は配列で、初回は空です。

<a id="orders-db"></a>

## 注文を DB に保存する

`packages/order-console-serv/src/server/orders.ts` を作成します。開発環境ではテンプレートが初期化する RelDB と SQLite を使います。

```ts
import type { Order, OrderInput } from 'order-console-contract'
import { randomUUID } from 'node:crypto'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'

export function initOrders() {
  // 初回起動でテーブルを作成し、再起動後も既存注文を使う。
  return reldb.ddl.createTable('orders', {
    id: { type: 'TEXT', primaryKey: true },
    customer: { type: 'TEXT', notNull: true },
    amount_cents: { type: 'INTEGER', notNull: true },
    created_at: { type: 'TEXT', notNull: true },
  })
}

export function listOrders() {
  // 最新 20 件を取得し、同じ時刻の注文は ID で順序を決める。
  return reldb.sql.query<Order>(
    'SELECT id, customer, amount_cents AS "amountCents" FROM orders ORDER BY created_at DESC, id DESC LIMIT 20',
  )
}

export async function createOrder(input: OrderInput) {
  const order: Order = { ...input, id: randomUUID() }
  // 担当者の入力はパラメーターで渡し、登録時刻はサーバーで記録する。
  const saved = await reldb.sql.execute(
    'INSERT INTO orders (id, customer, amount_cents, created_at) VALUES (?, ?, ?, ?)',
    [order.id, order.customer, order.amountCents, new Date().toISOString()],
  )
  return saved.success ? core.ok(order) : saved
}
```

`packages/order-console-serv/src/server/infrastructure/runtime.ts` に `import { initOrders } from '../orders.js'` を追加します。`bootstrap` の `start` で `initBusinessSettings()` の確認直後に `requireInitialized(await initOrders(), 'orders')` を加えます。テーブル作成に失敗すると起動時に分かります。本番環境の既存テーブルを変更する際は、バージョン管理されたマイグレーションを使います。

<a id="orders-console-auth"></a>

## 担当者の権限に応じて API を公開する

`packages/order-console-serv/src/server/procedures/orders-procedures.ts` を作成します。読み取りと書き込みには別々の権限を設けます。

```ts
import type { ServContext } from '@h-ai/serv'
import { serv } from '@h-ai/serv'
import { ordersContract } from 'order-console-contract'
import { createOrder, listOrders } from '../orders.js'

export function createOrdersProcedures() {
  // API を直接呼び出した場合も、サーバーがリクエストごとに権限を検証する。
  return serv.implement(ordersContract)
    .context<ServContext>()
    .route('list').permission('orders:read').handle(() => listOrders())
    .route('create').permission('orders:create').handle(({ input }) => createOrder(input))
    .build()
}
```

同じディレクトリの `index.ts` で `createOrdersProcedures` をインポートします。`createServerProcedures(options)` の戻り値に `orders: createOrdersProcedures(),` を追加します。次に `src/server/modules/users/security-roles.ts` の `APP_DUTIES` を開き、既存権限に表の権限を追加します。

| テンプレートのアカウント・ロール | 追加する権限 |
| --- | --- |
| `business_operator` | `orders:read`, `orders:create` |
| `audit_admin` | `orders:read` |

起動時に `seedAppDuties()` が `APP_DUTIES` を IAM に反映します。ユーザー管理用の `admin` には注文権限を付与していません。権限を更新したらログインし直して確認します。

<a id="check-orders-api"></a>

## 変更を確認する

実行中の `pnpm dev` を止めてから、型チェックと再起動を行います。起動時にテーブルが作成され、ロールが更新されます。テンプレートのプレフィックスは `/api/v1` で、二つの API は同じ `/api/v1/orders` で GET と POST に分かれます。次章では暗号化された型付きクライアントから両方の API と権限を確認します。

```sh
# 型チェックの前に共有契約が再ビルドされる。
pnpm typecheck

# 再起動してデータベースとロールに変更を適用する。
pnpm dev
```

[次の章でブラウザーから最初の注文を登録する](kit.ja.md) · [Serv API](../function/serv.ja.md) · [RelDB API](../function/reldb.ja.md)
