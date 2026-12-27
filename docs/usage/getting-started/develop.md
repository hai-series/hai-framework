# 添加附件、通知与后台任务

[教程目录](tutorial.md) · [上一步](kit.md)

订单已经能保存。现在补上三项日常工作需要的能力：记录谁新建了订单，只让授权用户下载凭证，以及定期发送汇总。审计可以在现有本机项目验证，附件和通知按各节准备环境。

<a id="order-audit"></a>

## 把订单和审计放在同一事务里

在 `packages/order-console-serv/src/server/orders.ts` 导入 `audit`（`@h-ai/audit`），把原来的 `createOrder()` 替换为下方版本。生成项目已经初始化 Audit。

把处理器签名改为 `({ input, context })`，调用 `createOrder(input, { userId: context.session.userId, requestId: context.requestId })`。身份来自 Serv 的 `.permission('orders:create')` 守卫，业务输入仍是客户名、商品、数量和总额。

把事务交给 `reldb.tx.wrapResult()` 管理。回调返回成功才提交。插入或审计任一步失败就返回该失败，框架会回滚。提交或回滚本身失败时，调用方收到事务失败，需要先核对数据库中的实际结果，再决定是否重试。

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

    // 传入同一个 tx，让审计和订单一起提交。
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

重启后新建一单，切到 `audit_admin` 在审计页按动作 `orders.create` 查找，资源 ID 应等于订单号。手动写入的业务审计不依赖自动采集开关。可在测试里让 `audit.log` 返回失败，确认订单也未写入。既有订单仍可查，历史事件无需补造。

<a id="order-files"></a>

## 给订单附上私有凭证

订单服务按订单号校验访问权限后，由服务端生成对象 key，例如 `orders/订单ID/随机ID.pdf`。在数据库保存订单号、对象 key、类型和校验和。Local Storage 可从已经授权的下载端点返回文件。已配置 S3 时，可先验证订单和附件属于当前会话可以访问的范围，再执行下面的调用，在浏览器下载验证。

```ts
// objectKey 来自已授权的附件记录。五分钟后必须重新申请。
const link = await storage.presign.getUrl(objectKey, { expiresIn: 300 })
if (!link.success)
  return link
return core.ok({ url: link.data })
```

签名 URL 在有效期内可被持有者使用。验收同一用户可下载、另一位无权用户取不到地址、地址过期后无法继续使用。若用 S3 直传，确认对象存在、大小和类型符合预期后再关联订单。 [Storage 下载与上传](../function/storage.md#signed-urls)

<a id="order-summary"></a>

## 定时发送订单数量

在 `packages/order-console-serv/config/_reach.yml` 的现有 `providers` 列表中追加以下本地渠道，保留模板的其他渠道。

```yaml
# 用控制台回执演练，无需 SMTP。
- name: local
  type: console
```

在 `packages/order-console-serv/src/server/infrastructure/runtime.ts` 中，把现有的 `audit-jobs` 整个条目移到 `bootstrap` 之后，并删掉它的 `enabled` 判断。这样应用先建订单表，再启动调度器，即使审计计划未启用也能跑汇总。保留原来的 `start` 和 `close`。

把 `packages/order-console-serv/src/server/modules/audit/audit-jobs.ts` 替换为以下代码。汇总统计 UTC 昨天零点到今天零点间的订单，包含起点，排除终点。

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
  // 订单写入的是 UTC ISO 字符串，起止边界使用同一格式。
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

  // 任务被取消后停止后续发送。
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

  // 订单与审计共享同一个 Scheduler 实例。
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

        // 其他任务仍按原来的审计回调执行。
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

在已启动应用运行时的集成测试里手动触发。只有执行结果为 `success` 才说明任务完成。

```ts
import { scheduler } from '@h-ai/scheduler'

// 用固定测试键避免重复触发同一次演练。
const run = await scheduler.trigger('orders-daily-summary', { idempotencyKey: 'orders-demo-01' })
if (!run.success)
  throw new Error(run.error.message)
if (run.data.status !== 'success')
  throw new Error(`Summary ended with status ${run.data.status}`)
```

今天才新增订单时，昨天的汇总会是 0。为了验证边界，在测试数据中分别放一条昨天零点前、昨天零点和今天零点的订单，汇总应只计入中间一条。执行记录的 `result` 保存统计数和发送回执。控制台渠道即时返回 `delivery.messageId`。若 `delivery.deferred` 为 `true`，用 `delivery.queueId` 查询投递状态。生产中用报表日期和收件组组成业务键。发送超时先核对接收端，再决定是否补发。 [通知渠道配置](../configuration/reach.md) · [Scheduler 任务与回执](../function/scheduler.md)

<a id="order-feedback"></a>

## 让运营能报告问题

模板已有 Feedback 入口。录单出错时让运营提交订单号和页面显示的现象。处理者先按订单号和请求编号找日志，再更新反馈状态。附件走反馈模块的私有访问链路，凭据和支付材料留在原系统。 [用户反馈与排障](../operations/feedback.md)

[下一章给 AI 一个只读工具](acp-tools.md)
