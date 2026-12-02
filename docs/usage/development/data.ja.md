# データの読み書き、トランザクション、ファイル操作

[機能別ガイド](README.ja.md) · [データ設定（中国語）](../configuration/data.md)

注文レコードを例にします。正式なデータを RelDB、一時値や共有状態を Cache、添付を Storage に保存し、Datapipe でテキストを処理します。各モジュールの戻り値で、対象が存在しない場合と接続先の障害を区別します。

## ローカル開発を準備する

隔離した環境では SQLite、メモリキャッシュ、ローカルファイルを使用できます。複数の本番インスタンスで状態を共有する場合は、接続できる DB、Redis、共有オブジェクトストアを選びます。設定を読み込んで検証してから各モジュールを使います。 [RelDB の設定](../configuration/reldb.ja.md) · [Cache の設定](../configuration/cache.ja.md) · [Storage の設定](../configuration/storage.ja.md)

## 一方が失敗したら両方の書き込みを取り消す

たとえば注文作成と在庫の確保は同じトランザクションで実行します。トランザクションの終了操作は一度だけです。コミットまたはロールバックの開始後、新しい照会と繰り返しの終了操作は `TRANSACTION_FAILED` になります。最初に開始した操作の結果を待ってから失敗に対処します。

Node プロジェクトに RelDB を追加します。以下を `rollback.mts` として保存して `node rollback.mts` を実行します。最初の書き込みで注文を追加し、同じ主キーでもう一度追加します。二回目が失敗して例外を投げると、最初の書き込みも取り消されます。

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

  // order-1 を追加し、同じ主キーで制約エラーを発生させる。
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

  // トランザクションの外で照会する。ロールバック後は 0 行になる。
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

`Rows after rollback: 0` が表示されます。`reldb.tx.wrap()` のコールバックが正常終了するとコミットされます。失敗した `HaiResult` を普通に返した場合も同じです。元の業務エラーを返す場合は、明示的にトランザクションを開始し、`rollback()` または `commit()` の結果を確認します。 [RelDB のトランザクション](../function/reldb.ja.md#transactions)

## 共有バックエンドを検証する

PostgreSQL や MySQL では、隔離 DB、最小限の権限を持つアカウント、信頼できる証明書を使います。接続設定を注入し、検証、初期化、読み取り専用クエリの順に確認します。証明書拒否とタイムアウトを試し、接続プールの待ち時間と SQL の実行期限を別々に確認します。Schema の変更前にバックアップします。MySQL の DDL は暗黙コミットする場合があるため、再試行できる手順にします。 [DB 接続と TLS（中国語）](../configuration/data.md#数据库类型与地址)

Cache は期限切れ、条件付き書き込み、ロックの所有権を確認します。メモリの各データ型は同じキー空間を共有します。期限切れは存在しないキーとして扱い、データ型が異なる操作は失敗します。Redis Cluster の複数キー操作はハッシュスロットを合わせます。条件付き書き込みは戻り値の真偽を確認し、ロックの延長や解放には所有者を渡します。 [Cache API](../function/cache.ja.md)

非公開ファイルでは、サーバーでキーを認可してから短期 S3 URL を発行します。権限のないキーと期限切れ URL を試します。一括削除では項目ごとの結果を確認し、結果不明なら現時点のオブジェクトを照合します。ローカルファイルは `.hai-storage-meta/` と一緒にバックアップします。必要なメタデータを失ったファイルの読み出しは失敗します。 [Storage API](../function/storage.ja.md)

## テキストを整形して分割する

元資料とチャンクの順序を保存します。`abcdefghij` を文字単位で分けると、`maxSize: 4`、`overlap: 0` は `abcd`、`efgh`、`ij`、`overlap: 1` は `abcd`、`defg`、`ghij` になります。重複は前後の文脈を残す一方で、埋め込み処理と保存量が増えます。分割に失敗したら入力または設定を修正してから埋め込みを行います。 [Datapipe の例](../function/datapipe.ja.md#text-import-guide)
