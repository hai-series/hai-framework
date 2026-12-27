# AI と権限付きツールを追加する

[チュートリアル目次](tutorial.ja.md) · [前の章](develop.ja.md)

前に登録した注文について質問します。ツールが注文 ID で金額を調べ、モデルが回答を文章にします。先にモデルを使わずツールと権限を確認し、必要に応じて永続ジョブや ACP を追加します。

<a id="order-tool"></a>

## 注文の照会処理をツールにする

ルートから次のコマンドを実行してモジュールを `order-console-serv` に追加します。`packages/order-console-serv/src/server/order-tool.ts` を作成します。この例では、一つのチームが注文一覧を共有します。

```sh
# Tools をインストールしてサーバー側で読み取りツールを登録する。
pnpm exec hai add tools -C packages/order-console-serv
```

```ts
import type { ServSession } from '@h-ai/serv'
import { core, HaiCommonError } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { tools } from '@h-ai/tools'
import { z } from 'zod'

export const orderAmount = tools.define({
  name: 'order_amount',
  description: 'Look up the amount of a single order in fen (1/100 of a yuan)',
  parameters: z.object({
    id: z.uuid(),
  }).strict(),
  resultHandler: async ({ id }) => {
    // モデルには注文 ID と金額を渡す。顧客名は結果に含めない。
    const order = await reldb.sql.get<{ amountCents: number }>(
      'SELECT amount_cents AS "amountCents" FROM orders WHERE id = ?',
      [id],
    )
    if (!order.success)
      return order
    return order.data === null
      ? core.err(HaiCommonError.NOT_FOUND)
      : core.ok({ id, amountCents: order.data.amountCents })
  },
})

export function createOrderToolRegistry(session: ServSession) {
  // アプリが認証したセッションを使う。モデルの入力に主体や権限を含めない。
  const registry = tools.createRegistry({
    authorize: ({ toolName }) => toolName === 'order_amount'
      && core.auth.matchPermission('orders:read', session.permissions),
  })
  const registered = registry.register(orderAmount)
  return registered.success
    ? core.ok(registry)
    : registered
}
```

認可済みのハンドラーか結合テストで次の処理を呼び、注文画面にある UUID を指定します。`orders:read` がないセッションでは権限エラーになります。未ログインのリクエストは HTTP 境界で拒否します。

```ts
// 認証済みの session はサーバーのコンテキスト、orderId は登録済み注文の ID。
const registered = createOrderToolRegistry(session)
if (!registered.success)
  return registered
return registered.data.execute('order_amount', { id: orderId })
```

<a id="order-chat"></a>

## モデルから同じツールを呼び出す

この例ではツール呼び出しに対応したリモートのテストモデルを使います。プロジェクトのルートで AI を追加します。次の POSIX シェルの例では、任意の CUDA ダウンロードを省きます。

```sh
# API パッケージに AI を追加し、このインストールでは任意の CUDA を省く。
ONNXRUNTIME_NODE_INSTALL_CUDA=skip pnpm exec hai add ai -C packages/order-console-serv
```

API パッケージの `config/_ai.yml` に利用可能な `llm.model` と `llm.baseUrl` を設定します。`HAI_AI_LLM_APIKEY` はルートの `.env.dev.local` に入れます。モジュールの追加で準備されるのは依存関係と設定です。API パッケージの `src/server/infrastructure/runtime.ts` にモジュールを接続します。

`@h-ai/ai` から `ai` と `AIConfigSchema` をインポートし、`core.init` の `configSchemas` に `ai: AIConfigSchema` を加えます。`core.module.createRuntime` の配列で、RelDB の初期化後、HTTP サーバーの起動前に次の項目を追加します。ランタイムが初期化の結果と終了順序を管理します。

```ts
{
  name: 'ai',
  // Core が読み込んで検証したサーバー設定を使う。
  start: () => ai.init(AIConfigSchema.parse(core.config.getOrThrow('ai'))),
  close: () => ai.close(),
},
```

`packages/order-console-serv/src/server/order-chat.ts` に次の関数を置きます。最初の呼び出しで注文ツールを必須にし、二回目でツールの結果を説明します。API は回答の文字列だけを返し、画面にはプレーンテキストで表示します。

```ts
import type { ServSession } from '@h-ai/serv'
import { ai } from '@h-ai/ai'
import { core, HaiCommonError } from '@h-ai/core'
import { createOrderToolRegistry } from './order-tool.js'

export async function answerOrderQuestion(session: ServSession, question: string) {
  const registered = createOrderToolRegistry(session)
  if (!registered.success)
    return registered

  const modelTools = ai.tools.adapt(registered.data)
  const messages = [
    { role: 'system' as const, content: 'Use the tool for order amounts. Never guess a missing amount.' },
    { role: 'user' as const, content: question },
  ]
  const answer = await ai.llm.chat({
    messages,
    tools: modelTools.getDefinitions(),
    tool_choice: {
      type: 'function',
      function: { name: 'order_amount' },
    },
  })
  if (!answer.success)
    return answer
  const reply = answer.data.choices[0]?.message
  // 照会がなければ処理を続けず、業務エラーを返す。
  if (!reply?.tool_calls?.length)
    return core.err(HaiCommonError.INTERNAL_ERROR)

  // 実行時にもう一度認可し、ツールの結果を二回目のモデル呼び出しに渡す。
  const output = await modelTools.executeAll(reply.tool_calls)
  if (!output.success)
    return output
  const explained = await ai.llm.chat({
    messages: [
      ...messages,
      reply,
      ...output.data,
    ],
  })
  if (!explained.success)
    return explained
  const text = explained.data.choices[0]?.message.content?.trim()
  return text
    ? core.ok({ answer: text })
    : core.err(HaiCommonError.INTERNAL_ERROR)
}
```

`orders-contract.ts` の `ordersContract` に `ask` を追加します。`POST /orders/ask` を使い、入力は `z.object({ question: z.string().trim().min(1).max(400) })`、出力は `apiContract.haiResultSchema(z.object({ answer: z.string() }))` とします。`orders-procedures.ts` で `answerOrderQuestion` をインポートし、`.build()` の直前に次の処理を加えます。

```ts
// orders:read の確認を通ったセッションだけに応答する。
.route('ask')
.permission('orders:read')
.handle(({ input, context }) => answerOrderQuestion(context.session, input.question))
```

アプリを再起動し、テスト画面から初期化済みの `managementApi.orders.ask({ question })` を呼びます。注文を読めるアカウントで「注文 <注文詳細の完全な UUID> の金額は？」と尋ね、ツールがデータベースの 1250 分（12.50 元）を返したことを確認します。注文が見つからない場合はツールエラーになり、権限のないアカウントは API で 403 を受け取ります。リクエスト ID に対応する記録か結合テストで、ツールが実際に呼ばれたことを確認します。 [AI のモデル設定](../configuration/ai.ja.md) · [モデルツール API](../function/ai.ja.md#model-tools)

<a id="order-agent"></a>

## 必要に応じて永続ジョブや ACP を追加する

時間がかかるエクスポートや添付の分析は Runner のタスクにできます。Tools Runner でツールを登録し、受理の情報を保存します。`scope` は認証から取得し、送信時と実行時に権限を確認します。パラメーターには注文 ID や認可済みの添付 ID を使います。再読み込みした後も、利用者が自分のタスクだけ照会できるようにします。

独立した ACP エージェントでアシスタントを動かす場合は、`ai.tools.createBroker({ service, url })` で認可済みのツールサービスを MCP で公開します。ACP ポリシーで各ターンの主体とツールの許可リストを設定し、ターンの終了時に取り消します。エージェントには `order_amount` だけが見えること、返る情報が金額に限られること、失効したバインディングを再利用できないことを確認します。 [永続ツールサービス](../function/tools-runner.ja.md#quick-start) · [ACP の接続](../development/ai-acp.ja.md)

[次の章でコンソールをテスト環境に引き渡す](build.ja.md)
