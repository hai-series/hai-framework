# 添付ファイル・通知・ジョブを追加する

[チュートリアル目次](tutorial.ja.md) · [前の章](kit.ja.md)

注文を保存できるようになりました。次は登録した担当者の記録、権限付きの領収書ダウンロード、集計の定期送信を追加します。監査は今のローカル環境で確認できます。添付と通知に必要なサービスは各節で用意します。

<a id="order-audit"></a>

## 注文と監査を同じトランザクションで記録する

`packages/order-console-serv/src/server/orders.ts` で `@h-ai/audit` の `audit` をインポートし、`createOrder()` を以下に置き換えます。Audit はテンプレートが初期化します。

登録ハンドラーで `({ input, context })` を受け取り、`createOrder(input, { userId: context.session.userId, requestId: context.requestId })` を呼びます。Serv の `.permission('orders:create')` ガードが主体を確認します。リクエストの入力は顧客名、商品、数量、合計金額のままです。

`reldb.tx.wrapResult()` にトランザクションを任せます。コールバックが成功したときだけコミットし、挿入か監査の失敗を返すとロールバックします。コミットやロールバック自体が失敗するとその失敗が返ります。再試行する前にデータベースを確認します。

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

    // 同じ tx に渡し、注文と監査を一緒にコミットする。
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

再起動後に注文を登録し、`audit_admin` で監査画面を開きます。操作 `orders.create` を検索して、リソース ID が注文 ID と一致することを確認します。監査を有効にしたテストで `audit.log` を失敗させると、新規注文も保存されません。既存注文は引き続き読み取れます。

<a id="order-files"></a>

## 非公開の領収書を添付する

注文サービスでアクセスを確認し、サーバーで `orders/注文ID/ランダムID.pdf` のようなキーを発行します。注文 ID、オブジェクトキー、種類、チェックサムを DB に保存します。Local Storage では認可済みのダウンロード API からファイルを返せます。S3 を設定した場合は、セッションが注文と添付の両方にアクセスできることを確認してから、次の呼び出しで URL を取得してブラウザーで試します。

```ts
// objectKey は認可済みの添付レコードから取得する。5 分後は URL を取り直す。
const link = await storage.presign.getUrl(objectKey, { expiresIn: 300 })
if (!link.success)
  return link
return core.ok({ url: link.data })
```

署名 URL は期限内なら所有者が利用できます。許可ユーザーは取得できること、権限のないユーザーには URL が発行されないこと、期限切れの URL は失敗することを確認します。S3 に直接アップロードした場合は、オブジェクトの存在、サイズ、種類を確認してから注文にひも付けます。 [Storage のアップロードとダウンロード](../function/storage.ja.md#signed-urls)

<a id="order-summary"></a>

## 注文数を定期送信する

`packages/order-console-serv/config/_reach.yml` の既存の `providers` に次の項目を追加します。テンプレートにある他のチャネルも残します。

```yaml
# コンソールの受領結果で確かめる。SMTP は不要。
- name: local
  type: console
```

`packages/order-console-serv/src/server/infrastructure/runtime.ts` で既存の `audit-jobs` の項目を `bootstrap` の後ろへ移し、`enabled` の判定を削除します。`start` と `close` は残します。注文テーブルができてから Scheduler が起動し、監査のスケジュールを無効にしていても集計できます。

`packages/order-console-serv/src/server/modules/audit/audit-jobs.ts` を以下に置き換えます。UTC の前日 0 時から当日 0 時までを集計し、前日 0 時を含め、当日 0 時を除きます。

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
  // 注文には UTC の ISO 文字列を保存する。検索の境界も同じ形式にする。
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

  // キャンセルされていないことを確認してから送信する。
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

  // 注文と監査のジョブで一つの Scheduler を共有する。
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

        // 他のジョブは既存の監査ハンドラーで処理する。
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

アプリのランタイムを起動した後、結合テストでジョブを手動実行します。実行状態が `success` であることを確認します。

```ts
import { scheduler } from '@h-ai/scheduler'

// 同じ検証を二重に実行しないよう、固定のテストキーを使う。
const run = await scheduler.trigger('orders-daily-summary', { idempotencyKey: 'orders-demo-01' })
if (!run.success)
  throw new Error(run.error.message)
if (run.data.status !== 'success')
  throw new Error(`Summary ended with status ${run.data.status}`)
```

注文が当日分しかなければ、前日の集計は 0 件です。境界を調べるにはテストデータに前日 0 時の直前、前日 0 時、当日 0 時の注文を用意します。中央の一件だけが対象です。実行ログの `result` に件数と配信の受領結果が入ります。コンソールでは `delivery.messageId` がすぐに返ります。`delivery.deferred` が `true` の場合は `delivery.queueId` で配信状況を確認します。本番では集計日と宛先グループを業務キーとし、送信がタイムアウトしたら配信状況を確認してから再送を判断します。 [通知チャネルの設定](../configuration/reach.ja.md) · [Scheduler のタスクと受領結果](../function/scheduler.ja.md)

<a id="order-feedback"></a>

## 運用担当者が問題を報告できるようにする

テンプレートには Feedback の入口があります。注文登録に失敗したら、注文 ID と画面で起きたことを報告してもらいます。担当者は注文 ID やリクエスト ID で調査し、フィードバックの状態を更新します。添付は非公開の経路を使い、認証情報と決済データは元のシステムで管理します。 [ユーザーフィードバックと障害調査](../operations/feedback.ja.md)

[次の章で AI に読み取り専用ツールを追加する](acp-tools.ja.md)
