# Add attachments, notifications, and jobs

[Tutorial contents](tutorial.en.md) · [Previous chapter](kit.en.md)

Orders are already persisted. Add three everyday operations next. Record who created an order, restrict receipt downloads, and send periodic summaries. Verify auditing in the existing local app. Set up the additional services described for attachments and notifications.

<a id="order-audit"></a>

## Write the order and audit entry in the same transaction

In `packages/order-console-serv/src/server/orders.ts`, import `audit` from `@h-ai/audit`. Replace `createOrder()` with the implementation below. The generated app already initializes Audit.

Change the create handler to accept `({ input, context })` and call `createOrder(input, { userId: context.session.userId, requestId: context.requestId })`. The Serv `.permission('orders:create')` guard supplies the identity. The request input still contains the customer, product, quantity and total.

Let `reldb.tx.wrapResult()` own the transaction. It commits only when the callback succeeds. Returning a failed insert or audit result triggers rollback. If commit or rollback itself fails, the caller receives that transaction failure. Check the database before retrying.

```ts
export async function createOrder(input: OrderInput, actor: { userId: string, requestId: string }) {
  const order: Order = {
    ...input,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  }
  return reldb.tx.wrapResult(async (tx) => {
    const saved = await tx.execute(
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
    if (!saved.success)
      return saved

    // Pass the same tx so both writes commit together.
    const recorded = await audit.log({
      action: 'orders.create',
      resource: 'orders',
      resourceId: order.id,
      category: 'business',
      userId: actor.userId,
      requestId: actor.requestId,
    }, tx)
    if (!recorded.success)
      return recorded
    return core.ok(order)
  })
}
```

Restart and add an order. In the audit page as `audit_admin`, search for `orders.create` and check that its resource ID matches the order. With auditing enabled, make `audit.log` fail in a test and confirm that the new order is absent. Existing orders remain readable and are independent of the new audit entries.

<a id="order-files"></a>

## Attach a private receipt

The order service checks access first, then generates an object key such as `orders/order-id/random-id.pdf`. Store the order ID, object key, type, and checksum in the database. For Local Storage, use an authorized download endpoint. With S3 configured, check that the session can access both the order and its attachment, then call the following and try the download in the browser.

```ts
// Resolve objectKey from the authorized attachment record. Request a new URL after five minutes.
const link = await storage.presign.getUrl(objectKey, { expiresIn: 300 })
if (!link.success)
  return link
return core.ok({ url: link.data })
```

Anyone who holds a signed URL can use it until it expires. Check that an authorized user can download, an unauthorized user cannot obtain the URL, and an expired URL fails. For a direct S3 upload, check that the object exists and has the expected size and type before associating it with an order. [Storage uploads and downloads](../function/storage.en.md#signed-urls)

<a id="order-summary"></a>

## Send a scheduled order count

Append this provider to the existing `providers` list in `packages/order-console-serv/config/_reach.yml`. Keep the other template channels.

```yaml
# Use the console receipt for this exercise. SMTP is unnecessary.
- name: local
  type: console
```

In `packages/order-console-serv/src/server/infrastructure/runtime.ts`, move the existing `audit-jobs` entry after `bootstrap` and remove its `enabled` predicate. Keep its existing `start` and `close`. This starts Scheduler after the order table exists and runs the summary even when audit scheduling is off.

Replace `packages/order-console-serv/src/server/modules/audit/audit-jobs.ts` with the code below. The summary includes orders from midnight yesterday up to, but excluding, midnight today in UTC.

```ts
import type { HaiResult } from '@h-ai/core'
import { audit } from '@h-ai/audit'
import { core } from '@h-ai/core'
import { reach } from '@h-ai/reach'
import { reldb } from '@h-ai/reldb'
import { HaiSchedulerError, scheduler, SchedulerConfigSchema } from '@h-ai/scheduler'
import { serverM } from '../../common/messages.js'

const summaryId = 'orders-daily-summary'

async function sendDailySummary(startedAt: number, signal: AbortSignal) {
  // Orders use UTC ISO strings. Use the same format for the query bounds.
  const date = new Date(startedAt)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  const day = date.getUTCDate()
  const from = new Date(Date.UTC(year, month, day - 1)).toISOString()
  const until = new Date(Date.UTC(year, month, day)).toISOString()
  const total = await reldb.sql.get<{ count: number }>(
    'SELECT COUNT(*) AS count FROM orders WHERE created_at >= ? AND created_at < ?',
    [from, until],
  )
  if (!total.success)
    throw new Error(total.error.message)

  // Check for cancellation before sending.
  signal.throwIfAborted()
  const count = total.data?.count ?? 0
  const sent = await reach.send({
    provider: 'local',
    to: 'operations@example.invalid',
    body: `Orders recorded: ${count}`,
  })
  if (!sent.success)
    throw new Error(sent.error.message)
  return { count, delivery: sent.data }
}

export async function startAuditJobs(): Promise<HaiResult<void>> {
  const schedule = audit.schedulerPlan
  const config = SchedulerConfigSchema.safeParse(core.config.get('scheduler') ?? {})
  if (!config.success)
    return core.err(HaiSchedulerError.CONFIG_ERROR, serverM('busy'), config.error)

  // Order and audit jobs share one Scheduler instance.
  const initialized = await scheduler.init({
    ...config.data,
    tasks: [
      ...(schedule?.tasks ?? []),
      {
        id: summaryId,
        name: 'Daily order summary',
        cron: '0 2 * * *',
        timezone: 'UTC',
      },
    ],
    hooks: {
      ...schedule?.hooks,
      async onTaskExecute(event) {
        if (event.context.taskId === summaryId)
          return sendDailySummary(event.startedAt, event.signal)

        // Other jobs still use their existing audit handler.
        const executeAudit = schedule?.hooks.onTaskExecute
        if (!executeAudit)
          throw new Error('No handler configured for this task')
        return executeAudit(event)
      },
    },
  })
  if (!initialized.success) {
    await scheduler.close()
    return initialized
  }
  const started = scheduler.start()
  if (!started.success)
    await scheduler.close()
  return started
}
```

Trigger the job manually in an integration test after the application runtime has started. Check for execution status `success`.

```ts
import { scheduler } from '@h-ai/scheduler'

// Use a stable test key to avoid running the same exercise twice.
const run = await scheduler.trigger('orders-daily-summary', { idempotencyKey: 'orders-demo-01' })
if (!run.success)
  throw new Error(run.error.message)
if (run.data.status !== 'success')
  throw new Error(`Summary ended with status ${run.data.status}`)
```

If your only orders were created today, yesterday’s summary is 0. To check the boundaries, seed three orders in test data. Put one just before yesterday’s midnight, one exactly at yesterday’s midnight, and one at today’s midnight. Only the middle record should count. The execution log’s `result` holds the count and send receipt. The console returns `delivery.messageId` immediately. If `delivery.deferred` is `true`, check delivery status using `delivery.queueId`. In production, form a business key from the reporting date and recipient group. After a timeout, check delivery before sending again. [Notification channel settings](../configuration/reach.en.md) · [Scheduler tasks and receipts](../function/scheduler.en.md)

<a id="order-feedback"></a>

## Give operators a place to report problems

The template has a Feedback entry. When order creation fails, ask operators for the order ID and what they saw. Use the order and request IDs to trace the incident, then update its feedback status. Use private access for feedback attachments and keep credentials and payment data in their original systems. [Troubleshoot user feedback](../operations/feedback.en.md)

[Next chapter, give AI a read-only tool](acp-tools.en.md)
