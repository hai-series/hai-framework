# データ・トランザクション・添付ファイル

注文と在庫は RelDB、短時間の集計は Cache、領収書の内容は Storage に置きます。状態とアクセス権限は DB の注文や添付の記録から判断し、キャッシュとリンクはその記録を基に作ります。

<a id="order-transaction"></a>

## 注文の作成と在庫の確保を同時に行う

RelDB を初期化したサーバーで使います。マイグレーションで `orders(id, status)` と `stock(sku, available)` を作成し、それぞれ `id` と `sku` を主キーにします。`orderId` はアプリで発行し、利用者が指定した `sku` は検証します。例の `?` は SQLite と MySQL 用です。PostgreSQL のパラメーターは RelDB の資料を参照してください。例では一商品を一個確保します。明細や業務監査が注文と一緒に確定する必要があれば、同じトランザクションに入れます。

```ts
import { reldb } from '@h-ai/reldb'

export function createOrder(orderId: string, sku: string) {
  return reldb.tx.wrap(async (tx) => {
    // パラメーター化した SQL で注文を追加する。DB エラーでコールバックを抜け、ロールバックする。
    const saved = await tx.execute(
      'INSERT INTO orders (id, status) VALUES (?, ?)',
      [orderId, 'pending'],
    )
    if (!saved.success)
      throw new Error(saved.error.message, { cause: saved.error })

    // 在庫がある行だけを更新し、更新行がなければトランザクションを中止する。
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

トランザクションの戻り値の `success` を確認します。在庫を 1 にして作成すると、処理待ちの注文が 1 件できて、在庫が 0 になります。別の注文 ID でもう一度試すと失敗し、最初の注文だけが残ります。コールバックが失敗オブジェクトを通常の戻り値として返すと、`wrap` はコミットを試みます。決まった業務エラーをそのまま返す必要があればトランザクションを明示的に開始し、ロールバックの結果を確認します。[SQL パラメーターとトランザクション](../function/reldb.ja.md)

## 表示用データをキャッシュする

全利用者が見られる集計値をアプリで取得し、シリアライズ可能な `summary` として `cache.kv.set('orders:summary:day', summary, { ex: 60 })` で保存できます。利用者別やテナント別の集計ではキーにもその範囲を含めます。読取時は `success` を確かめ、成功時の `data === null` はキャッシュミスとして DB を読みます。`nx` 指定時の `data === false` は元の値が残ったことを表します。注文更新後は必要な整合性に合わせて集計を無効化します。[Cache の読取と条件付き書込](../function/cache.ja.md)

Cache 初期化後、テナント別集計を事前に保存できます。二つのリクエストが同時に書き込むと、保存された方だけが `success: true, data: true` を受け取ります。

```ts
import { cache } from '@h-ai/cache'

export function cacheDailySummary(
  tenantId: string,
  summary: { pending: number, shipped: number },
) {
  // 信頼できるセッションからテナント ID を取得する。例はそのテナント内の注文を集計する。
  const key = `orders:tenant:${tenantId}:daily-summary`
  // 60 秒キャッシュする。nx は期限切れや無効化まで既存の集計を保つ。
  return cache.kv.set(key, summary, { ex: 60, nx: true })
}
```

<a id="private-attachments"></a>

## 許可された利用者にだけリンクを発行する

添付にはアプリが生成したオブジェクトキーを付け、所属する注文を DB に記録します。例は非公開ストレージを設定したサーバーで使います。セッションから `userId` を取り、取得可能な領収書を探す `findAuthorizedKey` を実装します。Local ストレージではアプリの認可済みダウンロードルートからファイルを提供できます。[Storage の設定](../configuration/storage.ja.md)

```ts
import { core, HaiCommonError } from '@h-ai/core'
import { storage } from '@h-ai/storage'

export async function createReceiptLink(
  userId: string,
  orderId: string,
  findAuthorizedKey: (userId: string, orderId: string) => Promise<string | null>,
) {
  // 認証済みユーザーが読める注文の領収書を検索し、DB に保存されたキーを使う。
  const key = await findAuthorizedKey(userId, orderId)
  if (!key)
    return core.err(HaiCommonError.NOT_FOUND)

  // 署名できれば 5 分間有効な URL を返し、失敗結果は呼び出し側へ返す。
  return storage.presign.getUrl(key, { expiresIn: 300 })
}
```

領収書を取得できること、別アカウントにはリンクが発行されないこと、期限切れリンクが失敗することを確認します。有効期間中は受け取った人が使えるため、リンクをログに残さないでください。一括削除では各オブジェクトの結果を確認し、結果が不明なら実際の格納状況を確かめます。[署名付きダウンロードとオブジェクトごとの結果](../function/storage.ja.md)

## ローカルから共有サービスへ切り替える

開発機では SQLite、インメモリー Cache、ローカルファイルを使えます。複数ノードでは注文、セッション、添付に共有サービスを使い、別ノードから書込後の読取、セッション無効化、オブジェクトの認可を確認します。移行前にバックアップからの復元を確認し、イメージの切戻しとデータ復旧を別々に試します。領収書や対応ルールを検索対象にする場合は、Datapipe でテキストを整形、分割して出典を残し、[AI の検索](ai.ja.md#policy-retrieval)につなぎます。[データ設定](../configuration/data.ja.md) · [Datapipe のテキスト取込](../function/datapipe.ja.md#text-import-guide)
