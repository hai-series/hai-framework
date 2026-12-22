# Data, transactions, and attachments

Use RelDB for orders and stock, Cache for short-lived summaries, and Storage for receipt content. The database owns order state and access decisions. Cached summaries and download links derive from those records.

<a id="order-transaction"></a>

## Create the order and reserve stock together

Use this in a server where RelDB is initialized. The migration must create `orders(id, status)` and `stock(sku, available)` with a primary key on `id` and `sku` respectively. The app generates `orderId` and validates the requested `sku`. The `?` placeholders work with SQLite and MySQL. See the RelDB reference for PostgreSQL parameters. This example reserves one unit. Include line items and application audit in the same transaction if they must commit together.

```ts
import { reldb } from '@h-ai/reldb'

export function createOrder(orderId: string, sku: string) {
  return reldb.tx.wrap(async (tx) => {
    // Insert the order with parameterized SQL. A database error exits the callback and rolls back.
    const saved = await tx.execute(
      'INSERT INTO orders (id, status) VALUES (?, ?)',
      [orderId, 'pending'],
    )
    if (!saved.success)
      throw new Error(saved.error.message, { cause: saved.error })

    // Reserve a unit only if stock is available. Zero updated rows must also abort the transaction.
    const reserved = await tx.execute(
      'UPDATE stock SET available = available - 1 WHERE sku = ? AND available > 0',
      [sku],
    )
    if (!reserved.success)
      throw new Error(reserved.error.message, { cause: reserved.error })
    if (reserved.data.changes !== 1)
      throw new Error('Stock unavailable')

    return { orderId }
  })
}
```

Check `success` on the returned transaction result. Start with one unit in stock. The first request should leave a pending order and zero units. Try a second request with a different order ID. It should fail, leaving only the first order. If the callback returns a failure object normally, `wrap` still attempts to commit. Use an explicit transaction and check the rollback result when you need to preserve a specific application error. [SQL parameters and transactions](../function/reldb.en.md)

## Cache display data

Use `cache.kv.set('orders:summary:day', summary, { ex: 60 })` to cache a serializable summary already computed by the application and visible to the whole site. For per-user or per-tenant figures, put the authorized scope into the key. On a read, check `success` first. A successful `data === null` means a miss, so fetch from the database. If you set `nx`, also handle `data === false`, which means the old value was retained. Invalidate affected summaries after order writes according to the consistency you need. [Cache reads and conditional writes](../function/cache.en.md)

With Cache initialized, use this to warm a tenant's order summary. If two requests try at the same time, the one that writes the entry receives `success: true, data: true`.

```ts
import { cache } from '@h-ai/cache'

export function cacheDailySummary(
  tenantId: string,
  summary: { pending: number, shipped: number },
) {
  // Get the tenant ID from a trusted session. This example summarizes tenant-visible orders.
  const key = `orders:tenant:${tenantId}:daily-summary`
  // Cache for 60 seconds. nx retains an existing summary until expiry or invalidation.
  return cache.kv.set(key, summary, { ex: 60, nx: true })
}
```

<a id="private-attachments"></a>

## Issue links only to authorized users

Assign each attachment an app-generated object key and record its order in the database. Use the example in a server configured for private object storage. Get `userId` from the authenticated session and implement `findAuthorizedKey` to query accessible receipts. When using Local storage, you can serve files through an authorized application download route. [Storage configuration](../configuration/storage.en.md)

```ts
import { core, HaiCommonError } from '@h-ai/core'
import { storage } from '@h-ai/storage'

export async function createReceiptLink(
  userId: string,
  orderId: string,
  findAuthorizedKey: (userId: string, orderId: string) => Promise<string | null>,
) {
  // Resolve the receipt key from the database for the authenticated user.
  const key = await findAuthorizedKey(userId, orderId)
  if (!key)
    return core.err(HaiCommonError.NOT_FOUND)

  // Return a five-minute download URL when signing succeeds, or propagate the failure.
  return storage.presign.getUrl(key, { expiresIn: 300 })
}
```

Check that an existing receipt downloads, another account cannot get a link, and an expired link fails. A holder can use the link until it expires, so keep it out of logs. For batch deletes, check every object's result and verify storage state when the outcome is uncertain. [Signed downloads and per-object results](../function/storage.en.md)

## Move from local to shared services

Use SQLite, in-memory Cache, and local files on a development machine. On multiple nodes, use shared services for orders, sessions, and attachments. Test cross-node reads after writes, session revocation, and object access. Verify the backup can be restored before migration, and exercise image rollback and data recovery separately. To make receipts or policies searchable, clean and chunk the documents with Datapipe, keep their sources, then connect [AI retrieval](ai.en.md#policy-retrieval). [Data configuration](../configuration/data.en.md) · [Datapipe text import](../function/datapipe.en.md#text-import-guide)
