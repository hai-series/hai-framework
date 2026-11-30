# Codex エージェントにファイルを読ませる: tools と tools-runner の実践

このチュートリアルでは、1 つの実際の要件で `@h-ai/tools`、`@h-ai/tools-runner`、`@h-ai/runner` をつなぎます。**ユーザーが契約書をアップロードし、ACP セッションの Codex エージェントに本文を抽出して要約させる**、という流れです。要件を 1 つずつ追加し、そのたびに「何が足りないか」を説明してから次の API を導入します。最後には、Codex のツール呼び出しがどのコードとどのテーブルを通るのか分かります。

開始前に[作成と起動](create.ja.md)と[環境設定と機能開発](develop.ja.md)を完了し、次を用意してください。

- 初期化済みの RelDB と Runner（ローカルは SQLite で可、本番は PostgreSQL）。
- Podman または Docker、および Codex エージェントイメージと文書ツールイメージ。
- Responses をネイティブに提供するモデルサービス（Codex の要件。[ACP ガイド](../development/ai-acp.md)と[ACP 設定（中国語）](../configuration/ai.md#acp)）。

このページは「ツールがエージェントに届くまで」だけを扱います。ACP セッション全体の接続は[ACP エージェントとプロジェクトセッション](../development/ai-acp.md)を参照してください。

## 完成時の経路

```text
ブラウザー / API ルート
   │ 1. 契約書をアップロード → ホストの files.publish() がバイトを保存し fileId を返す
   │ 2. ACP セッション（Codex コンテナー）を作成し、プロンプトに fileId を入れる
   ▼
Codex Agent（Runner worker 上のコンテナー）
   │ 3. Codex が documents_extract（MCP ツール）を呼ぶと決める
   ▼
MCP broker（agent アプリのプロセス）
   │ 4. 短期トークンとツール一覧を検証し、service.invoke() に変換
   ▼
tools-runner サービス
   │ 5. カタログ、入力検証、2 段階認可 → runner.submit()
   ▼
Runner（共有 DB + 実行ノード）
   │ 6. ジョブを取得し、docs-offline コンテナーで documents_extract を実行
   ▼
ホストの files.read() がバイトを提供 → { text } → Codex が要約を書く
```

役割:

| 役割 | 実行場所 | 担当 | パッケージ |
| --- | --- | --- | --- |
| ページ / API ルート | API プロセス | ログインスコープ、ファイル保存、セッション作成 | アプリ |
| Codex Agent | `codex-internal` コンテナー | タスク理解、ツール呼び出しの判断、要約 | `@h-ai/ai` |
| MCP broker | agent アプリのプロセス | MCP 呼び出しをスコープ付きツール呼び出しに変換 | `@h-ai/ai` |
| ツールサービス | API または実行ノードのプロセス | カタログ、有効範囲、認可、投入、受領情報 | `@h-ai/tools-runner` |
| 文書ツール | `docs-offline` コンテナー | docx の解析 | Runner 環境 |
| ファイル保存 | アプリのストレージ | 入力と成果物の保存 | `ToolArtifactAccess` |

### トポロジー: 誰が誰と通信するか

```text
ホストの Node プロセス
  ├─ ページ / API ルート ── files.publish() がアップロードを保存し fileId を返す
  ├─ tools-runner サービス ── Runner API: 投入、照会、キャンセル
  └─ MCP broker（HTTP MCP エンドポイント）
        ▲ 使い捨てトークン
        │ MCP 呼び出し
Codex Agent コンテナー（ACP worker）── documents_extract を呼ぶと決める
        │
Runner 実行ノード ── docs-offline コンテナー ── files.read() がホストからバイトを取得
        │
共有 RelDB: executions / events / gate
```

<a id="step-1"></a>

## ステップ 1: Codex からファイルは見えないと認める

Codex はコンテナーで動き、ワークスペースとプロンプトだけを受け取ります。アップロード先、データベース、ファイルストレージはマウントされていません。プロンプトにファイルのバイトを入れる方法も使えません。大きすぎ、コンテキストを消費し、監査できず、ホストの認可を迂回します。

そのためツールには次の 4 条件が必要です。

1. **参照だけを渡す**: 入力は `fileId`。
2. **バイトはホストが読む**: ログインユーザーの所有を確認する。
3. **制御されたコンテナーで実行**: docx 解析には Python/LibreOffice が必要で、Agent イメージにあるとは限らない。
4. **呼び出しを再開できる**: 変換は遅く、ユーザーは再読み込みし、ノードは再起動する。HTTP リクエストを開いたままにはできない。

以下の各ステップがこの 4 つを補います。

<a id="step-2"></a>

## ステップ 2: `tools.define` で最初のツールを書く

まずコンテナーを使わない最小のツール、単語数を数えるものです。このステップのトポロジーは 1 層だけです:

```text
呼び出しコード ── registry.execute() ── 同一プロセスの handler ── 戻り値
```

```ts
import { tools } from '@h-ai/tools'
import { z } from 'zod'

// tools.define: 名前、説明、入力 Schema、ハンドラーを宣言します。
// Schema は実行前の検証と、モデルに見せるツール定義の両方に使われます。
const countWords = tools.define({
  name: 'count_words',
  description: 'Count the words in a file',
  parameters: z.object({ fileId: z.string().min(1) }),
  handler: async ({ fileId }) => ({ fileId, words: 128 }),
})

// createRegistry: 同一プロセスで即時実行するローカルレジストリです。
const registry = tools.createRegistry()
const registered = registry.register(countWords)
if (!registered.success)
  throw new Error(registered.error.message)

// execute: ツール名と入力を渡します。オプションで認可、シグナル、オブジェクト ID を指定できます。
const result = await registry.execute('count_words', { fileId: 'contract-1' })
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(JSON.stringify(result.data) + '\n')
```

出力は `{"fileId":"contract-1","words":128}` です。これらの呼び出しの入力と出力:

| 呼び出し | 入力 | 成功時の結果 |
| --- | --- | --- |
| `tools.define({ ... })` | `name`、`description`、`parameters`（Zod Schema）、`handler` | `Tool` インスタンス。実行も表示もしない |
| `tools.createRegistry()` | なし | 空の `ToolRegistryOperations` |
| `registry.register(countWords)` | `Tool` インスタンス | `HaiResult<void>`。成功時は `success: true` で業務データなし |
| `registry.execute('count_words', { fileId: 'contract-1' })` | ツール名と Schema に合う入力 | `HaiResult<unknown>`。成功時 `data` はハンドラーの戻り値 `{ fileId: 'contract-1', words: 128 }`、Schema 不一致は `VALIDATION_FAILED` |

入力検証とツール定義は解決しましたが、すぐに 3 つの問題が出ます。

- **現在のプロセス**で動く。実際の変換は数秒から数分かかり、API リクエストを塞ぐ。
- ページを再読み込みすると結果が消え、失敗しても再試行されない。
- Codex は別のプロセス/コンテナーにいて、**このレジストリを見られない**。

<a id="step-3"></a>

## ステップ 3: `toolsRunner.createService` で永続ジョブにする

同じツールをツールサービスに渡します。投入すると受領情報が返り、結果は Runner が保存します。先に混同しやすい 2 点:

- ここでの `runner` は `@h-ai/runner` が公開する**既定インスタンス**です。`runner.init()` が初期化したのがこれで、このページでは `runner.create()` を呼びません。同じプロセスで 2 つ目の独立した Runner を持つ場合だけ `runner.create()` で新しいインスタンスを作り、`createService` に渡します。
- `submitted.receipt` はジョブ本体ではなく `ToolReceipt`（`{ id, key }`）です。`id` は Runner が生成する 64 桁の十六進数、`key` はこの投入の冪等キー（ここでは `contract-1-count`）。`submit` が返すのは `ToolRun` で、`receipt` はその 1 項目です。

例の `process.stdout.write(...)` は、入出力を見比べられるように結果を端末へ出すだけで、API の一部ではありません。

`service.submit` と `runner.submit` は別の層の投入です:

| | `service.submit(request, context)` | `runner.submit(submission)` |
| --- | --- | --- |
| 層 | tools-runner ツールサービス | Runner コア |
| 入力 | ツール名、`input`、任意の冪等キー。`scope` は信頼済み `context` から | `kind`、`scope`、`input`、`environmentId`、`capacityClass`、期限、`concurrency`/`warmPool` など Runner の項目 |
| 行うこと | `createTools` + `enabled` でツールを選び、入力 Schema を検証し、投入段階の `authorize` を実行して Runner 投入に変換 | Runner の項目、待機上限、容量、冪等キーを検証し、ジョブを `executions` に書き込む |
| ツールを実行するか | いいえ | いいえ。ジョブを書くだけ |
| 返るもの | `ToolRun`（受領情報＋スナップショット、`events` 空、`next: 0`） | `RunnerExecution`（実行 ID、`status`、`output`、`failure` など） |
| 使う側 | アプリ、ACP broker、ワークベンチ | tools-runner、ACP、MCP ジョブ、Runner を直接使う業務 |

つまり `service.submit` は**ツール意味**の投入で、このユーザーにツールが見えるか、使えるか、入力が正しいかを確認してから Runner に渡します。`runner.submit` は**ジョブ意味**の投入で、`kind` と JSON だけを扱い、ツールカタログや業務認可は知りません。

```ts
import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { toolsRunner } from '@h-ai/tools-runner'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

// 先にデータベースと Runner を初期化します。デモはインメモリ SQLite です。
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
value(await runner.init({ nodeId: 'contract-worker' }))

// createService: ツール集合を、投入・照会・キャンセルできるサービスにします。
// 渡しているのは上で初期化した既定の runner インスタンスです。
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: () => ({ tools: [countWords] }),
  enabled: { tools: ['count_words'] }, // カタログにはこのツールだけ
  authorize: ({ context, name }) => // 投入と実行でそれぞれ 1 回確認
    context.scope.tenantId === 'demo' && name === 'count_words',
}))

const scope = { tenantId: 'demo', userId: 'alice' }

// catalog: モデルとページが見るツール一覧です。
// 入力: { scope: { tenantId: 'demo', userId: 'alice' } }
// 出力: { tools: [{ name: 'count_words', description: 'Count the words in a file', inputSchema: { ... } }], groups: [] }
const catalog = value(await service.catalog({ scope }))
process.stdout.write(`catalog: ${catalog.tools.map(tool => tool.name).join(', ')}\n`)
// 実際の表示: catalog: count_words

// submit: 受理直後に queued の受領情報を返します。ツールの完了は待ちません。
// 入力: { name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count' }
// 出力: { receipt: { id: '<64 桁の十六進数>', key: 'contract-1-count' }, status: 'queued', events: [], next: 0 }
const submitted = value(await service.submit({
  name: 'count_words',
  input: { fileId: 'contract-1' },
  idempotencyKey: 'contract-1-count', // ページ再試行はこのキーで同じジョブを取得
}, { scope }))
process.stdout.write(`receipt: ${submitted.receipt.id}\n`)
// 実際の表示: receipt: 8f3a1c...（ここでは省略。実際は 64 桁の十六進数）

// inspect: 受領情報で状態、出力、イベントを読みます。after はイベントカーソルです。
// 入力: submitted.receipt（完全な { id, key }）
// 出力: 同じ構造。投入直後は通常まだ status: 'queued' で、後から succeeded になります。
const current = value(await service.inspect(submitted.receipt, { scope }))
process.stdout.write(`status: ${current.status}\n`)
// 実際の表示: status: queued

// invoke: 投入して終了状態まで待ちます。スクリプトや最初の疎通確認に向きます。
// 入力: { name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count-invoke' }
// 出力: ツール自体の戻り値で、ToolRun ではありません。ここでは { fileId: 'contract-1', words: 128 }
const output = value(await service.invoke({
  name: 'count_words',
  input: { fileId: 'contract-1' },
  idempotencyKey: 'contract-1-count-invoke',
}, { scope }))
process.stdout.write(`output: ${JSON.stringify(output)}\n`)
// 実際の表示: output: {"fileId":"contract-1","words":128}
```

#### 各呼び出しの入力と出力

| 呼び出し | 入力（例） | 成功時の結果（例） |
| --- | --- | --- |
| `createService(options)` | `{ id: 'contract-tools', runner, createTools, enabled: { tools: ['count_words'] }, authorize }` | `ToolService` オブジェクト。表示はせず、以降の `service.xxx()` はこれを使う |
| `catalog(context)` | `{ scope: { tenantId: 'demo', userId: 'alice' } }` | `{ tools: [{ name: 'count_words', description, inputSchema }], groups: [] }` |
| `submit(request, context)` | `{ name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count' }` | `{ receipt: { id, key }, status: 'queued', events: [], next: 0 }`。同じキーは既存ジョブを返す |
| `inspect(receipt, context, options?)` | `{ id, key }`。`options.after` 省略時は 0 | 同じ `ToolRun`。`status` は `queued`/`running`/`succeeded` のいずれかで、`output` は成功後に現れる（ここでは `{ fileId, words }`） |
| `find(idempotencyKey, context)` | `'contract-1-count'` | `submit` と同じ `ToolRun`。なければ成功で `data: undefined` |
| `cancel(receipt, context)` | `{ id, key }` | `ToolRun`。待機中は `cancelled`、実行中はまず `cancelling` |
| `invoke(request, context)` | `submit` と同じ | ツールの戻り値 `{ fileId: 'contract-1', words: 128 }`。失敗時は `HaiResult` エラー |
| `service.close()` | なし | 戻り値なし。ハンドラーを解除するだけで、既存ジョブは削除しない |

#### `submit` はツールを実行しない。`queued` も `submit` が決めるのではない

`submit` が行うのは次の 4 つだけです。

1. ツール名、入力、冪等キーを検証する。
2. 現在の `scope` でカタログを作り、ツールが有効範囲にあることを確認し、投入段階の `authorize` を実行する。
3. 入力を解析し、環境を選ぶ（ステップ 3 では環境なし）。
4. `runner.submit()` を呼び、ジョブを Runner に保存する。

実際のハンドラーは、Runner の**実行ノード**がジョブを取得した後に実行されます。`submit` の呼び出しスタックでは実行されません。`runner.submit()` は挿入した実行記録（同じ冪等キーがあればその記録）を返し、`status` は Runner のテーブルにある状態です。新しいジョブは初期状態 `queued` で挿入されます（`INSERT ... state = 'queued'`）。`submit` はその記録を `ToolRun` に投影するので、worker が取得する前の最初の投入は `queued` を返します。

同じ `idempotencyKey` のジョブが既にある場合、`runner.submit()` はそのジョブの**現在**の状態を返します。必ずしも `queued` ではなく、すでに `succeeded` のこともあります。その場合の `ToolRun` には `output` が入り、イベントページは空です。

`inspect` もツールを実行しません。`receipt` からスコープ、サービス、実行 ID を再確認し、Runner の現在の実行記録とイベントページを読みます。同じ受領情報でも、投入直後は `queued`、取得後は `running`、終了後は `succeeded` になります。状態は常に Runner から来て、サービス側のキャッシュではありません。

シーケンス:

```text
呼び出し側                 tools-runner サービス               Runner
  │ submit(request)              │                              │
  │─────────────────────────────>│ createTools + enabled        │
  │                              │ 入力検証 + authorize         │
  │                              │ runner.submit(submission)    │
  │                              │─────────────────────────────>│ INSERT state='queued'
  │                              │<─────────────────────────────│ execution(status)
  │<── ToolRun(queued) ──────────│                              │
  │                              │                    worker が取得 → running
  │ inspect(receipt)             │                              │
  │─────────────────────────────>│ find + 現在の記録/イベントを読む
  │                              │─────────────────────────────>│ SELECT execution, events
  │<── ToolRun(現在の状態) ──────│<─────────────────────────────│
```

`invoke` は「submit + ポーリング」です。

```text
submit → Runner が queued を書き込み → 40ms ごとに inspect
       → 状態が queued/running/cancelling を抜ける
       → succeeded: output を返す
       → failed/cancelled/timeout: HaiResult エラーを返す
```

3 つの API の役割:

| やりたいこと | API | 返るもの |
| --- | --- | --- |
| 投入直後に受領情報を取り、後で照会する | `submit` | `ToolRun` のスナップショット（通常 `queued`） |
| 今どこまで進んだか見る | `inspect` | `ToolRun` のスナップショット（状態、出力、イベント） |
| 完了まで待ってツール結果を直接取る | `invoke` | ツールの戻り値、またはエラー |

これで日常的に使う 5 つの操作が揃います。

| 目的 | API | 要点 |
| --- | --- | --- |
| ツール一覧 | `catalog` | `enabled` で許可された定義だけ |
| バックグラウンド投入 | `submit` | 受領情報を即返す。同じキーは元のジョブ |
| 状態と結果 | `inspect` | 完全な `receipt`。`after` でイベント続き読み |
| 再読み込み後の復元 | `find` | 冪等キーで検索。なければ成功で `data: undefined` |
| 停止要求 | `cancel` | 待機中は直接、実行中はまず `cancelling` |
| 同期待機 | `invoke` | 投入してポーリング。失敗は `HaiResult` エラー |

サービス作成時に Runner ハンドラーを 1 つ登録するだけで、ジョブ、イベント、保持期間は Runner にあります。`service.close()` はハンドラーを解除するだけで、既存ジョブは削除しません。

<a id="step-4"></a>

## ステップ 4: ファイルは ID で渡し、バイトはホストに置く（`files.read` / `files.publish`）

`count_words` はまだ偽のデータです。実際にはファイルを読む必要があり、バイトをジョブ入力には入れられません。このステップのトポロジー:

```text
実行ノードの handler ── files.read(context, { id }) ──> ホストストレージ（scope で検証）
                     └─ files.publish(context, ...)  ──> ホストストレージ + 参照を返す
```

ファイルのバイトはブラウザー、プロンプト、Runner のジョブ入力を通りません。ツール入力は常に `fileId` だけです。ホストのファイルインターフェースを追加します。

```ts
import type { ToolArtifactAccess } from '@h-ai/tools/server'
import { core } from '@h-ai/core'
import { HaiToolsError } from '@h-ai/tools'

// デモ用のインメモリファイル表。実際は自分のオブジェクトストレージと ACL に置き換えます。
const stored = new Map<string, { id: string, name: string, mediaType: string, data: Uint8Array }>([
  ['contract-1', {
    id: 'contract-1',
    name: 'contract.docx',
    mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data: new Uint8Array([1, 2, 3]),
  }],
])

// files: ホスト認可付きのアクセス。read は実行ノード、publish は成果物保存です。
// どちらも scope/session を自分で確認し、渡された ID だけを信頼しないでください。
const files: ToolArtifactAccess = {
  async read(context, { id }) {
    const file = stored.get(id)
    if (!file || context.scope.tenantId !== 'demo')
      return core.err(HaiToolsError.FORBIDDEN, 'File not found or not yours')
    return core.ok(file)
  },
  async publish(context, input) {
    const id = `artifact-${stored.size + 1}`
    stored.set(id, { id, name: input.name, mediaType: input.mediaType, data: input.data })
    return core.ok({
      id,
      title: input.name,
      kind: input.kind,
      version: 1,
      mediaType: input.mediaType,
    })
  },
}

// ステップ 3 のサービスを「実ファイルを読む」版に書き換えます。
// createTools は信頼済みコンテキストごとにツールを作り、files と現在のスコープを閉じ込めます。
// ツール入力は fileId だけで、バイトは実行ノードが読みます。
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: context => ({
    tools: [tools.define({
      name: 'count_words',
      description: 'Count the words in a file',
      parameters: z.object({ fileId: z.string().min(1) }),
      handler: async ({ fileId }) => {
        const file = await files.read(context, { id: fileId })
        if (!file.success)
          throw new Error('File is not readable')
        // 実際はバイトをパーサーに渡します。ここではバイト長から推定します。
        return { fileId, words: Math.ceil(file.data.data.byteLength / 6) }
      },
    })],
  }),
  enabled: { tools: ['count_words'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'count_words',
}))
```

注意:

- ホストは**現在のスコープ**のファイルだけを返します。入力の `fileId` で ACL を迂回できません。
- 1 ファイルは 50 MiB まで、コンテナー入力の合計は環境の `scratchMiB` でも制限されます。
- 成果物は `publish` でホストに保存し、ツール出力には参照（`id/title/kind/mediaType/version`）だけを入れます。

この 2 つの入力と出力:

| 呼び出し | 入力 | 成功時の結果 |
| --- | --- | --- |
| `files.read(context, { id: 'contract-1' })` | 信頼済み `context`（`scope`、`sessionId`、`signal`）と `id` | `{ id: 'contract-1', name: 'contract.docx', mediaType: '...', data: Uint8Array }`。ファイルがない、またはスコープ外なら `FORBIDDEN` |
| `files.publish(context, { name, mediaType, kind, data })` | 成果物のメタデータとバイト | 参照 `{ id, title, kind, mediaType, version }`。ツールはこの小さなオブジェクトを出力に入れる |

<a id="step-5"></a>

## ステップ 5: 実際の変換を固定イメージで実行する（`createJobTools` + Runner 環境）

docx 解析には Python と LibreOffice が必要です。Codex イメージに任せず、ツール専用の環境を登録します。このステップのトポロジー:

```text
service.invoke("documents_extract")
  → Runner 投入（capacityClass: 'tool'、environmentId: 'docs-offline'）
  → 実行ノードが取得
  → docs-offline コンテナー（能力 documents.extract）
  → 実行ノードの handler が files.read() でバイトを取得し、読み取り専用 /input として渡す
  → コンテナーが { text } を返す → Runner の実行記録
```

```yaml schema=@h-ai/runner:RunnerConfigSchema
# Runner 設定（config/_runner.yml）: 実行ノードと 2 つの環境
nodeId: contract-worker
executor: true
engine: podman
toolCapacity: { cpu: 2, memoryMiB: 2048, pids: 256, scratchMiB: 2048 }
toolMaxRunning: 4
environments:
  - id: codex-internal
    image: sha256:3333333333333333333333333333333333333333333333333333333333333333
    capabilities: []
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 1, memoryMiB: 1024, pids: 256, scratchMiB: 512 }
  - id: docs-offline
    image: sha256:4444444444444444444444444444444444444444444444444444444444444444
    capabilities: [documents.extract]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
```

イメージの仮値は `agent:build` と文書イメージで作ったローカル ID に置き換えます。Codex はモデルゲートウェイに到達する必要があるため、`agent-internal` ネットワークから到達できるようにするか、配備に応じてホスト代理を使ってください。`docs-offline` はオフラインのままにし、ファイルのバイトはホストコールバックが提供します。ステップ 4 の `files` と `runner` を引き継ぎ、`createTools` と `enabled` だけを組み込み文書ツールに変えます。

```ts
// createTools は信頼済みコンテキストごとにツール集合を作り直します。
// 返る RunnerToolSet は次の形です:
// { tools: [{ name: 'documents_extract', ... }, { name: 'documents_generate', ... }],
//   groups: [{ id: 'documents', ... }],
//   environments: { documents: 'docs-offline' } }
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: context => toolsRunner.createJobTools({
    context,
    files,
    runner,
    environments: { documents: 'docs-offline' },
  }),
  enabled: { groups: ['documents'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'documents_extract',
  runTimeoutMs: 120_000, // 変換に最大 2 分
}))

// 一度直接呼び、Runner → コンテナー → ファイル → 結果の経路を確認します。
// 入力: { name: 'documents_extract', input: { fileId: 'contract-1' } }
// 出力: ツールの戻り値 { text: 'Contract body...' }（ToolRun ではない）
const extracted = value(await service.invoke({
  name: 'documents_extract',
  input: { fileId: 'contract-1' },
}, { scope }))
process.stdout.write(JSON.stringify(extracted) + '\n')
// 実際の表示: {"text":"Contract body..."}
```

成功すると `{"text":"Contract body..."}` のような結果になります。この 2 つの入力と出力:

| 呼び出し | 入力 | 成功時の結果 |
| --- | --- | --- |
| `toolsRunner.createJobTools(options)` | `{ context, files, runner, environments: { documents: 'docs-offline' } }` | `RunnerToolSet`。`tools` に `documents_extract` と `documents_generate`、`groups` に `documents`、`environments` に紐づけが入る |
| `service.invoke({ name: 'documents_extract', input: { fileId: 'contract-1' } }, { scope })` | ツール名、ファイル ID、信頼済み scope | `{ text: 'Contract body...' }`。失敗時は `tool-error` イベント付きの `HaiResult` エラー |

このステップで起きていること:

1. `createJobTools` が `documents_extract` 定義を作り、ツール名を `docs-offline` に結び付けます。
2. `submit` 時に環境対応を見つけ、`capacityClass: 'tool'` と `environmentId: 'docs-offline'` で投入します。
3. Runner が `toolCapacity`/`toolMaxRunning` の範囲でジョブを取得し、`docs-offline` コンテナーで固定コマンドを実行します。
4. コンテナーはホストコールバックでバイトを取得し、抽出テキストを返します。結果は Runner の実行記録に保存されます。
5. `documents.extract` 能力の欠落、イメージ不足、`toolCapacity` 超過は、失敗または待機として現れます。Codex 内に依存を入れるよりはるかに原因を特定しやすいです。

`enabled: { groups: ['documents'] }` は「ツールをまとめて選ぶ」ためのものです。`createJobTools` が返す `groups` のグループ名は環境キーそのもので、この例では `documents` 環境だけを結び付けているため、生成されるのも `documents` グループだけです。したがって `groups: ['documents']` は `documents_extract` と `documents_generate` を選びます。`office` や `ocr` も結び付けるとそれぞれ別グループになるので、まとめて有効にするには `groups: ['documents', 'office', 'ocr']` と書きます。グループはツール名の選択であり、認可ではありません。実行可否は `authorize` が決めます。

<a id="step-6"></a>

## ステップ 6: Codex からツールを見えるようにする（MCP broker + ACP）

Codex は Node サービスを直接呼びません。ACP の Agent は **MCP** 経由でツール一覧と実行を受け取ります。そのため agent アプリは次の 3 つを行います。

1. ツールサービスを起動する。
2. サービスカタログと呼び出しを HTTP MCP エンドポイントとして公開する broker を起動する。
3. セッション開始時に、broker の短期バインディングを `mcpServers` として Codex に渡す。

Agent 関連の設定は 2 ファイルです。

```yaml schema=@h-ai/ai:AIConfigSchema
# config/_ai.yml: Codex は文書イメージ、モデル、Runner 環境を使います
llm:
  models:
    - id: coding
      model: your-responses-model
      protocol: responses
      baseUrl: https://models.example.invalid/v1
      apiKey: ${MODEL_API_KEY}
acp:
  agents:
    - id: coder
      name: Codex
      mode: builtin-service
      adapter: codex
      image: sha256:3333333333333333333333333333333333333333333333333333333333333333
      modelIds: [coding]
      defaultModelId: coding
      environmentIds: [codex-internal]
  workspaces:
    - id: contracts
      storage:
        type: volume
        name: contracts
        engine: podman
        image: sha256:3333333333333333333333333333333333333333333333333333333333333333 # agent.image と同じ値
```

`workspaces[].storage.image` は文書ツールのイメージではなく、**Codex Agent のイメージ**です。volume ワークスペースは、このイメージから `/workspace` と `/state` だけをマウントしたコンテナーを起動してボリュームを保持します。`builtin-service` では `acp.agents[].image` と完全に一致し、`engine` も揃っている必要があり、異なるとセッション作成が競合エラーになります。文書ツールのイメージは Runner の `environments[].image`（ここでは `docs-offline` の `sha256:444...`）にあり、混用しないでください。ローカルの `mode: embedded` では `storage: { type: directory, path: ... }` を使い、`image` はありません。

起動時に Runner を AI に注入し、broker と ACP をつなぎます。

```ts
import { ai, AIConfigSchema } from '@h-ai/ai'
import { core } from '@h-ai/core'
import type { RunnerScope } from '@h-ai/runner'

// 1) ステップ 5 の service と files を引き継ぎます。
// 2) broker: カタログと呼び出しを短期トークン付き HTTP MCP エンドポイントにします。
//    service は ToolInvoker（catalog/invoke）を実装しているので、追加の状態は不要です。
const broker = value(ai.tools.createBroker({
  service,
  url: 'http://agent-host:3099/mcp', // Codex コンテナーから到達できるアドレス
}))

// 3) ACP ポリシー: そのターンで許可された現在のスコープとツールだけをバインドします。
//    broker.bind はサービスカタログからツール一覧を作り、使い捨てトークンと解除関数を返します。
//    入力: { scope, sessionId, tools: ['documents_extract'], signal }
//    出力: { servers: [<URL と使い捨て認証ヘッダーを持つ HTTP MCP 定義>], revoke: [Function], signal }
const acpPolicy = {
  allowTools: (_scope: RunnerScope, _agentId: string, toolIds: readonly string[]) =>
    toolIds.every(id => id === 'documents_extract'),
  async bindTools(scope: RunnerScope, sessionId: string, toolIds: readonly string[], signal: AbortSignal) {
    return value(await broker.bind({ scope, sessionId, tools: [...toolIds], signal }))
  },
}

// 4) 同じ runner とポリシーで AI を初期化します。設定は config/_ai.yml のままです。
const config = value(core.config.load('ai', './config/_ai.yml', AIConfigSchema))
value(await ai.init(config, { runner, acpPolicy }))

// 5) ユーザーの一言: Codex は MCP で documents_extract を見て、自分で呼ぶか決めます。
//    tools.allow はそのターンにモデルが使えるツールで、自動実行ではありません。
//    出力: { taskId, output: { text, stopReason }, effectiveOptions: { resolvedMode, environmentId, ... } }
const scoped = ai.acp.scoped(scope)
const answer = value(await scoped.run({
  agentId: 'coder',
  workspaceId: 'contracts',
  prompt: 'documents_extract で contract-1 を読み、リスクを 3 つ挙げて日本語で答えて。',
  tools: { allow: ['documents_extract'] },
}))
process.stdout.write(JSON.stringify(answer) + '\n')
// 実際の表示（一部省略）:
// {"taskId":"...","output":{"text":"リスクは 3 つ: ...","stopReason":"end_turn"},"effectiveOptions":{"resolvedMode":"task","environmentId":"codex-internal",...}}
```

これらの呼び出しの入力と出力:

| 呼び出し | 入力 | 成功時の結果 |
| --- | --- | --- |
| `ai.tools.createBroker({ service, url })` | `ToolService`（`catalog`/`invoke` を実装）と Codex コンテナーから到達できる URL | `BuiltinToolBroker`。`bind`、`handleRequest`、`close` を持つ。表示はしない |
| `ai.init(config, { runner, acpPolicy })` | 読み込んだ `_ai.yml`、同じ Runner、ACP ポリシー | `HaiResult<void>`。AI サブシステムを初期化し、失敗時は `success: false` |
| `ai.acp.scoped(scope)` | 信頼済み `{ tenantId, userId }` | `plan`、`run`、`sessions`、`approvals` などを持つオブジェクト |
| `broker.bind({ scope, sessionId, tools, signal })` | 現在のスコープ、セッション ID、そのターンの許可ツール名、ライフサイクル信号 | `{ servers, revoke, signal? }`。`servers` は ACP に渡す HTTP MCP 定義で、使い捨てトークンを含む |
| `scoped.run({ agentId, workspaceId, prompt, tools: { allow } })` | Agent、ワークスペース、プロンプト、ターンのツール許可リスト | `{ taskId, output: { text, stopReason }, effectiveOptions }`。`taskId` は ACP ターンのタスク ID、`output.text` は Codex の返答 |

シーケンス:

```text
ユーザー → scoped.run()
  → ACP が Codex worker コンテナーを起動または再利用
  → bindTools → broker.bind() → servers（使い捨てトークン）
  → Codex がプロンプトとツール一覧を受け取る
  → Codex が documents_extract を呼ぶと決める
  → MCP HTTP → broker → service.invoke()
  → Runner のツールジョブ → docs-offline コンテナー
  → ツール出力が broker 経由で戻る → Codex が要約を続ける
  → ACP ターン終了 → { taskId, output: { text } }
```

要点:

- `bindTools` が返す `servers` には**使い捨てトークン**が入ります。Codex コンテナーはそのトークンと今回のツール一覧だけを受け取り、Node プロセスには触れません。
- broker はトークン、スコープ、`taskId`、ツール Schema を検証してから `service.invoke()` を実行します。サービスの `authorize` も再度確認します。
- Codex のツール呼び出しは**独立したツールジョブ**を作ります。ACP セッション worker とは別の実行で、worker は親ジョブ、ツールは通常/ツール枠として別々に容量を数えます。
- ユーザーに見えるツール進捗はツールジョブのイベント、Codex の返答は ACP ターンのイベントから来ます。

<a id="step-7"></a>

## ステップ 7: 再読み込み、失敗、複数ノード

- **ページ再読み込み**: `idempotencyKey`（例: `taskId`）と受領情報を保存します。再読み込み後は `find(key, { scope })`、次に `inspect(receipt, { scope }, { after })` で続きを読みます。再投入しないでください。
- **ツールジョブの失敗**: `inspect` が `status: 'failed'` と `failure` を返し、イベントに `code`、`message`、`traceId` 付きの `tool-error` が入ります。Codex は失敗を受け取り、別ツールを試すかユーザーに説明できます。
- **ユーザーのキャンセル**: `cancel(receipt, { scope })`。待機中は `cancelled`、実行中はまず `cancelling`。コンテナーのコマンドは `context.signal` に従います。
- **実行ノードの再起動**: ツールジョブは Runner のリースに従い、`unknown` は元ノードで照合します。ACP セッション worker が失われた場合はセッションも失われるので、ライブ移行は期待できません。
- **複数ノード**: API と実行ノードは同じ RelDB と同じ `environments` を共有します。API ノードは `executor: false` で構いません。ツールジョブは `toolCapacity`/`toolMaxRunning`、Codex worker は `capacity` で制限されます。
- **容量の見積もり**: `docs-offline` は 1 ジョブ 1 コアなので、`toolCapacity.cpu: 2` なら 1 ノードで同時 2 文書ジョブ。`toolMaxRunning: 4` は件数上限で、資源が先に尽きます。

複数ノードのトポロジー:

```text
ブラウザー / ページ
   │
   ├─ API ノード A（executor: false）
   └─ API ノード B（executor: false）
          │  投入 / 照会 / キャンセル
          ▼
      共有 RelDB（executions / events / gate）
          ▲
          │  ジョブを取得
   ┌──────┴───────┐
   │ 実行ノード W1 │  codex-internal + docs-offline
   │ 実行ノード W2 │  同じ environments
   └──────────────┘
```

### ウォームプールは何を温めるのか

`warmPool` が温めるのは**コンテナー**です。ジョブ、ツール結果、ACP セッションではありません。Runner は空のコンテナーを起動して待機させ、一致するジョブが来たときにそのジョブの入力を書き込み、実際のコマンドを実行します。

`runner.registerWarmPool({ key, kind, environmentId, minReady, maxRunning, maxTotal })` はプール定義を登録するだけで、実際にコンテナーを用意するのは実行ノードのポーリングループです。

1. **予約**: `minReady`/`maxRunning`/`maxTotal`/`toolCapacity` から追加可能か判断し、可能なら待機コンテナーを起動（固定の待機プログラム、`/input` と `/output` を割り当て）、`warm_state: 'starting'`。
2. **就緒**: 起動と待機ハンドシェイクの後 `warm_state: 'ready'` になり、就緒数を `minReady` に保つ。
3. **転送**: `kind`、環境、並行キーが一致し、`warmPool: true` で投入されたジョブが取得されると、Runner がそのジョブの `inputs` を書き込み、実際のコマンドを実行させる。ウォーム記録は `transferred` になり、コンテナーはその 1 ジョブだけを処理して回収され、プールが補充される。

制約:

- ツールカテゴリ（`capacityClass: 'tool'`）専用で、`environmentId` と `concurrency` が必須。ジョブ単位の資源は上書きできない。
- プールは `kind + key` ごとに一意。プール登録後、同じ `kind` と並行キーの投入には `warmPool: true` が必要で、なければ `INVALID`。
- ウォームコンテナーは `workspace` を受け付けないため、ワークスペーススナップショットには使えない。環境は `offline` かつ `scratchMiB ≥ 4` が必要。

**tools-runner との関係**: 現在の `toolsRunner.createService` / `createJobTools` は `warmPool` も `concurrency` も公開していないため、このコンテナーツールは毎回コールドスタートです。このリポジトリのウォームプールは主に `@h-ai/ai` の MCP ジョブサービスが使用します（サービスが `pool` を宣言し、投入時に `concurrency` と `warmPool: true` を付けます）。tools-runner の文書ツールもウォームプールを使うには、`ToolServiceOptions` と Runner 投入に `concurrency`/`warmPool` を追加する機能変更が必要で、設定 1 行では有効になりません。

## API 早見表（呼び出し順）

| 層 | API | 一言 |
| --- | --- | --- |
| ツール定義 | `tools.define(...)` | 名前、説明、入力 Schema、ハンドラー |
| ローカル実行 | `tools.createRegistry()` + `registry.execute()` | 同一プロセスで即時実行。純粋な関数向け |
| ファイル | `files.read` / `files.publish` | ホスト認可でバイトを読み、成果物を保存 |
| サービス作成 | `toolsRunner.createService(options)` | カタログ、有効範囲、認可、投入、受領情報 |
| カタログ | `service.catalog(context)` | モデルとページに見えるツール |
| 投入 | `service.submit(request, context)` | `receipt` を即返し、状態は `queued` |
| 照会 | `service.inspect(receipt, context, { after })` | 状態、出力、イベントカーソル |
| 復元 | `service.find(key, context)` | 再読み込みや応答喪失後に冪等キーで取得 |
| キャンセル | `service.cancel(receipt, context)` | 停止要求。即時停止は保証しない |
| 待機 | `service.invoke(request, context)` | 投入して終了状態まで待つ |
| コンテナーツール | `toolsRunner.createJobTools(options)` | 文書/Office/OCR/Web/動画の組み込みツール |
| コンテナー環境 | `runner.environment(id)` / Runner `environments` | イメージ、能力、ネットワーク、資源 |
| ACP | `ai.acp.scoped(scope).run(...)` / `sessions.create` | Codex セッションを開始してプロンプトを送る |

## よくある「止まった」場面

| 症状 | 最初に確認すること |
| --- | --- |
| `catalog` にツールがない | `enabled` に含まれるか、`createTools` が例外を投げていないか、環境キーが欠けていないか（ネットワーク作業は代理も必要） |
| 投入が `FORBIDDEN` | 投入段階の `authorize`、環境の `capabilities`、ファイルの所有 |
| ジョブが `queued` のまま | 環境資源が `toolCapacity` を超えていないか、ノードが executor か、`maxRunning`/`toolMaxRunning` が満杯か |
| `failed` で `tool-error` イベント | `code`/`httpStatus`/`traceId`、コンテナーログ、入力が 50 MiB を超えていないか |
| Codex からツールが見えない | broker が起動しコンテナーから到達できるか、`bindTools` の servers を ACP に渡しているか、`allowTools` が許可しているか |
| ツールが二重投入される | 毎回新しい `idempotencyKey` を使っていないか。業務タスク ID をキーにする |

次は、カタログを自分のワークベンチに接続します。[Tools Runner API リファレンス](../function/tools-runner.ja.md#agent-workbench)に完全な組み立てがあり、[作業イメージ](../../../packages/tools/jobs/README.md)に入出力の例があります。
