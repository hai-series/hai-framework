# @h-ai/reldb API リファレンス

[简体中文](reldb.md) · [English](reldb.en.md) · [日本語](reldb.ja.md) · [README](../../../packages/reldb/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/reldb.ja.md) · [データ構造](../data/reldb.ja.md)

[注文テーブルを作成](#schema) · [ページ単位で取得](#sql) · [結果に応じて確定またはロールバック](#transactions)

クエリやトランザクションの失敗は現在の `traceId` を優先します。この値でマスク済みログとエラー応答を照合します。`requestId` は個別の HTTP 要求を識別します。

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js と `@h-ai/core` | データベース操作の実行、Core のログと結果型 | データベースアクセスは Node.js 上で動作します。Core は RelDB と同時にインストールされます | 設定を `reldb.init()` に渡し、成功を確認してからデータベースを利用するモジュールを起動します |
| SQLite と `better-sqlite3` | ローカルのデータベースファイルやインメモリーデータベースを開きます。ネイティブドライバーは RelDB と同時にインストールされます | `type: 'sqlite'` を選ぶとき | 利用する Node.js と OS でドライバーを読み込めることを確認します。ファイルを使用する場合は書き込み可能なパスを準備します |
| PostgreSQL と `pg` | PostgreSQL への接続。ドライバーは任意インストールの依存パッケージです | `type: 'postgresql'` を選ぶとき | 接続可能なデータベースと接続設定を準備します。インストール時に任意の依存パッケージを含め、初期化前に `pg` を使用できることを確認します |
| MySQL と `mysql2` | MySQL への接続。ドライバーは任意インストールの依存パッケージです | `type: 'mysql'` を選ぶとき | 接続可能なデータベースと接続設定を準備します。インストール時に任意の依存パッケージを含め、初期化前に `mysql2` を使用できることを確認します |

<a id="quick-start"></a>

## クイックスタート

### 利用例

Node プロジェクトに依存先をインストールし、コードを `reldb-demo.mts` に保存して `node reldb-demo.mts` を実行します。インメモリ SQLite のテーブルを作成し、行を追加して最初のページを取得します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/reldb
```

```ts
import process from 'node:process'
import { reldb } from '@h-ai/reldb'

// このプロセス用のインメモリ SQLite を開きます。成功後に SQL を実行します。
const initialized = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!initialized.success)
  throw new Error(initialized.error.message, { cause: initialized.error })

try {
  // テーブルを作成します。成功を確認してからデータを書き込みます。
  const table = await reldb.ddl.createTable('users', {
    id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
    name: { type: 'TEXT', notNull: true },
    email: { type: 'TEXT', unique: true },
  })
  if (!table.success)
    throw new Error(table.error.message, { cause: table.error })

  // 名前とメールアドレスを束縛します。成功時の changes は 1 です。
  const inserted = await reldb.sql.execute('INSERT INTO users (name, email) VALUES (?, ?)', ['Ada', 'ada@example.com'])
  if (!inserted.success)
    throw new Error(inserted.error.message, { cause: inserted.error })

  // ID 順で最初のページを取得します。成功時は Ada を含み、total は 1 です。
  const page = await reldb.sql.queryPage<{ id: number, name: string }>({
    sql: 'SELECT id, name FROM users ORDER BY id',
    pagination: { page: 1, pageSize: 20 },
  })
  if (!page.success)
    throw new Error(page.error.message, { cause: page.error })

  process.stdout.write(`${JSON.stringify({ total: page.data.total, items: page.data.items })}\n`)
}
finally {
  // データベース接続を閉じます。解放に失敗した場合は原因を保持します。
  const closed = await reldb.close()
  if (!closed.success)
    throw new Error(closed.error.message, { cause: closed.error })
}
```

出力は `{"total":1,"items":[{"id":1,"name":"Ada"}]}` です。切断後にインメモリデータベースは解放されます。型付きリポジトリーは[業務テーブルの CRUD](#repositories)を参照してください。

<a id="機能"></a>

<a id="api-reference"></a>

## API リファレンス

各節では個別のインターフェースを列挙し、その後に作業の流れを説明します。入力欄は呼び出し例、出力欄は成功時のデータです。`HaiResult` は `success` を確認してから `data` を読みます。

モジュールの import は入門例と同じです。SQL と構造の操作は初期化成功後、終了前に実行します。ページングと識別子のツールは単独で利用できます。各呼び出しで HaiResult.success を確認し、失敗時は元の結果を返し、成功時だけ data を読みます。関数宣言のない例はアプリの非同期業務関数内の断片です。独立したテストデータと明示した後片付けを使います。

<a id="connection"></a>

### 接続・構造準備・終了：`reldb`

SQLite、PostgreSQL、MySQL のいずれかに接続した後、`prepareSchema` でモジュールのテーブル、インデックス、初期データを準備できます。PostgreSQL では複数のインスタンスで準備キーを共有できます。接続を閉じる前に、保持しているトランザクションを終了します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.init(config)` | データベース接続を作成して検証 | 必須の `config: ReldbConfigInput`。[バックエンド設定](../configuration/reldb.ja.md)を参照。 | `Promise<HaiResult<void>>` | `await reldb.init({ type: 'sqlite', database: ':memory:' })` |
| `reldb.close()` | 実行中のトランザクションを終了して接続を解放 | なし | `Promise<HaiResult<void>>` | `await reldb.close()` |
| `reldb.prepareSchema(key, prepare)` | スキーマを準備。PostgreSQL ではキーに対応するトランザクションロックも取得 | 必須の `key: string` と非同期の `prepare`。全インスタンスで同じ固定のモジュールキーを使い、コールバックに `{ ddl, sql }` を渡す | `Promise<HaiResult<T>>`。成功時はコールバックの結果、未接続時は `NOT_INITIALIZED` | `await reldb.prepareSchema('docs:demo:schema', ({ ddl }) => ddl.createTable('demo_prepared', { id: { type: 'TEXT', primaryKey: true, notNull: true } }))` |

#### 利用例：接続と終了

既存の接続がある場合、新しい設定がスキーマ検証または共有データベースの要件を満たさなければ、`init()` は設定エラーを返し、既存の接続は使用できます。設定が検証に通ると接続を置き換えます。新しい接続に失敗した場合は初期化をやり直します。

<a id="prepare-schema"></a>

#### 利用例：モジュールのテーブルを準備して読み取りを確認する

このメソッドは SQLite、PostgreSQL、MySQL で利用できます。PostgreSQL は 1 つの接続でキーに対応するトランザクションロックを保持します。同じデータベースで同じキーを使った呼び出しは順にコールバックを実行し、失敗時はロールバックします。モデル呼び出しなどの外部操作はトランザクション終了後に実行します。SQLite と MySQL は通常の `ddl` と `sql` を渡し、コミットは各バックエンドの規則に従います。この 2 つのバックエンドでは `key` による調整は行われません。

アプリの起動時に次のコードを実行します。[選択したデータベース](../configuration/reldb.ja.md)に接続し、`demo_prepared` が存在しないテスト用データベースを使用します。各インスタンスの固定キーは `docs:demo:schema` です。コールバックでは受け取った `ddl` と `sql` でテーブルを操作し、準備が成功してからサービスを開始します。

```ts
// 固定キーを使って準備します。成功時はコールバックで読み取った ID の一覧を返します。
const prepared = await reldb.prepareSchema('docs:demo:schema', async ({ ddl, sql }) => {
  // 例のテーブルを用意します。成功時に業務データはなく、失敗時は作成のエラーを返します。
  const table = await ddl.createTable('demo_prepared', {
    id: { type: 'TEXT', primaryKey: true, notNull: true },
  }, true)
  if (!table.success)
    return table

  // 受け取った sql で読み取ります。新しい表では [] が返り、読み取り失敗時は準備を終了します。
  return sql.query<{ id: string }>('SELECT id FROM demo_prepared ORDER BY id')
})
if (!prepared.success)
  return prepared
prepared.data // []

// テスト用データベースから例の表を削除します。成功時に業務データはありません。
const removed = await reldb.ddl.dropTable('demo_prepared', true)
if (!removed.success)
  return removed
```

テーブルの作成後に読み取りが失敗すると、PostgreSQL は作成をロールバックします。SQLite と MySQL ではテーブルが既にコミットされている場合があるため、失敗結果を確認して各バックエンドの規則に従って処理します。

#### 利用例：接続終了時の結果を確認する

```ts
const closed = await reldb.close()
if (!closed.success) {
  const retried = await reldb.close()
  if (!retried.success)
    throw new Error(retried.error.message)
}
```

<a id="schema"></a>

### テーブルの作成と変更：`reldb.ddl`

信頼するテーブル名・列名・定義を使い、既存データを失う変更は実行前に確認します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.ddl.createTable(tableName, columns, ifNotExists?)` | テーブルを作成 | `tableName: string` 信頼できるテーブル名。`columns: ReldbTableDef` 列名から列定義へのオブジェクト。`ifNotExists?: boolean` 既定 true。既存テーブルをスキップ。[列とインデックスの定義](#reldb-ddl-fields)を参照 | `void` | `await reldb.ddl.createTable('orders', { id: { type: 'TEXT', primaryKey: true } })` |
| `reldb.ddl.dropTable(tableName, ifExists?)` | テーブルとデータを削除 | `tableName: string` 信頼できるテーブル名。`ifExists?: boolean` 既定 true。対象がなければ処理を省略 | `void` | `await reldb.ddl.dropTable('orders_archive', true)` |
| `reldb.ddl.addColumn(tableName, columnName, columnDef)` | 列を追加 | `tableName: string` 信頼できるテーブル名。`columnName: string` 信頼できる列名。`columnDef: ReldbColumnDef` 追加する列の定義。[列とインデックスの定義](#reldb-ddl-fields)を参照 | `void` | `await reldb.ddl.addColumn('orders', 'note', { type: 'TEXT' })` |
| `reldb.ddl.dropColumn(tableName, columnName)` | 列を削除 | `tableName: string` 信頼できるテーブル名。`columnName: string` 信頼できる列名 | `void` | `await reldb.ddl.dropColumn('orders', 'note')` |
| `reldb.ddl.renameTable(oldName, newName)` | テーブルを改名 | `oldName: string, newName: string` 信頼できる変更前と変更後のテーブル名 | `void` | `await reldb.ddl.renameTable('orders_draft', 'orders')` |
| `reldb.ddl.createIndex(tableName, indexName, indexDef)` | インデックスを作成 | `tableName: string` 信頼できるテーブル名。`indexName: string` 信頼できるインデックス名。`indexDef: ReldbIndexDef` 対象列とオプション。[列とインデックスの定義](#reldb-ddl-fields)を参照 | `void` | `await reldb.ddl.createIndex('orders', 'orders_status', { columns: ['status'] })` |
| `reldb.ddl.dropIndex(indexName, ifExists?)` | インデックスを削除 | `indexName: string` 信頼できるインデックス名。`ifExists?: boolean` 既定 true。対象がなければ処理を省略 | `void` | `await reldb.ddl.dropIndex('orders_status', true)` |
| `reldb.ddl.raw(sql)` | 信頼済み DDL を実行 | `sql: string` 信頼できるコードの構造定義 SQL | `void` | `await reldb.ddl.raw('CREATE TABLE IF NOT EXISTS app_marker (id VARCHAR(255) PRIMARY KEY)')` |
| `reldb.schemaColumns(table, sql?)` | テーブル構造を取得 | `table: string` 信頼できるテーブル名。`sql?: DmlOperations` 任意の既存 SQL 操作。既定は現在の接続 | `string[]` | `await reldb.schemaColumns('orders')` |

MySQL では同じテーブルにインデックスを再作成するとき、列の順序と一意性が一致すれば成功します。同名で異なる定義は `DDL_FAILED` を返します。

MySQL の `addColumn()` は、列と `references` で指定した外部キー制約を 1 回のスキーマ変更で追加します。複数のテーブルに同名のインデックスがある場合、`dropIndex()` は `DDL_FAILED` を返して既存のインデックスを保持します。`ifExists: true` は対象が存在しない場合だけ処理を省略します。移行で特定のテーブルから削除する場合は、信頼済み SQL にテーブル名を明記します。

新しい SQLite テキスト主キーは `notNull: true` を明示することで空値を拒否します。既存のテーブルは[スキーマとレコードを点検](../data/reldb.ja.md#schema-migration-checks)します。PostgreSQL の `prepareSchema()` は、同名の部分インデックスが既にあれば定義を照合します。不一致や照合不能の場合は失敗し、変更は呼び出し側が移行として実行します。部分インデックスを繰り返し準備する場合は、一時テーブルを作成できる権限が必要です。

<a id="reldb-ddl-fields"></a>

**列とインデックスの定義**

| フィールド | 型 | 必須と既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `ReldbColumnDef.type` | `ColumnType` | 必須 | 指定可能な値は `TEXT`, `LONGTEXT`, `INTEGER`, `BIGINT`, `REAL`, `BLOB`, `BOOLEAN`, `TIMESTAMP`, `JSON` です。 |
| `ReldbColumnDef.primaryKey / autoIncrement` | `boolean` | `false` | 主キーと自動採番を指定。自動採番は主キーだけに適用。 |
| `ReldbColumnDef.notNull / unique` | `boolean` | `false` | NULL と重複をそれぞれ制限。 |
| `ReldbColumnDef.defaultValue` | `string \| number \| boolean \| null` | 任意 | 挿入時に列を省略した場合のデータベース既定値。 |
| `ReldbColumnDef.references` | `{ table, column, onDelete?, onUpdate? }` | 任意 | 外部キーを指定する場合は参照先テーブル名と列名が必須。削除・更新の動作は CASCADE、SET NULL、RESTRICT、NO ACTION から選べます。 |
| `ReldbIndexDef.columns` | `string[]` | 必須 | インデックス列名の順序付き一覧。 |
| `ReldbIndexDef.unique` | `boolean` | `false` | インデックスキーの組み合わせの重複を禁止。 |
| `ReldbIndexDef.where` | `string` | 任意 | 対応するバックエンドで部分インデックスの対象を絞る信頼できる静的 SQL 条件。 |

短いキーには `TEXT` を使用します。MySQL では `VARCHAR(255)` です。本文、プロンプト、シリアライズした文字列には `LONGTEXT` を使います。SQLite と PostgreSQL では `TEXT`、MySQL では `LONGTEXT` になります。索引を付けるキーは本文と分けてください。ミリ秒は `BIGINT` で保存します。取得値は数値、数字の文字列、bigint のいずれかなので、変換後に `Number.isSafeInteger` で確認します。

例えば `{ id: { type: "TEXT", primaryKey: true }, paid: { type: "BOOLEAN", defaultValue: false } }` は文字列の主キーと支払いフラグを定義し、挿入で `paid` を省略すると `false` が入ります。

#### 利用例：テーブルの作成と変更

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// テキスト ID を主キーとする注文表を作ります。成功時の data はなく、失敗時は元の結果を返します。
const createTableResult = await reldb.ddl.createTable('demo_orders', { id: { type: 'TEXT', primaryKey: true } })
if (!createTableResult.success)
  return createTableResult
// demo_orders に NULL 可の TEXT 列 note を追加します。失敗時は元の結果を返します。
const addColumnResult = await reldb.ddl.addColumn('demo_orders', 'note', { type: 'TEXT' })
if (!addColumnResult.success)
  return addColumnResult
// 変更後の表の列名は ['id', 'note'] です。失敗時は元の結果を返します。
const schemaColumnsResult = await reldb.schemaColumns('demo_orders')
if (!schemaColumnsResult.success)
  return schemaColumnsResult
schemaColumnsResult.data // ['id', 'note']
// demo_orders.note に指定名の索引を作ります。失敗時は元の結果を返します。
const createIndexResult = await reldb.ddl.createIndex('demo_orders', 'demo_orders_note', { columns: ['note'] })
if (!createIndexResult.success)
  return createIndexResult
// 作成した索引を名前で削除します。true は存在しなくても許容し、失敗時は元の結果を返します。
const dropIndexResult = await reldb.ddl.dropIndex('demo_orders_note', true)
if (!dropIndexResult.success)
  return dropIndexResult
// demo_orders から note 列とその値を削除します。失敗時は元の結果を返します。
const dropColumnResult = await reldb.ddl.dropColumn('demo_orders', 'note')
if (!dropColumnResult.success)
  return dropColumnResult
// 表を demo_orders_old に改名します。失敗時は元の結果を返します。
const renameTableResult = await reldb.ddl.renameTable('demo_orders', 'demo_orders_old')
if (!renameTableResult.success)
  return renameTableResult
// 改名した表を削除します。true は表がなくても許容し、失敗時は元の結果を返します。
const dropTableResult = await reldb.ddl.dropTable('demo_orders_old', true)
if (!dropTableResult.success)
  return dropTableResult
// 固定 DDL でマーカー表を作ります。成功時の data はなく、失敗時は元の結果を返します。
const rawResult = await reldb.ddl.raw('CREATE TABLE IF NOT EXISTS demo_marker (id VARCHAR(255) PRIMARY KEY)')
if (!rawResult.success)
  return rawResult
// All successful DDL calls have no business data.
```

新しい demo_ テーブルと索引を使います。schemaColumns は実際の列名です。raw は信頼する SQL だけに使い、DDL のトランザクション対応は DB ごとに確認します。

<a id="sql"></a>

### パラメーター付き SQL とページング：`reldb.sql`・`reldb.pagination`

変動する値はパラメーターで渡し、行データと更新結果を区別します。ページングは安定した順序にします。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.sql.query(sql, params?)` | パラメーター付きで複数行を取得 | `sql: string` 信頼できる SQL。実行時の値にはプレースホルダーを使用。`params?: unknown[]` プレースホルダー順に値を束縛。省略時は束縛なし | `T[]` | `await reldb.sql.query('SELECT id FROM orders WHERE status = ?', ['pending'])` |
| `reldb.sql.get(sql, params?)` | パラメーター付きで1行を取得 | `sql: string` 信頼できる SQL。実行時の値にはプレースホルダーを使用。`params?: unknown[]` プレースホルダー順に値を束縛。省略時は束縛なし | `T \| null` | `await reldb.sql.get('SELECT id FROM orders WHERE id = ?', ['o1'])` |
| `reldb.sql.execute(sql, params?)` | パラメーター付きで書き込み | `sql: string` 信頼できる SQL。実行時の値にはプレースホルダーを使用。`params?: unknown[]` プレースホルダー順に値を束縛。省略時は束縛なし | `ExecuteResult` | `await reldb.sql.execute('UPDATE orders SET status = ? WHERE id = ?', ['paid', 'o1'])` |
| `reldb.sql.batch(statements)` | SQL を一括実行 | `statements` 順に実行する SQL 項目。各項目に sql と任意の params | `void` | `await reldb.sql.batch([{ sql: 'DELETE FROM orders WHERE id = ?', params: ['o1'] }])` |
| `reldb.sql.queryPage(options)` | ページと総数を取得 | 必須の `options: PaginationQueryOptions`。[照会フィールド](#reldb-sql-page-options)を参照。 | `PaginatedResult<T>` | `await reldb.sql.queryPage({ sql: 'SELECT id FROM orders ORDER BY id', pagination: { page: 1, pageSize: 20 } })` |
| `reldb.pagination.normalize(options?, overrides?)` | クエリ前にページ指定を SQL の `LIMIT` と `OFFSET` に変換 | 任意の `options: PaginationOptionsInput` と `overrides: PaginationOverrides`。[ページ指定](#reldb-sql-page-options)を参照。 | `NormalizedPagination` | `reldb.pagination.normalize({ page: 1, pageSize: 20 })` |
| `reldb.pagination.build(items, total, pagination)` | 取得済みの行と総件数からレスポンスを組み立てる | `items: T[], total: number, pagination: PaginationOptions` 現在ページの行、全一致件数、ページ番号とページサイズ | `PaginatedResult<T>` | `reldb.pagination.build([], 0, { page: 1, pageSize: 20 })` |

ページ番号と件数は切り捨て後に正の安全な整数である必要があります。無効な値には既定値を使い、件数には上限を適用します。オフセットが安全な範囲を超えた場合は有効な既定ページ、または先頭ページを使います。

<a id="reldb-sql-page-options"></a>

**SQL ページ照会と既定値**

| フィールド | 型 | 必須と既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `PaginationQueryOptions.sql` | `string` | 必須 | LIMIT/OFFSET を除いた信頼できる SELECT。安定したページングには一意列を含む ORDER BY を使用。 |
| `PaginationQueryOptions.params` | `unknown[]` | `[]` | クエリ値をプレースホルダーの順に束縛。 |
| `PaginationQueryOptions.pagination` | `PaginationOptionsInput` | 任意 | 既定値を使う場合は省略。page と pageSize を含み、normalize にも指定できます。 |
| `pagination.page / pageSize` | `number` | 既定 1 ページ目、各 20 件 | 有効な指定値は切り捨て。省略または 1 未満なら対応する既定値。 |
| `PaginationQueryOptions.overrides` | `PaginationOverrides` | 任意 | 既定のページ、ページサイズ、上限を上書き。normalize の 2 番目の引数としても指定可能。 |
| `overrides.defaultPage / defaultPageSize` | `number` | 既定 1 と 20 | 対応する値が省略または 1 未満の場合に使用。正整数を使い、既定件数を上限以内にします。 |
| `overrides.maxPageSize` | `number` | `200` | 呼び出し側が明示したページサイズの上限。 |

`params` はプレースホルダーの順に値を束縛します。束縛する値がなければ省略できます。`page` は 1 始まり、`pageSize` はページごとの件数です。省略または 1 未満の値は `defaultPage` または `defaultPageSize` に戻り、有効な値は小数部分を切り捨てます。明示した `pageSize` は `maxPageSize` 以下に収まります。`overrides` はアプリで正の整数を指定し、既定の件数を上限以内に設定してください。

#### 利用例：パラメーター付き SQL とページング

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// テキスト主キーで照会用の表を作ります。失敗時は元の結果を返します。
const createTableResult = await reldb.ddl.createTable('demo_sql', { id: { type: 'TEXT', primaryKey: true } })
if (!createTableResult.success)
  return createTableResult
// 挿入のプレースホルダーに o1 を束縛します。結果は影響行数を含み、失敗時は元の結果を返します。
const insertedResult = await reldb.sql.execute('INSERT INTO demo_sql (id) VALUES (?)', ['o1'])
if (!insertedResult.success)
  return insertedResult
const inserted = insertedResult.data // affected-row result
// 挿入した ID を取得します。結果は [{ id: 'o1' }]、失敗時は元の結果を返します。
const queryResult = await reldb.sql.query('SELECT id FROM demo_sql ORDER BY id')
if (!queryResult.success)
  return queryResult
queryResult.data // [{ id: 'o1' }]
// o1 を束縛して最初の行 { id: 'o1' } を取得します。失敗時は元の結果を返します。
const getResult2 = await reldb.sql.get('SELECT id FROM demo_sql WHERE id = ?', ['o1'])
if (!getResult2.success)
  return getResult2
getResult2.data // { id: 'o1' }
// 固定 SQL とページ設定を渡し、o1 のページと総数 1 を取得します。失敗時は元の結果を返します。
const pageResult = await reldb.sql.queryPage({
  sql: 'SELECT id FROM demo_sql ORDER BY id',
  pagination: { page: 1, pageSize: 20 },
})
if (!pageResult.success)
  return pageResult
const page = pageResult.data
// page.items: [{ id: 'o1' }], total: 1
// バッチで o1 を削除します。成功時は行を削除して data はなく、失敗時は元の結果を返します。
const batchResult = await reldb.sql.batch([{ sql: 'DELETE FROM demo_sql WHERE id = ?', params: ['o1'] }])
if (!batchResult.success)
  return batchResult
// 成功時の業務データはありません。
// 削除後に o1 を検索すると null を返します。照会失敗時は元の結果を返します。
const getResult = await reldb.sql.get('SELECT id FROM demo_sql WHERE id = ?', ['o1'])
if (!getResult.success)
  return getResult
getResult.data // null
```

o1 はバインド値です。get の null は正常な該当なし、query は配列、batch は業務データなしです。識別子を値パラメーターにしません。

<a id="pagination-utils"></a>

#### 利用例：注文の総件数と現在のページを別々に取得する

支払い済み注文の一覧には、注文ごとの明細件数を表示します。ページの行を取得するときは明細を結合して集計し、**総件数には支払い済みの注文だけを数えます。** アプリケーションでこの 2 つの SQL を用意する場合は、`normalize()` で取得範囲を求め、クエリの結果を `build()` でレスポンスにまとめます。1 つの SELECT を総件数の計算とページの取得に使える場合は `reldb.sql.queryPage()`、CRUD リポジトリで取得する場合は `repository.findPage()` を使えます。どちらもページ情報をまとめた結果を返します。

一覧は注文 ID 順に表示します。テスト用データベースでは、支払い済み注文は `o1` から `o5` までの 5 件です。`o3` には明細が 2 件あり、`o4` にはありません。画面は 1 ページ 2 件で 2 ページ目を要求します。`orders` は主キー `id` と `status` を、`order_items` は主キー `id` と注文を参照する `order_id` を持ちます。サンプルを実行する前に[データベースを初期化](../configuration/reldb.ja.md)します。

```ts
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'

async function listPaidOrders(page: number, pageSize: number) {
  // 画面の指定から SQL の取得範囲を求めます。1 ページ 2 件の 2 ページ目では offset も limit も 2 です。
  const pagination = reldb.pagination.normalize({ page, pageSize })
  const status = 'paid'

  // 条件に合う注文を数えます。この例では 5 件で、失敗した場合はその結果を返します。
  const count = await reldb.sql.get<{ total: number | string }>(
    'SELECT COUNT(*) AS total FROM orders WHERE status = ?',
    [status],
  )
  if (!count.success)
    return count

  // 注文ごとの明細件数を集計し、取得範囲をバインドします。明細のない注文も一覧に含めます。
  const rows = await reldb.sql.query<{ id: string, item_count: number | string }>(`
    SELECT o.id, COUNT(i.id) AS item_count
    FROM orders AS o
    LEFT JOIN order_items AS i ON i.order_id = o.id
    WHERE o.status = ?
    GROUP BY o.id
    ORDER BY o.id
    LIMIT ? OFFSET ?
  `, [status, pagination.limit, pagination.offset])
  if (!rows.success)
    return rows

  // 取得済みの行、該当する総件数、実際のページ情報をレスポンスにまとめます。
  const items = rows.data.map(row => ({ id: row.id, itemCount: Number(row.item_count) }))
  return core.ok(reldb.pagination.build(items, Number(count.data?.total ?? 0), pagination))
}

const result = await listPaidOrders(2, 2)
if (!result.success)
  throw new Error(result.error.message, { cause: result.error })

result.data // { items: [{ id: 'o3', itemCount: 2 }, { id: 'o4', itemCount: 0 }], total: 5, page: 2, pageSize: 2 }
```

このデータではどのページも `total` は 5 なので、画面は全 3 ページと表示できます。最後のページを超えた場合、`items` は空の配列になり、`total` には件数クエリの結果が入ります。

<a id="sql-identifiers"></a>

### SQL 識別子の検証と引用

アクセスを許可したテーブル名と列名から識別子を選んで形式を検証します。アクセス権とバックエンド側の長さ制限はアプリが確認します。業務上の値は SQL のパラメーターとして渡します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.validateIdentifier(name)` | SQL 識別子を 1 つ検証 | `name: string`。先頭は ASCII 英字またはアンダースコア、以降は ASCII 英数字またはアンダースコア。最大 128 文字 | `HaiResult<string>`。成功時は元の文字列、失敗時は `CONFIG_ERROR` | `reldb.validateIdentifier('order_total')` |
| `reldb.validateIdentifiers(names)` | 複数の SQL 識別子を順に検証 | `names: string[]`。同じ規則を各名前に適用 | `HaiResult<void>`。すべて成功時に data はなく、失敗時は最初のエラー | `reldb.validateIdentifiers(['order_id', 'order_total'])` |
| `reldb.quoteIdentifier(name)` | 検証済みの識別子を二重引用符で囲む | `name: string`。PostgreSQL、SQLite など二重引用符で識別子を囲める方言で利用 | `string`。内部の二重引用符は 2 個にする | `reldb.quoteIdentifier('order_total')` |
| `reldb.escapeSqlString(value)` | SQL リテラルの単一引用符を 2 個にする | `value: string`。信頼できる DDL 内の文字列リテラルを対象にする | `string`。単一引用符のみを処理し、外側の引用符は呼び出し元が付ける | `reldb.escapeSqlString("O'Reilly")` |

#### 利用例：注文レポートの列名を確認する

注文レポートは注文金額でのソートと注文番号の参照に対応します。用意済みのフィールドから `order_total` と `order_id` を選びます。初期化前でもツールを利用できます。

```ts
import { reldb } from '@h-ai/reldb'

// 定義済みのソート列を検証します。成功時の data は order_total です。
const column = reldb.validateIdentifier('order_total')
if (!column.success)
  throw new Error(column.error.message, { cause: column.error })

// 定義済みの 2 列は形式を満たしています。成功時に業務データはありません。
const columns = reldb.validateIdentifiers(['order_id', 'order_total'])
if (!columns.success)
  throw new Error(columns.error.message, { cause: columns.error })

// このレポートが使う PostgreSQL または SQLite の規則で引用します。
const quoted = reldb.quoteIdentifier(column.data) // '"order_total"'

// ピリオドは識別子の規則に合いません。失敗結果の error.code は hai:reldb:013 です。
const invalid = reldb.validateIdentifier('orders.total')
if (!invalid.success)
  invalid.error.code // 'hai:reldb:013'

// 信頼できる DDL リテラルの単一引用符を 2 個にします。外側の引用符は付きません。
const escaped = reldb.escapeSqlString("O'Reilly") // "O''Reilly"
```

<a id="transactions"></a>

### まとめて確定・取消する：`reldb.tx`

複数の読み書きを一貫させるため同じトランザクションに入れます。手動開始では必ず確定・取消します。

MySQL と PostgreSQL ではトランザクション制御に失敗して状態が不明になった接続を破棄します。コミット結果が不明な場合は再試行前に業務データを確認してください。書き込みの自動再実行はありません。両データベースの `reldb.sql.batch` または PostgreSQL の `prepareSchema` で処理とロールバックの両方が失敗すると、`error` に元のエラーを残し、`error.ext.cleanupError` にロールバックの失敗を記録します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.tx.begin()` | 手動トランザクションを開始 | なし | `DmlWithTxOperations` | `await reldb.tx.begin()` |
| `reldb.tx.wrap(fn)` | コールバックを自動コミット・ロールバック | `fn: TxWrapCallback<T>` トランザクションを受け取る非同期コールバック。正常終了でコミット、例外でロールバック | `T` | `await reldb.tx.wrap(async tx => { const found = await tx.get('SELECT 1 AS value'); if (!found.success) throw new Error(found.error.message); return found.data })` |
| `reldb.tx.wrapResult(fn)` | 業務処理の結果に応じてトランザクションを終了 | `Promise<HaiResult<T>>` を返すコールバック | 成功時はコミット。業務処理が失敗した場合は、ロールバックの成功後に元のエラーを返す | `await reldb.tx.wrapResult(tx => tx.execute('UPDATE users SET name = ? WHERE id = ?', ['Alice', 'u1']))` |

`commit()` または `rollback()` の開始後、トランザクションは新しい操作や重複した終了要求を直ちに拒否し、`TRANSACTION_FAILED` を返します。トランザクションハンドルが受け付けた SQL 操作の完了後に、データベースに終了コマンドを送ります。受け付け済みの `tx.batch()` は、呼び出し側がまだ待機していなくても、同じトランザクション内で成功または失敗を返します。各操作と終了処理の結果を確認します。

SQLite の sync と worker はどちらも、一意制約に違反すると `DUPLICATE_ENTRY` を返します。

SQLite の通常のグローバル SQL と DDL は、呼び出し順に接続を最大 30 秒待ちます。`wrap()` や `wrapResult()` のコールバックからグローバル操作を呼び出すと直ちに失敗します。トランザクション内ではコールバックの引数 `tx`、または `begin()` で受け取ったハンドルを使います。SQLite のコミットに失敗した場合はロールバックを試みます。ロールバックにも失敗するとその接続の利用を停止するため、`close()` の後で `init()` を呼び出します。PostgreSQL は中止済みのトランザクションへの `COMMIT` をロールバックとして処理することがあります。この場合は `TRANSACTION_FAILED` が返ります。

#### 利用例：まとめて確定・取消する

自動トランザクションの境界です。各操作の HaiResult を確認し、業務上の失敗では例外を発生させてコミットを防ぎます。

![tx.wrap：コミットとロールバックの条件](../images/function-reldb-transaction.ja.svg)

通常の戻り値は、未確認の失敗 HaiResult も含めてコミットへ進みます。例外でロールバックし、その終了処理の失敗も扱います。外部の送信・支払・ファイル操作は SQL の巻き戻しでは取り消せません。

以下では wrap の戻り値・例外時取消・begin 後の commit/rollback・一括処理を示します。失敗した HaiResult を正常な戻り値として確定しないでください。

#### 利用例：ロールバックして業務エラーを返す

初期化済みのデータベースで、`users` テーブルに `u1` があるとします。開始・コミット・ロールバックに失敗した場合や、コールバックが例外を投げた場合はトランザクションエラーを返します。

```ts
// 既知のユーザー ID の名前を更新します。成功時の data.changes は更新した行数です。
// SQL が失敗を返した場合は、そのエラーを返し、コールバック内の書き込みをすべて取り消します。
const changed = await reldb.tx.wrapResult(tx =>
  tx.execute('UPDATE users SET name = ? WHERE id = ?', ['Alice', 'u1']))
if (!changed.success) throw new Error(changed.error.message)
```

#### 利用例：複数の書き込みをまとめて確定する

```ts
const result = await reldb.tx.wrap(async (tx) => {
  for (const name of ['Alice', 'Bob']) {
    const inserted = await tx.execute('INSERT INTO users (name) VALUES (?)', [name])
    if (!inserted.success)
      throw new Error(inserted.error.message, { cause: inserted.error })
  }
  return 'ok'
})
```

#### 利用例：業務エラーを維持して明示的に確定する

```ts
const txResult = await reldb.tx.begin()
if (!txResult.success)
  return txResult
const tx = txResult.data
try {
  for (const name of ['Alice', 'Bob']) {
    const inserted = await tx.execute('INSERT INTO users (name) VALUES (?)', [name])
    if (!inserted.success) {
      const rolledBack = await tx.rollback()
      return rolledBack.success ? inserted : rolledBack
    }
  }
  return await tx.commit()
}
catch (error) {
  const rolledBack = await tx.rollback()
  if (!rolledBack.success)
    return rolledBack
  throw error
}
```

#### 利用例：試した書き込みを取り消す

```ts
const txResult = await reldb.tx.begin()
if (!txResult.success)
  throw new Error(txResult.error.message, { cause: txResult.error })
const tx = txResult.data
const inserted = await tx.execute('INSERT INTO users (name) VALUES (?)', ['Alice'])
const rolledBack = await tx.rollback()
if (!inserted.success && !rolledBack.success)
  throw new AggregateError([inserted.error, rolledBack.error], rolledBack.error.message)
if (!inserted.success)
  throw new Error(inserted.error.message, { cause: inserted.error })
if (!rolledBack.success)
  throw new Error(rolledBack.error.message, { cause: rolledBack.error })
```

#### 利用例：同じトランザクション内で一括保存とページ検索を行う

```ts
await reldb.tx.wrap(async (tx) => {
  const inserted = await tx.batch([
    {
      sql: 'INSERT INTO users (name) VALUES (?)',
      params: ['Alice']
    },
    {
      sql: 'INSERT INTO users (name) VALUES (?)',
      params: ['Bob']
    },
  ])
  if (!inserted.success)
    throw new Error(inserted.error.message, { cause: inserted.error })

  const page = await tx.queryPage<{ id: number, name: string }>({
    sql: 'SELECT id, name FROM users ORDER BY id',
    pagination: { page: 1, pageSize: 10 },
  })
  if (!page.success)
    throw new Error(page.error.message, { cause: page.error })
  return page.data
})
```

#### 利用例：リポジトリをトランザクションに結び付ける

```ts
const userCrud = reldb.crud.table<{ id: number, name: string, email: string }>({
  table: 'users', idColumn: 'id', dbType: 'sqlite',
  select: ['id', 'name', 'email'], createColumns: ['name', 'email'], updateColumns: ['name', 'email'],
})
await reldb.tx.wrap(async (tx) => {
  const created = await userCrud.create({ name: 'Alice', email: 'alice@example.com' }, tx)
  if (!created.success)
    throw new Error(created.error.message, { cause: created.error })
  if (created.data.lastInsertRowid === undefined)
    throw new Error('Insert did not return an ID')
  const updated = await userCrud.updateById(created.data.lastInsertRowid, { name: 'Alice Smith' }, tx)
  if (!updated.success)
    throw new Error(updated.error.message, { cause: updated.error })
  const user = await userCrud.findById(created.data.lastInsertRowid, tx)
  if (!user.success)
    throw new Error(user.error.message, { cause: user.error })
  return user.data
})
```

<a id="repositories"></a>

### レコード単位の操作：`reldb.crud`

テーブルとアプリの項目をリポジトリで対応付け、作成・検索・更新・削除します。必要ならトランザクションに結び付けます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.crud.table(config)` | テーブルの CRUD 操作を作成 | テーブルと業務レコードのマッピングを示す `config: CrudConfig<TItem>` が必須。[設定項目](#reldb-crud-config)を参照。 | `ReldbCrudRepository<TItem>` | `reldb.crud.table('orders')` |
| `repository.create(data, tx?)` | レコードを追加 | `data: Record<string, unknown>` DB 列名をキーにした業務データ。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<ExecuteResult>>` | `await repository.create({ id: 'r1', name: 'Ada' })` |
| `repository.createMany(items, tx?)` | 複数レコードを追加 | `items: Array<Record<string, unknown>>` 各項目は 1 レコードの列名と値。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<void>>` | `await repository.createMany([{ id: 'r2', name: 'Lin' }])` |
| `repository.createOrUpdate(data, tx?)` | 設定したキーで追加・更新 | `data: Record<string, unknown>` DB 列名をキーにした業務データ。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<ExecuteResult>>` | `await repository.createOrUpdate({ id: 'r1', name: 'Ada v2' })` |
| `repository.findById(id, tx?)` | 不存在なら null | `id` 作成した列の型に合う主キー値。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<TItem \| null>>` | `await repository.findById('r1')` |
| `repository.getById(id, tx?)` | 不存在なら失敗 | `id` 作成した列の型に合う主キー値。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<TItem>>` | `await repository.getById('r1')` |
| `repository.findAll(options?, tx?)` | 条件検索 | `options` に任意の `where`、`params`、`orderBy`、`limit`、`offset`。既存トランザクションを使うには `tx` を指定 | `Promise<HaiResult<TItem[]>>` | `await repository.findAll({ orderBy: 'id ASC' })` |
| `repository.findPage(options, tx?)` | ページ検索 | `options` オブジェクトは必須で、各項目は任意。`where`、`params`、`orderBy` は `findAll` と同じ。`pagination` と `overrides` は [SQL のページ指定](#sql) と同じ。`tx` は任意 | `Promise<HaiResult<PaginatedResult<TItem>>>` | `await repository.findPage({ pagination: { page: 1, pageSize: 10 } })` |
| `repository.updateById(id, data, tx?)` | ID で更新 | `id` 作成した列の型に合う主キー値。`data: Record<string, unknown>` DB 列名をキーにした業務データ。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<ExecuteResult>>` | `await repository.updateById('r1', { name: 'Ada v3' })` |
| `repository.deleteById(id, tx?)` | ID で削除 | `id` 作成した列の型に合う主キー値。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<ExecuteResult>>` | `await repository.deleteById('r2')` |
| `repository.count(options?, tx?)` | 件数を取得 | `options` に任意の `where` と `params`。条件を省略すると全件を集計。`tx` は任意 | `Promise<HaiResult<number>>` | `await repository.count()` |
| `repository.exists(options?, tx?)` | 条件に一致するか確認 | `options` に任意の `where` と `params`。条件を省略するとテーブルに行があるか確認。`tx` は任意 | `Promise<HaiResult<boolean>>` | `await repository.exists({ where: 'name = ?', params: ['Lin'] })` |
| `repository.existsById(id, tx?)` | ID の存在を確認 | `id` 作成した列の型に合う主キー値。`tx?: DmlWithTxOperations` 既存トランザクション。省略時は通常の接続を使用 | `Promise<HaiResult<boolean>>` | `await repository.existsById('r2')` |

`createOrUpdate()` の `idColumn` には主キーか単一列の一意キーを指定します。たとえば MySQL で `idColumn: "id"` を設定し、新規 ID `o2` に `o1` のメールアドレスを指定すると、`DUPLICATE_ENTRY` が返り `o1` は変更されません。対象キーを渡さない場合は通常の INSERT を実行します。MySQL で単独で呼び出すとトランザクションを開始し、`tx` を渡すとそのトランザクションを使います。更新時の `changes` は UPDATE の影響行数です。MySQL で `lastInsertRowid` を取得できるのは挿入時だけです。

<a id="reldb-crud-config"></a>

**CrudConfig<TItem>**

| フィールド | 型 | 必須と既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `table` | `string` | 必須 | リポジトリが使用する信頼できるテーブル名。 |
| `dbType` | `DbType` | 必須 | SQL の生成に使う現在の接続の方言。 |
| `idColumn` | `string` | `id` | 検索、競合時の更新、削除で使う主キー列。 |
| `select` | `string[]` | `*` | 返す列。 |
| `createColumns / updateColumns` | `string[]` | 入力データの列 | 書き込み可能な列を制限。省略時は渡されたデータから列を選びます。空のリストでは該当する書き込みを許可せず、更新対象から主キーを除外します |
| `mapRow` | `(row: QueryRow) => TItem` | 任意 | 取得した行をアプリの業務オブジェクトに変換。 |

`orders` に `idColumn: "order_id"` と `select: ["order_id", "status"]` を指定すると、`findById("o1")` は order_id で検索して 2 列を返し、なければ null を返します。

<a id="reldb-repository-query-options"></a>

**リポジトリ照会のオプション**

| フィールド | 型 | 必須と既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `where` | `string` | 任意 | findAll、findPage、count、exists に適用。WHERE を含まない信頼できる静的条件。 |
| `params` | `unknown[]` | `[]` | where のプレースホルダーに動的な値を順に束縛します。 |
| `orderBy` | `string` | 任意 | findAll / findPage 用の信頼できるソート式。ORDER BY は含めません。ページングやオフセットには安定した順序を指定。 |
| `limit / offset` | `number` | 件数無制限 / 先頭から | findAll の最大件数と飛ばす件数。offset のみでも指定可能。 |
| `pagination / overrides` | `PaginationOptionsInput / PaginationOverrides` | 任意 | findPage 専用。[SQL のページ指定](#reldb-sql-page-options)と同じ項目。 |

ID `r1` と `r2` がある場合、`findAll({ orderBy: "id ASC", offset: 1 })` は `r1` を飛ばし、`r2` だけを返します。任意の `tx` を渡すと既存トランザクションに参加します。

`findAll({ orderBy, offset })` は指定した行数をスキップし、残りの行を返します。SQLite、PostgreSQL、MySQL では `limit` を省略できます。

`where` と `orderBy` は WHERE または ORDER BY キーワードを除いた、アプリが定義する SQL 断片です。動的な値はプレースホルダーの順に `params` に指定します。`limit` を省略すると、任意の `offset` 以降で条件に合うすべての行を取得します。ページ分割やオフセット指定には安定した `orderBy` を使用します。

#### 利用例：レコード単位の操作

以下の完全な定義から、インスタンスの入力・行・ページ・件数・該当なしを確認できます。独自実装には BaseReldbCrudRepository を使えます。

#### 利用例：同じレコードで登録、照会、更新、削除を試す

```ts
const createTableResult = await reldb.ddl.createTable('demo_repository', {
  id: { type: 'TEXT', primaryKey: true },
  name: { type: 'TEXT', notNull: true },
})
if (!createTableResult.success)
  return createTableResult
const repository = reldb.crud.table<{ id: string, name: string }>({
  table: 'demo_repository', idColumn: 'id', dbType: 'sqlite',
  select: ['id', 'name'], createColumns: ['id', 'name'], updateColumns: ['name'],
})
const createResult = await repository.create({ id: 'r1', name: 'Ada' })
if (!createResult.success)
  return createResult
createResult.data.changes
const createManyResult = await repository.createMany([{ id: 'r2', name: 'Lin' }])
if (!createManyResult.success)
  return createManyResult
const createOrUpdateResult = await repository.createOrUpdate({ id: 'r1', name: 'Ada v2' })
if (!createOrUpdateResult.success)
  return createOrUpdateResult
createOrUpdateResult.data.changes
const findByIdResult2 = await repository.findById('r1')
if (!findByIdResult2.success)
  return findByIdResult2
findByIdResult2.data
const getByIdResult = await repository.getById('r1')
if (!getByIdResult.success)
  return getByIdResult
getByIdResult.data
const findAllResult = await repository.findAll({ orderBy: 'id ASC' })
if (!findAllResult.success)
  return findAllResult
findAllResult.data.length
const findPageResult = await repository.findPage({ orderBy: 'id ASC', pagination: { page: 1, pageSize: 10 } })
if (!findPageResult.success)
  return findPageResult
findPageResult.data.total
const countResult = await repository.count()
if (!countResult.success)
  return countResult
countResult.data
const existsResult = await repository.exists({ where: 'name = ?', params: ['Lin'] })
if (!existsResult.success)
  return existsResult
existsResult.data
const existsByIdResult = await repository.existsById('r2')
if (!existsByIdResult.success)
  return existsByIdResult
existsByIdResult.data
const updateByIdResult = await repository.updateById('r1', { name: 'Ada v3' })
if (!updateByIdResult.success)
  return updateByIdResult
updateByIdResult.data.changes
const deleteByIdResult = await repository.deleteById('r2')
if (!deleteByIdResult.success)
  return deleteByIdResult
deleteByIdResult.data.changes
const findByIdResult = await repository.findById('r2')
if (!findByIdResult.success)
  return findByIdResult
findByIdResult.data
const missing = await repository.getById('r2')
const dropTableResult = await reldb.ddl.dropTable('demo_repository', true)
if (!dropTableResult.success)
  return dropTableResult
```

#### 利用例：独自リポジトリでフィールドを対応付ける

```ts

import { type DmlWithTxOperations, type ReldbCrudFieldDefinition, BaseReldbCrudRepository, reldb } from '@h-ai/reldb'

interface UserRow {
  id: number
  name: string
  email: string
  createdAt: Date
  updatedAt: Date
}

const USER_FIELDS: ReldbCrudFieldDefinition[] = [
  {
    fieldName: 'id',
    columnName: 'id',
    def: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
    select: true,
    create: false,
    update: false
  },
  {
    fieldName: 'name',
    columnName: 'name',
    def: { type: 'TEXT', notNull: true },
    select: true,
    create: true,
    update: true
  },
  {
    fieldName: 'email',
    columnName: 'email',
    def: { type: 'TEXT', notNull: true },
    select: true,
    create: true,
    update: true
  },
  {
    fieldName: 'createdAt',
    columnName: 'created_at',
    def: { type: 'TIMESTAMP', notNull: true },
    select: true,
    create: true,
    update: false
  },
  {
    fieldName: 'updatedAt',
    columnName: 'updated_at',
    def: { type: 'TIMESTAMP', notNull: true },
    select: true,
    create: true,
    update: false
  },
]

class UserRepository extends BaseReldbCrudRepository<UserRow> {
  constructor() {
    super(reldb, { table: 'users', idColumn: 'id', fields: USER_FIELDS })
  }

  async findByEmail(email: string) {
    return this.findAll({
      where: 'email = ?',
      params: [email],
      limit: 1
    })
  }

  async insertRaw(data: { name: string, email: string }, tx?: DmlWithTxOperations) {
    const ready = await this.ensureReady()
    if (!ready.success)
      return ready
    const now = Date.now()
    return this.sql(tx).execute(
      'INSERT INTO users (name, email, created_at, updated_at) VALUES (?, ?, ?, ?)',
      [data.name, data.email, now, now],
    )
  }
}

export async function tryUserRepository() {
  const repo = new UserRepository()
  const createResult3 = await repo.create({ name: '田中', email: 'test@example.com' })
  if (!createResult3.success)
    return createResult3
  createResult3.data
  const userResult = await repo.findById(1)
  if (!userResult.success)
    return userResult
  const user = userResult.data

  const createOrUpdateResult = await repo.createOrUpdate({ id: 1, name: '佐藤', email: 'test@example.com' })
  if (!createOrUpdateResult.success)
    return createOrUpdateResult
  createOrUpdateResult.data

  const wrapResult = await reldb.tx.wrap(async (tx) => {
    const createdA = await repo.create({ name: 'ユーザーA', email: 'a@test.com' }, tx)
    if (!createdA.success)
      throw new Error(createdA.error.message, { cause: createdA.error })
    const createdB = await repo.create({ name: 'ユーザーB', email: 'b@test.com' }, tx)
    if (!createdB.success)
      throw new Error(createdB.error.message, { cause: createdB.error })
  })
  if (!wrapResult.success)
    return wrapResult
  return wrapResult
}
```

<a id="json-fields"></a>

### JSON フィールドの読み書き：`reldb.json`

各関数はパラメーター付き SQL 式を組み立てます。実際の変更は SQL 実行時です。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `reldb.json.extract(column, path)` | JSON 値を取得する SQL 式を作成 | `column: string` 信頼できる JSON 列名または SQL の列表現。`path: string` 対象の JSON パス。例は $.status | `JsonSqlExpr` | `reldb.json.extract('payload', '$.status')` |
| `reldb.json.set(column, path, value)` | JSON パスを設定する SQL 式を作成 | `column: string` 信頼できる JSON 列名または SQL の列表現。`path: string` 対象の JSON パス。例は $.status。`value` 対象パスに書き込む JSON 値 | `JsonSqlExpr` | `reldb.json.set('payload', '$.status', 'paid')` |
| `reldb.json.insert(column, path, value)` | 未存在 JSON パスを追加する SQL 式を作成 | `column: string` 信頼できる JSON 列名または SQL の列表現。`path: string` 対象の JSON パス。例は $.status。`value` 対象パスに書き込む JSON 値 | `JsonSqlExpr` | `reldb.json.insert('payload', '$.note', 'checked')` |
| `reldb.json.remove(column, path)` | JSON パスを削除する SQL 式を作成 | `column: string` 信頼できる JSON 列名または SQL の列表現。`path: string` 対象の JSON パス。例は $.status | `JsonSqlExpr` | `reldb.json.remove('payload', '$.note')` |
| `reldb.json.merge(column, patch)` | JSON を統合する SQL 式を作成 | `column: string` 信頼できる JSON 列名または SQL の列表現。`patch: Record<string, unknown>` JSON オブジェクトへマージする項目と値 | `JsonSqlExpr` | `reldb.json.merge('payload', { status: 'paid' })` |
| `reldb.parseJsonPath(path)` | JSON パスを分割 | `path: string`。例は `$.profile.name` | `string[]`。解析できた先頭部分だけを返す場合がある | `reldb.parseJsonPath('$.profile.name')` |
| `reldb.createJsonOps(dbType)` | 指定した方言の式ビルダーを作成 | 必須の `dbType: DbType`。指定できる値は `sqlite`、`postgresql`、`mysql` | `ReldbJsonOps`。接続前でも利用可能 | `reldb.createJsonOps('postgresql')` |

#### 利用例：JSON フィールドの読み書き

以下では payload に対する各パスと実行後の JSON を示します。方言を DB に合わせ、式オブジェクトを保存済みデータと混同しません。

#### 利用例：接続前に JSON 照会式を組み立てる

設定された `$.profile.name` はプロフィールから名前を読み取るパスです。このレポートは PostgreSQL を使います。解釈できない箇所より前だけが返る場合があるため、必要に応じてパス全体と許可するキーをアプリで検証します。

```ts
import { reldb } from '@h-ai/reldb'

const path = '$.profile.name'
// profile と name を個別のパス要素として返します。
const segments = reldb.parseJsonPath(path) // ['profile', 'name']
// PostgreSQL の式ビルダーを返します。
const pgJson = reldb.createJsonOps('postgresql')
// パスをパラメーターとして渡します。作成した式は接続後にクエリで使えます。
const expression = pgJson.extract('payload', path)
expression // { sql: 'payload #> ?::text[]', params: [['profile', 'name']] }
```

#### 利用例：注文 JSON を 1 項目ずつ変更する

```ts
const createTableResult = await reldb.ddl.createTable('demo_json', {
  id: { type: 'TEXT', primaryKey: true }, payload: { type: 'JSON' },
})
if (!createTableResult.success)
  return createTableResult
const executeResult5 = await reldb.sql.execute('INSERT INTO demo_json (id, payload) VALUES (?, ?)', [
  'j1', JSON.stringify({ status: 'draft', obsolete: true }),
])
if (!executeResult5.success)
  return executeResult5
executeResult5.data
const initialStatus = reldb.json.extract('payload', '$.status')
const getResult = await reldb.sql.get(`SELECT ${initialStatus.sql} AS status FROM demo_json WHERE id = ?`, [...initialStatus.params, 'j1'])
if (!getResult.success)
  return getResult
getResult.data
const changed = reldb.json.set('payload', '$.status', 'paid')
const executeResult4 = await reldb.sql.execute(`UPDATE demo_json SET payload = ${changed.sql} WHERE id = ?`, [...changed.params, 'j1'])
if (!executeResult4.success)
  return executeResult4
executeResult4.data
const inserted = reldb.json.insert('payload', '$.reviewer', 'Ada')
const executeResult3 = await reldb.sql.execute(`UPDATE demo_json SET payload = ${inserted.sql} WHERE id = ?`, [...inserted.params, 'j1'])
if (!executeResult3.success)
  return executeResult3
executeResult3.data
const removed = reldb.json.remove('payload', '$.obsolete')
const executeResult2 = await reldb.sql.execute(`UPDATE demo_json SET payload = ${removed.sql} WHERE id = ?`, [...removed.params, 'j1'])
if (!executeResult2.success)
  return executeResult2
executeResult2.data
const merged = reldb.json.merge('payload', { version: 2, reviewer: null })
const executeResult = await reldb.sql.execute(`UPDATE demo_json SET payload = ${merged.sql} WHERE id = ?`, [...merged.params, 'j1'])
if (!executeResult.success)
  return executeResult
executeResult.data
const finalResult = await reldb.sql.get<{ payload: string }>('SELECT payload FROM demo_json WHERE id = ?', ['j1'])
if (!finalResult.success)
  return finalResult
const final = finalResult.data
if (final)
  JSON.parse(final.payload)
const dropTableResult = await reldb.ddl.dropTable('demo_json', true)
if (!dropTableResult.success)
  return dropTableResult
```

set はパスの作成と置換、insert は追加、remove は削除を行います。パスには `$.key`、`$.key.subkey`、`$[0]` が使えます。列名は信頼できるコードから渡し、パスと値はパラメーターにします。

`merge` にはシリアライズ可能なオブジェクトを渡します。未変更のキーを残し、`null` を指定したキーを削除し、配列は全体を置換します。PostgreSQL では 1 回の UPDATE で現在の行の JSONB を階層ごとにマージします。関数の事前登録は不要です。式の全パラメーターをプレースホルダーの順で渡してください。初期値が `{"profile":{"keep":true}}` のとき、二つのトランザクションでそれぞれ `profile.left` と `profile.right` をマージしてコミットすると、三つの項目が残ります。

<a id="errors"></a>

## エラー処理

`data` の参照前に `success` を確認し、`error.code` を公開定数のコードと比較します。主な例を示します。

| 定数 | コード | 意味 |
| --- | --- | --- |
| `HaiReldbError.NOT_INITIALIZED` | `hai:reldb:010` | 初期化が必要 |
| `HaiReldbError.CONNECTION_FAILED` | `hai:reldb:001` | 接続失敗 |
| `HaiReldbError.QUERY_FAILED` | `hai:reldb:002` | クエリ失敗 |
| `HaiReldbError.CONSTRAINT_VIOLATION` | `hai:reldb:003` | 制約違反 |
| `HaiReldbError.TRANSACTION_FAILED` | `hai:reldb:004` | トランザクション失敗 |
| `HaiReldbError.DDL_FAILED` | `hai:reldb:020` | DDL 失敗 |
| `HaiReldbError.CONFIG_ERROR` | `hai:reldb:013` | 設定エラー |
| `HaiReldbError.TIMEOUT` | `hai:reldb:009` | タイムアウト |
| `HaiReldbError.POOL_EXHAUSTED` | `hai:reldb:011` | 接続プール枯渇 |

#### 利用例：検索失敗の原因を調べる

```ts
import { HaiReldbError, reldb } from '@h-ai/reldb'

const result = await reldb.sql.query('SELECT * FROM users')
if (!result.success) {
  switch (result.error.code) {
    case HaiReldbError.NOT_INITIALIZED.code:
      break
    case HaiReldbError.QUERY_FAILED.code:
      break
    case HaiReldbError.CONSTRAINT_VIOLATION.code:
      break
  }
}
```
