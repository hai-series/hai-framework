# @h-ai/credential API リファレンス

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/credential.ja.md) · [データ構造](../data/credential.ja.md)

[絞り込み](#list) · [更新と失効](#rotation) · [鍵の参照数](#key-usage) · [既存の版の再暗号化](#reencrypt) · [管理画面](#console) · [管理画面の再暗号化](#console-keys) · [payload のバイト配置](../data/credential.ja.md#payload)

LDAP、OAuth2、PostgreSQL、GitLab などの接続用認証情報をサーバーで管理します。サービス、接続先、用途を指定して利用を許可し、同じ ID で更新できます。

<a id="module-dependencies"></a>

## 依存関係

RelDB、credential、利用するサービスの順に起動します。空でない鍵設定があり、ホスト側が初期化していない場合は IAM が初期化と終了を担当します。

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js | サーバーで認証情報を暗号化、復号します。 | サーバーでは Node.js 22.23.4、24.22.1、26.12.1、または各メジャーバージョン内のそれ以降のリリースを使用します。 | 鍵はサーバーで読み込みます。 |
| `@h-ai/core` | 設定の読み込みと結果型を提供します。 | モジュールと共にインストールされます。 | 共有設定を使う場合は先に Core を初期化します。 |
| `@h-ai/reldb` | メタデータと暗号化した各バージョンを保存します。 | 必須。SQLite、PostgreSQL、MySQL に対応します。 | RelDB を先に起動し、Credential の後に終了します。 |

<a id="quick-start"></a>

## クイックスタート

下記を `demo.mts` に保存し、`node demo.mts` を実行します。例ではメモリ上の DB と一時的な乱数を使います。実運用では[サーバー設定](../configuration/credential.ja.md#first-key)から鍵を読み、作成と承認の前に操作者の権限を確認します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/credential @h-ai/reldb @h-ai/core
```

```ts
import { randomBytes } from 'node:crypto'
import { core } from '@h-ai/core'
import { credential } from '@h-ai/credential'
import { reldb } from '@h-ai/reldb'

const db = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!db.success) throw new Error(db.error.message)
try {
  const ready = await credential.init({
    activeKeyId: 'v1', keys: { v1: randomBytes(32).toString('base64') },
  })
  if (!ready.success) throw new Error(ready.error.message)
  const scope = { id: 'reports', service: 'postgresql', target: 'db.example.org:5432/reports', purpose: 'read' }
  const created = await credential.create({
    ...scope, name: 'Reports',
    value: { type: 'password', username: 'reader', password: randomBytes(32).toString('base64') },
  })
  if (!created.success) throw new Error(created.error.message)
  const allowed = await credential.authorize(scope.id, true)
  if (!allowed.success) throw new Error(allowed.error.message)
  const result = await credential.use(scope, async (_value, version) => core.ok(version))
  if (!result.success) throw new Error(result.error.message)
  process.stdout.write(String(result.data))
}
finally {
  await credential.close()
  await reldb.close()
}
```

出力が `1` ならサーバーは初版を利用できました。次の例は DB コネクターと GitLab クライアントの呼び出し方を示します。

<a id="api-reference"></a>

## API リファレンス

`HaiResult` の `success` を確認します。成功時の `data` は `HaiResult<void>` では `undefined`、`reencrypt` では[バッチの進捗](../data/credential.ja.md#reencryption-result)です。失敗時は `error.code` と `error.traceId` を確認します。以下はサーバー側の例です。

<a id="lifecycle"></a>

### 鍵の読み込みと解放 · `credential.init`、`credential.close`

アプリから起動する場合は RelDB の接続後に一度初期化します。IAM が起動した場合は IAM に終了処理を任せます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.init(config)` | 初期化 | `CredentialConfigSchema` | `HaiResult<void>` | `await credential.init(config)` |
| `credential.isInitialized` | 準備状況を確認 | `—` | `boolean` | `credential.isInitialized` |
| `credential.close()` | 進行中の呼び出しの完了を待つ | `—` | `Promise<void>` | `await credential.close()` |

#### 利用例：単独のサービスでジョブを実行

[鍵の設定](../configuration/credential.ja.md#first-key)を済ませ、呼び出し元で RelDB に接続して非同期ジョブを渡します。

```ts
import { core } from '@h-ai/core'
import { credential, CredentialConfigSchema } from '@h-ai/credential'

async function runJob(job: () => Promise<void>) {
  core.init({ configDir: './config' })
  const config = CredentialConfigSchema.safeParse(core.config.get('credential'))
  if (!config.success) throw new Error('Invalid credential configuration')
  const ready = await credential.init(config.data)
  if (!ready.success) throw new Error(String(ready.error.code))
  try {
    if (credential.isInitialized) await job()
  }
  finally {
    await credential.close()
  }
}
```

重複起動と終了処理中の初期化は `CONFLICT` を返します。終了時は新規呼び出しを断り、処理中の呼び出しを待ちます。その後 RelDB を閉じます。

<a id="create"></a>

### 認証情報の登録と利用許可 · `credential.create`、`credential.authorize`、`credential.setEnabled`

以降の例では初期化済みとします。操作権限と対象資産の所有者を確認してください。初版は有効かつ未許可で作成されます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.create(input)` | 未承認で作成 | `CreateCredentialSchema` | `HaiResult<void>` | `await credential.create(input)` |
| `credential.authorize(id, authorized)` | 利用を許可・解除 | `string, boolean` | `HaiResult<void>` | `await credential.authorize('reports', true)` |
| `credential.setEnabled(id, enabled)` | 停止・再開 | `string, boolean` | `HaiResult<void>` | `await credential.setEnabled('reports', false)` |

| 入力 | 条件と用途 |
| --- | --- |
| `id` / `service` / `purpose` | 必須。認証情報 ID、サービス、用途をそれぞれ次の形式で指定します。 `^[a-z0-9][a-z0-9._-]{0,95}$` |
| `name` / `target` | 必須。名前は前後空白を除き 1～120 文字、接続先は完全一致する 1～1024 文字。両方とも表示されるため秘密を含めません。 |
| `value` | 必須。`CredentialValueSchema` で[6 種類の入力形式](../data/credential.ja.md#credential-value)を検証します。 |
| `validFrom` / `expiresAt` | 任意の Unix ミリ秒です。開始は既定で現在、開始時刻を含みます。期限は省略すると無期限です。期限は開始と書き込み時刻の両方より後に指定し、終了時刻を含みません。 |

#### 利用例：レポート用アカウントを登録し個別に許可

PostgreSQL に読み取り専用アカウントを用意し、安全な入力から `password` を取得します。登録と承認の操作でそれぞれの関数を実行します。

```ts
import { credential } from '@h-ai/credential'

async function register(password: string) {
  const created = await credential.create({
    id: 'reports', name: 'Reports', service: 'postgresql',
    target: 'db.example.org:5432/reports', purpose: 'read',
    value: { type: 'password', username: 'reader', password },
  })
  if (!created.success) return created.error.code
  return 'reports'
}

async function approve() {
  const granted = await credential.authorize('reports', true)
  if (!granted.success) return granted.error.code
  return 'approved'
}
```

重複 ID は `CONFLICT` です。承認前の `use` は `UNAVAILABLE` を返します。承認後も利用範囲と有効期間を確認します。

#### 利用例：保守中に停止し、再開または許可を取り消す

```ts
import { credential } from '@h-ai/credential'

async function changeAccess(action: 'pause' | 'resume' | 'withdraw') {
  const result = action === 'withdraw'
    ? await credential.authorize('reports', false)
    : await credential.setEnabled('reports', action === 'resume')
  if (!result.success) return result.error.code
  return action
}
```

`pause` は `enabled` だけを解除し、`resume` は元に戻します。`withdraw` は `authorized` を解除し、再開後も再承認が必要です。変更は次の `use` から有効です。既存の接続はアプリが解放します。

<a id="list"></a>

### ページ取得と絞り込み · `credential.list`

データベースで条件を適用し、認証情報 ID の昇順でページを取得します。各項目には全バージョンのメタデータが含まれます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.list(options?)` | メタデータ検索 | `ListCredentialsSchema` · `page=1` · `pageSize=20` | `HaiResult<PaginatedResult<CredentialMetadata>>` | `await credential.list({ service: 'ldap' })` |

| 任意項目 | 意味 |
| --- | --- |
| `page` / `pageSize` | ページは 1 から、件数は 1～100 です。最終ページを超えると `items` は空で `total` は維持されます。 |
| `keyword` | 前後空白を除き最大 1024 文字。空なら無視します。ID、名前、サービス、型、接続先、用途を部分一致で検索します。`%` と `_` も文字として扱います。 |
| `keywordIds` | モジュール専用の `string[]`。キーワード指定時に参照元に一致した認証情報 ID を文字列検索結果に加えます。 |
| `id` / `service` / `type` / `target` / `purpose` | 完全一致で他の条件と組み合わせます。`type` は上記 6 種類のいずれかです。 |
| `enabled` / `authorized` | 独立した真偽値です。省略時は両方、`false` は停止中または未許可を選択します。 |
| `status` | 開始済みの版がなければ `pending`。それ以外は開始済みの最大版番号で `revoked`、`expired`、`active` の順に判定します。利用許可と有効化は別条件です。 |

#### 利用例：承認済みのレポート用認証情報を検索

```ts
import { credential } from '@h-ai/credential'

async function findReports(page = 1) {
  const result = await credential.list({
    page, pageSize: 20, keyword: 'reports', service: 'postgresql',
    type: 'password', purpose: 'read', enabled: true, authorized: true, status: 'active',
  })
  if (!result.success) return result.error.code
  const { items, total, pageSize } = result.data
  return { ids: items.map(item => item.id), total, hasNext: page * pageSize < total }
}
```

`reports` のみの場合、`findReports()` は ID 1 件と `total: 1`、`hasNext: false` を返します。23 件一致すると `findReports(2)` は ID 3 件と `total: 23` を返します。[応答例](../data/credential.ja.md#list-response)を参照してください。

[絞り込みとページ移動を試す](https://framework.hai-infra.com/ui/ja/table-toolbar/) デモでは架空のメタデータを使います。管理画面ではサーバーの総件数に従ってページを移動し、`items` をそのまま表示します。

<a id="use"></a>

### 用途を限定して利用 · `credential.use`

先に利用者の資産への権限を確認し、信頼できる資産情報から範囲を取得します。平文はサーバーのコールバック内でだけ使います。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.use(scope, consume)` | コールバック内で利用 | `CredentialScope, (value, version) => Promise<HaiResult<T>>` | `HaiResult<T>` | `await credential.use(scope, connect)` |

`scope` の 4 項目はすべて完全一致が必要です。コールバックの第 2 引数は実際に選択された版番号です。

#### 利用例：レポート件数と GitLab のプロジェクト一覧を取得

承認済みの `reports` を使います。2 番目の関数には `value.type` が `token` の承認済み `git-read` を別途用意します。各接続先を固定した `connect` と `list` をアプリから渡します。

```ts
import type { HaiResult } from '@h-ai/core'
import { core, HaiCommonError } from '@h-ai/core'
import { credential } from '@h-ai/credential'

async function readReports(connect: (user: string, password: string) => Promise<HaiResult<number>>) {
  const result = await credential.use<number>({
    id: 'reports', service: 'postgresql', target: 'db.example.org:5432/reports', purpose: 'read',
  }, async value => value.type === 'password'
    ? connect(value.username, value.password)
    : core.err(HaiCommonError.VALIDATION_ERROR))
  if (!result.success) return result.error.code
  return result.data
}

async function readProjects(list: (token: string) => Promise<HaiResult<string[]>>) {
  const result = await credential.use<string[]>({
    id: 'git-read', service: 'gitlab', target: 'https://git.example.org', purpose: 'read',
  }, async value => value.type === 'token'
    ? list(value.token)
    : core.err(HaiCommonError.VALIDATION_ERROR))
  if (!result.success) return result.error.code
  return result.data
}
```

成功時は件数またはプロジェクト名を返します。`purpose` を `write` にするとコールバックは実行されず `UNAVAILABLE` になります。アプリ側で版番号に応じて接続プールを更新します。

<a id="rotation"></a>

### 更新と失効 · `credential.rotate`、`credential.revoke`

更新では元の `id`、同じ型の新しい `value`、任意の時刻を渡します。版番号は自動で増え、範囲と許可は維持されます。指定した版の失効は取り消せません。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.rotate(input)` | 同じ型の新バージョンを追加 | `RotateCredentialSchema` | `HaiResult<void>` | `await credential.rotate(input)` |
| `credential.revoke(id, version)` | 指定版を永久に失効 | `string, number` | `HaiResult<void>` | `await credential.revoke('reports', 1)` |

#### 利用例：新しいパスワードを予約して版番号で失効

初版だけがある状態で接続先に新しいパスワードを用意します。`schedule` で 1 時間後から 1 日間有効にします。必要時に管理画面か `list` で版番号を確認し、別途 `revokeVersion` を呼びます。

```ts
import { credential } from '@h-ai/credential'

async function schedule(password: string) {
  const validFrom = Date.now() + 3_600_000
  const saved = await credential.rotate({
    id: 'reports', value: { type: 'password', username: 'reader', password },
    validFrom, expiresAt: validFrom + 86_400_000,
  })
  if (!saved.success) return saved.error.code
  const page = await credential.list({ id: 'reports' })
  if (!page.success) return page.error.code
  return page.data.items[0]?.versions
}

async function revokeVersion(version: number) {
  const result = await credential.revoke('reports', version)
  if (!result.success) return result.error.code
  return version
}
```

| 時刻または操作 | 次の `use` |
| --- | --- |
| 予約後、開始前 | 一覧は 2、1 の順ですが、第 1 版を使います。 |
| `validFrom` 到達時 | 第 2 版を使います。 |
| 開始後に `revokeVersion(2)` を実行、または期限到達 | `UNAVAILABLE` を返します。第 1 版には戻りません。新しい有効な版を登録してください。 |

<a id="key-usage"></a>

### データベース全体の参照数を取得する · `credential.keyUsage`

現在のプロセスが読み込んだ鍵 ID と版テーブルの鍵 ID を集計します。書き込み鍵を先頭に置き、残りは ID の昇順で返します。一覧の絞り込みやページ指定に関係なく、`payload` は読み取りません。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.keyUsage()` | データベース全体の参照数を取得する | `—` | [`HaiResult<CredentialKeyUsage[]>`](../data/credential.ja.md#key-usage-result) | `await credential.keyUsage()` |

#### 利用例：設定の復元が必要な鍵を調べる

```ts
import { credential } from '@h-ai/credential'

async function missingKeys() {
  const result = await credential.keyUsage()
  if (!result.success) return result.error.code
  return result.data.filter(row => !row.configured).map(row => row.keyId)
}
```

例えば `v3` を参照する版が 7 件あり `configured` が `false` の場合、元の ID で元の鍵を復元し、サービスを再初期化します。`configured: true` は鍵を読み込んだことだけを表し、復号結果は保証しません。

<a id="reencrypt"></a>

### 既存の版を新しい鍵で再暗号化する · `credential.reencrypt`

レポート用パスワードを変えずに `v1` を廃止するには `reencrypt` を使います。認証情報 ID、版番号、パスワード、利用条件を維持します。データベース側のパスワードを変更した場合は [`rotate`](#rotation) で新しい版を追加します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `credential.reencrypt(input)` | 参照数の確認または 1 バッチの書き換え | `ReencryptCredentialsSchema`。`fromKeyId` は必須。`batchSize` は 1～500 の整数で既定値 100。`dryRun` の既定値は `false`。`expected` は任意です。 | [`HaiResult<CredentialReencryptionResult>`](../data/credential.ja.md#reencryption-result) | `await credential.reencrypt({ fromKeyId: 'v1' })` |

権限を確認したサーバーの保守処理からのみ呼び出します。このデータベースで `fromKeyId` を使う**すべての版**が対象です。利用開始前、期限切れ、失効済みの版や無効・未許可の認証情報も含みます。`dryRun: true` は参照数だけを調べ、暗号文の読み取りや旧鍵の検証を省略します。書き込みには `activeKeyId` を使用し、新旧の ID が同じ場合は `INVALID_INPUT` を返します。

プレビューの条件を指定する場合は、`expected` に対象の鍵 ID と残り件数（0 以上の整数）を渡します。例は `{ toKeyId: 'v2', remaining: 230 }` です。書き込み鍵を照合し、実行時にはトランザクション内で親行をロックしてから件数を確認します。異なる場合は `CONFLICT` を返し、そのバッチを書き込みません。再度プレビューしてください。省略時は元の ID を参照する版を処理します。

#### 利用例：230 件の版を v1 から v2 に変更する

[設定手順](../configuration/credential.ja.md#key-rotation)に従って `v1` を保持したまま、すべての書き込み元を `v2` に切り替えます。旧鍵を使った書き込みが完了したら、次の処理で件数を確認し、バッチ単位でコミットしてから再集計します。

```ts
import { credential } from '@h-ai/credential'

async function reencryptV1() {
  const fromKeyId = 'v1'
  const preview = await credential.reencrypt({ fromKeyId, dryRun: true })
  if (!preview.success) return preview.error.code
  if (preview.data.toKeyId !== 'v2') return 'check-active-key'

  let remaining = preview.data.remaining
  while (remaining > 0) {
    const batch = await credential.reencrypt({
      fromKeyId, batchSize: 100, expected: { toKeyId: 'v2', remaining },
    })
    if (!batch.success) return batch.error.code
    remaining = batch.data.remaining
  }

  const check = await credential.reencrypt({ fromKeyId, dryRun: true })
  if (!check.success) return check.error.code
  return check.data.toKeyId === 'v2' ? check.data.remaining : 'check-active-key'
}
```

他の書き込みがない状態で 1 つのタスクを実行すると、100 件、100 件、30 件の順に処理します。`reencryptV1()` が `0` を返したら[旧鍵の削除手順](../configuration/credential.ja.md#remove-old-key)に進みます。`check-active-key` の場合は保守プロセスの書き込み鍵を、`CONFLICT` または正の数の場合は `v1` で書き込むノードがないかを確認します。

並行実行時はロック後に元の鍵 ID を再確認し、処理済みの版を除外します。旧鍵の欠落や認証失敗では `UNAVAILABLE` を返します。競合やデータベースエラーを含め、失敗時はそのバッチ全体をロールバックし、コミット済みのバッチは維持します。原因を解消したら同じ `fromKeyId` で再開できます。ページ番号は不要です。

<a id="console"></a>

### 管理画面での設定

1. `/admin/credentials` で作成し、利用を許可します。参照、書き込み、許可、更新、失効に必要な権限は順に `credential:read`、`credential:write`、`credential:authorize`、`credential:rotate`、`credential:revoke` です。
2. `system:settings` 権限で `/admin/providers` を開き、認証情報 ID を選んで保存します。新しいブラウザーセッションでログインを確認します。
3. 名前を選び、参照元、版、最終更新日時と更新者を確認します。詳細画面では有効開始と期限の時刻に状態が更新されます。親行と各版に `createdAt`、`createdBy`、`updatedAt`、`updatedBy` が返ります。[許可前後の例](../data/credential.ja.md#list-response)

サービス、型、用途、有効化、許可、版の状態で絞り込めます。検索とリセットは先頭に戻り、ページ移動や再読み込みでは適用条件を維持します。参照元の ID と名前も検索できます。

```http
GET /api/credentials?page=1&pageSize=20&service=ldap&purpose=login&enabled=true&authorized=true&status=active
```

管理 API は `credential:read` が必要です。真偽値は `true` または `false` で、不正な条件は HTTP 400 になります。`data.items` の各要素は `references` に参照元の ID を含みます。

| 外部認証 | `service` / `purpose` | `type` | `target` |
| --- | --- | --- | --- |
| LDAP | `ldap` / `login` | `password` · `username` = Bind DN | `url` |
| OAuth2 / OIDC | `oauth2` / `login` | `clientSecret` | `tokenEndpoint` |

[IAM 設定](../configuration/iam.ja.md#ldap) の `credentialRef` に認証情報 ID を指定します。IAM はローカルパスワードの一方向ハッシュを `hai_iam_users.password_hash` に保存し、検証、変更、再設定を処理します。外部サービスへの利用権は業務テーブルで利用者 ID、認証情報 ID、利用範囲を関連付けます。

<a id="console-keys"></a>

### 管理画面で再暗号化する

1. [鍵の切り替え手順](../configuration/credential.ja.md#key-rotation)に従い、書き込みを行う全ノードを切り替えます。「認証情報 → 暗号鍵」を開きます。`credential:read` で[全体の参照数](#key-usage)を確認できます。認証情報の名前を選ぶと各版の鍵 ID が分かります。
2. `credential:reencrypt` も持つ場合、参照のある過去の鍵で「再暗号化をプレビュー」を選びます。`v1 → v2`、認証情報 120 件、版 230 件を確認します。プレビューは参照数のみを集計します。書き込み中、未設定、参照なしの鍵では開始できません。
3. 「再暗号化を開始」を選び、ダイアログでもう一度確認します。IAM の再認証が有効で `credential.reencrypt` が指定されている場合は現在のパスワードを入力します。最初のバッチの確定後は 100 / 230 件、残り 130 件と表示されます。
4. パネルを閉じても処理は続きます。「このバッチで停止」を選ぶと確定済みの結果を残して停止します。再読み込みやページ移動で次のリクエストの送信を止めます。送信済みの処理は確定する場合があります。失敗、通信断、チケットの期限切れ、`CONFLICT` の場合は最新の件数を確認し、残りを再度プレビューして確定します。0 件になったら[旧鍵の削除手順](../configuration/credential.ja.md#remove-old-key)を確認します。管理画面からの設定変更や鍵の削除は行いません。

| 管理 API | リクエスト | 結果 |
| --- | --- | --- |
| `GET /api/credentials/keys` | 引数なし | [鍵の参照数の配列](../data/credential.ja.md#key-usage-result) |
| `POST /api/credentials/reencrypt` | `{ "action": "preview", "fromKeyId": "v1" }` | 変更前後の ID、認証情報数、残りの版数、バッチサイズ、使い切りチケット |
| 同上 | `{ "action": "confirm", "ticket": "…" }` | [バッチの進捗](../data/credential.ja.md#reencryption-result)と、残りがあれば `next` |
| 同上 | `{ "action": "continue", "ticket": "…" }` | `next.ticket` で次のバッチを実行し、最終バッチの確定後に件数を再確認 |

チケットは操作者、セッション、処理範囲に紐づき、有効期間は 120 秒です。`expiresAt` は Unix ミリ秒です。プレビュー用のチケットは最初の確定にのみ使用できます。リクエストごとに権限を確認します。複数ノードで IAM のチケットキャッシュを共有してください。監査には ID、件数、結果を記録し、チケット、鍵、認証情報の値は含めません。

[Progress のデモでプレビュー、確定、停止を試せます](https://framework.hai-infra.com/ui/ja/progress/)。ローカルのサンプルデータだけを使用します。

### 失敗時の確認 · `HaiCredentialError`

- `NOT_INITIALIZED` / `CONFIG_ERROR` · RelDB、鍵、初期化順を確認します。
- `INVALID_INPUT` / `CONFLICT` · 入力項目、有効期間、ID や初期化の重複を確認します。
- `UNAVAILABLE` · ID、許可、有効化、範囲、時刻、失効、旧鍵を確認します。
- `OPERATION_FAILED` · トレース ID で保存やコールバックの失敗を確認します。`value` や鍵は記録しません。
