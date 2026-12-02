# AI コンテンツの表示、モデル呼び出し、文書検索

[機能別ガイド](README.ja.md) · [AI の設定](../configuration/ai.ja.md) · [AI API](../function/ai.ja.md)

必要な機能を一つずつ追加して結果を確認します。Markdown はクライアント側で表示できます。会話にはサーバー上のモデル設定が必要です。非公開文書を検索するには分割、埋め込み、保存、認可も必要です。

## まずコンテンツを表示する

Svelte 5 のコンポーネントで `@h-ai/ui` の `MarkdownRenderer` を使います。短い Markdown を読みやすい大きさで表示し、対応するインライン HTML が必要な場合は `allowHtmlTags` を設定します。同じ文書を狭い画面で開き、コードのコピー、ダークテーマの見出しと表を確認します。編集と Mermaid では、同じ内容を使ってプレビューとソースの切り替えも試します。 [UI リファレンス](../function/ui.ja.md#theme-locale-guide)

ローカルで試すには、リポジトリで `pnpm --filter ai-playground dev` を実行して実験画面の導入ガイドを開きます。ストリーム処理、ファイル解析、トークン管理、関数ツール、ローカル MCP はモデル認証情報を用意する前にも試せます。

## モデルを呼び出して出力を検証する

テスト用モデルを設定し、サーバー環境から認証情報を渡して `ai.init()` の結果を確認します。設定に登録した ID はカタログの項目を選び、項目の `model` はプロバイダーに送るモデル名です。 [モデルの設定と選択](../configuration/ai.ja.md#llm)

`ai.llm.generateObject()` に Zod Schema を渡します。既定の `responseFormat: 'json_schema'` は JSON Schema を送信し、名前の既定値は `result` です。一般的な JSON モードだけを提供するゲートウェイでは `'json_object'` を使います。どちらもローカルで検証し、`maxRepairs` の既定値では一度やり直します。

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'
import process from 'node:process'

// AI を初期化してから、設定したモデルで文字列のタイトルを生成して検証する。
const result = await ai.llm.generateObject({
  schema: z.object({ title: z.string() }),
  messages: [{ role: 'user', content: 'リリース確認表のタイトルを作成してください。' }],
  responseFormat: 'json_object',
})
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(`${result.data.title}\n`)
```

選ばれたモデルとタイトルを確認します。無効な認証情報、未登録モデル、キャンセル、タイムアウトも試します。失敗時は追跡 ID を残し、実際の接続はプロバイダーの応答で確認します。

## 履歴、メモリ、文書インデックスを保存する

開発では一時ストアを使えます。プロセスをまたぐ保存には、共有 RelDB とネットワーク VecDB を AI より先に起動するか、アプリの共有ストアを渡します。`objectId` には認証済みユーザーを使い、別インスタンスからの読み取りと、別ユーザーからの拒否を確認します。`ai.memory.scoped({ objectId })` に空白だけの ID を渡すと例外になります。 [AI の保存設定](../configuration/ai.ja.md)

ネイティブメモリはリレーショナルレコードを確定し、その後でベクターを同期します。書き込み成功時点でもインデックスが同期中の場合があります。ストアの復旧後は共有インスタンスが未完了分を再開できます。保存済みレコードと ID で、同期の遅延と書き込み失敗を区別します。Qdrant を共有するアプリには個別の DB と `memory.vectorNamespace` を割り当てます。 [共有 Qdrant](../configuration/ai.ja.md#shared-qdrant)

文書検索では、コレクションと同じ次元の埋め込みモデルを使います。公開テスト文書を導入して版、チャンク、出典、想定した検索結果を確認し、新しい版に差し替えた後も旧版が見えないことを確認します。分割が失敗した場合は入力や設定を直してから埋め込みを作ります。 [Datapipe](../function/datapipe.ja.md) · [ナレッジ API](../function/ai.ja.md#knowledge)

## ツール、音声、エージェントをつなぐ

サーバーが認証した本人と実際の引数でツールを認可します。登録済みの外部 MCP ツールは呼び出しごとに接続を作ります。切断後に書き込みを再試行する前に外部結果を確認します。ACP エージェント用のブローカーは実行ノードに配置し、セッションに許可したツールを割り当てます。 [MCP API](../function/ai.ja.md#mcp) · [ACP ツールのチュートリアル](../getting-started/acp-tools.ja.md)

音声と画像は対応素材を使い、ファイルサイズ、時間上限、キャンセルをプロバイダーで確かめます。A2A には `SendMessage`、`SendStreamingMessage`、`GetTask`、`CancelTask`、`SubscribeToTask` を使い、タスク ID で結果を追います。`ai` を読み込み、SDK メッセージを組み立てて `ai.AgentEvent` で実行イベントにします。 [音声 API](../function/ai.ja.md#audio) · [A2A API](../function/ai.ja.md#a2a)

ACP を使うと、ローカルプロセス（`embedded`）、管理 Podman/Docker コンテナ（`builtin-service`）、リモートのネイティブ HTTP または WebSocket サービス（`custom-service`）に接続できます。対象エージェントのトランスポート、Git のメインブランチ、セッションで使う worktree を設定します。変更の公開にはアプリが認可した操作を使用します。 [ACP ガイド](ai-acp.ja.md)
