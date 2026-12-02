# Write data, use transactions, and handle files

[Feature guides](README.en.md) · [Data configuration (Chinese)](../configuration/data.md)

Start with an order record. RelDB holds the authoritative data, Cache holds temporary and shared values, Storage holds attachments, and Datapipe prepares text. Read each module's result so you can tell an absent record from a failed dependency.

## Set up local development

Use SQLite, a memory cache, and local files in an isolated environment. When multiple production instances share state, select a reachable database, Redis, and your shared object store. Apply and validate the settings before initializing their consumers. [RelDB configuration](../configuration/reldb.en.md) · [Cache configuration](../configuration/cache.en.md) · [Storage configuration](../configuration/storage.en.md)

## Roll back both writes if one fails

For example, creating an order and reserving its stock belong in one transaction. The transaction handle allows one ending operation. Once commit or rollback begins, new queries and repeated ending operations fail with `TRANSACTION_FAILED`. Wait for the first result before handling a failure.

In a Node project, install RelDB. Save this as `rollback.mts` and run `node rollback.mts`. The first write inserts an order. The second uses the same primary key and fails. The thrown error rolls back the first insert.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/reldb
```

```ts
import { reldb } from '@h-ai/reldb'
import process from 'node:process'

const ready = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!ready.success)
  throw new Error(ready.error.message)

try {
  const table = await reldb.sql.execute('CREATE TABLE example_orders (id TEXT PRIMARY KEY, title TEXT NOT NULL)')
  if (!table.success)
    throw new Error(table.error.message)

  // Insert order-1, then repeat the primary key to trigger a constraint failure.
  const result = await reldb.tx.wrap(async (tx) => {
    const sql = 'INSERT INTO example_orders (id, title) VALUES (?, ?)'
    const saved = await tx.execute(sql, ['order-1', 'First order'])
    if (!saved.success)
      throw new Error(saved.error.message, { cause: saved.error })
    const duplicate = await tx.execute(sql, ['order-1', 'Duplicate order'])
    if (!duplicate.success)
      throw new Error(duplicate.error.message, { cause: duplicate.error })
  })
  if (result.success)
    throw new Error('Expected a duplicate-key failure')

  // Query outside the transaction. There should be zero rows after rollback.
  const rows = await reldb.sql.query<{ id: string }>('SELECT id FROM example_orders')
  if (!rows.success)
    throw new Error(rows.error.message)
  if (rows.data.length !== 0)
    throw new Error('Expected the first insert to be rolled back')
  process.stdout.write(`Rows after rollback: ${rows.data.length}\n`)
}
finally {
  const closed = await reldb.close()
  if (!closed.success)
    throw new Error(closed.error.message)
}
```

The script prints `Rows after rollback: 0`. `reldb.tx.wrap()` commits when the callback returns normally, including a normal return of a failed `HaiResult`. To return the original business error, use an explicit transaction and check `rollback()` or `commit()`. [RelDB transactions](../function/reldb.en.md#transactions)

## Verify the shared backends

For PostgreSQL or MySQL, use an isolated database, a least-privileged account, and a trusted certificate. Inject the connection setting, validate it, initialize RelDB, and run a read-only query. Test a rejected certificate and a timeout. Check pool acquisition and query timeouts separately. Back up before schema changes. MySQL DDL can commit implicitly, so keep migration steps repeatable. [Database connections and TLS (Chinese)](../configuration/data.md#数据库类型与地址)

For Cache, exercise expiration, conditional writes, and lock ownership. Memory structures share the same key namespace. Expired keys appear absent, and operations on the wrong data type fail. Redis Cluster operations involving multiple keys need compatible hash slots. Check the Boolean payload of conditional writes and retain the lock owner for release or renewal. [Cache APIs](../function/cache.en.md)

For private files, authorize the key on the server before issuing a short-lived S3 URL. Test an unauthorized key and an expired URL. Check each per-object result of a batch delete, and look up the current object state after an unknown outcome. Back up local files and their `.hai-storage-meta/` data together. A read fails when its required metadata is missing. [Storage API](../function/storage.en.md)

## Clean and split text

Keep the source and chunk order. For `abcdefghij`, character chunks with `maxSize: 4` and `overlap: 0` produce `abcd`, `efgh`, `ij`; with `overlap: 1` they produce `abcd`, `defg`, `ghij`. Overlap keeps some local context and increases embedding and storage work. When chunking fails, fix the input or settings before embedding. [Datapipe example](../function/datapipe.en.md#text-import-guide)
