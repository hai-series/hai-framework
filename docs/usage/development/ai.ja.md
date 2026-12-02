# モデル・ストリーミング・検索

注文運用コンソールに二つの小さな機能を加えます。まずモデルに対応担当を提案させ、次に「未払い注文はいつ取り消せるか」を出典付きで回答します。モデルは提案を返し、注文サービスが注文を変更するか判断します。

<a id="configure-model"></a>

## 担当の候補を決まった形式で受け取る

サーバーの AI 設定にモデルと秘密の資格情報を登録し、初期化後に関数を呼び出します。顧客の氏名や住所を除いて問題を要約し、`summary` として渡します。例は AI を初期化した Node.js サーバー用です。`zod` を直接読み込む場合は依存関係に追加します。

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'

const Triage = z.object({ team: z.enum(['shipping', 'billing', 'support']) })

export function suggestTeam(summary: string) {
  // 匿名化した要約を渡す。成功時の data.team はスキーマ検証済みの候補。
  return ai.llm.generateObject({
    schema: Triage,
    messages: [
      { role: 'system', content: 'Suggest a queue for this order issue.' },
      { role: 'user', content: summary },
    ],
  })
}
```

呼び出し側は `success` を確認し、`data.team` を利用者に提示して確認を取ります。既定は `json_schema` です。汎用 JSON をサポートするゲートウェイでは `responseFormat: 'json_object'` を選べます。どちらもローカルでスキーマを検証します。[モデルとプロトコルの設定](../configuration/ai.ja.md) · [モデル API](../function/ai.ja.md)

<a id="streaming"></a>

## 回答を逐次表示し、中止できるようにする

HTTP または業務リクエストから `AbortSignal` を渡し、`append` をサーバーのストリーミング応答につなぎます。例では固定の質問を使います。実際のアプリでは、モデルに渡す内容へのアクセスを先に確認します。

```ts
import { ai } from '@h-ai/ai'

export async function streamExplanation(
  signal: AbortSignal,
  append: (delta: string) => void,
) {
  // ホストの中止シグナルをモデルに渡す。反復中のエラーは呼び出し側で扱う。
  for await (const chunk of ai.llm.chatStream({
    messages: [{ role: 'user', content: 'What does a pending order mean?' }],
    signal,
  })) {
    // 役割、使用量、終了理由だけのチャンクもある。本文があるときだけ渡す。
    const delta = chunk.choices[0]?.delta?.content
    if (delta)
      append(delta)
  }
}
```

ストリームの反復中に例外が発生することがあります。中止と上流障害を区別し、受信済みの本文を残して結果を画面に示します。ブラウザーでは `MarkdownRenderer` を使えます。通常の回答では HTML タグを無効のままにします。短い回答が逐次届くか、停止ボタンでサーバーのシグナルが中止されるか、上流が途中で失敗した場合も確認します。[表示と編集のコンポーネント](../function/ui.ja.md)

<a id="policy-retrieval"></a>

## 対応ルールを公開し、出典付きで回答する

1. Embedding と対応する VecDB を設定します。必要な関係データベースとベクトルストアを AI より先に初期化します。コレクションの次元数は Embedding モデルに合わせます。
2. `ai.knowledge.setup({ collection })` でコレクションを用意し、`ai.knowledge.ingest({ collection, documentId, content })` で本文を公開します。アプリ側の文書 ID、タイトル、版と関連付けます。各 `success` と取り込み結果を確認します。新しい版が公開されるまで検索では公開済みの版を使います。
3. HTTP ルートでは IAM セッションとアプリの ACL でコレクションを特定してから、次の関数を呼びます。担当者は自分のテナントが公開したルールを参照できます。

```ts
import { ai } from '@h-ai/ai'

export async function askPolicy(authorizedCollection: string, question: string) {
  // アプリが許可したコレクション内で検索する。成功すると answer と citations を返す。
  return ai.knowledge.ask(question, { collection: authorizedCollection, topK: 4 })
}
```

公開エンドポイントにも別の権限が必要です。担当者が承認した Markdown を渡し、認可済みのサーバーでテナント設定から `collection` を特定します。

```ts
import { ai } from '@h-ai/ai'

export async function publishPolicy(collection: string, approvedMarkdown: string) {
  // Embedding モデルの次元数に合うコレクションを準備する。失敗時は本文を保存しない。
  const ready = await ai.knowledge.setup({ collection })
  if (!ready.success)
    return ready

  // 同じ文書 ID で版を公開する。この取込では分割とベクトル化を行い、実体抽出を省く。
  return ai.knowledge.ingest({
    collection,
    documentId: 'cancellation-policy',
    title: 'Order cancellation policy',
    content: approvedMarkdown,
    enableEntityExtraction: false,
  })
}
```

成功時は `data.answer` と `data.citations` を表示します。出典が見つからない場合は根拠不足を伝え、原文を確認できるようにします。版の差替え、公開取消、該当なし、別テナントからの検索を確認します。

必要に応じてツール、MCP、音声、A2A を追加します。ツールの呼び出しごとに業務サービスが権限を確認します。継続的に作業領域を使うエージェントには[ACP と Agent ワークスペース](ai-acp.ja.md)を参照してください。[知識・記憶・音声 API](../function/ai.ja.md) · [AI Playground の実行例](../../../apps/ai-playground/README.md)
