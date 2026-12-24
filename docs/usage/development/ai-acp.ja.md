# ACP と Agent ワークスペース

アシスタントにはまず公開済みの取消ルールだけを答えさせます。テナントの資料検索、集計ツール、継続タスクが必要になったら ACP セッションを使い、実行ごとに扱えるファイル、ツール、権限を決めます。通常のモデル呼び出しとルール公開は[モデル・ストリーミング・検索](ai.ja.md)を参照してください。

<a id="managed-submission"></a>

## 後から参照できる対話タスクを送信する

サーバーで RelDB、Runner の順に初期化し、`ai.init(config, { runner })` に Runner を渡します。各段階で `success` を確認します。例の `orders-assistant` と実行環境を先に登録します。API ノードと実行ノードは同じ環境定義と DB を使います。HTTP 専用ノードの Runner では `executor: false` を指定できます。

サーバーに次の関数を置きます。認証済みセッションから `tenantId` と `userId` を受け取り、会話とターンのリクエストキーを保存します。例のエージェントは許可された公開ルールだけを参照します。非公開資料、ツール、プロジェクトを扱う場合は個別にアプリのポリシーを設定します。

```ts
import { ai } from '@h-ai/ai'

export async function submitPolicyReview(
  identity: { tenantId: string, userId: string },
  sessionKey: string,
  turnKey: string,
) {
  const scoped = ai.acp.scoped(identity)
  // 確認済みの利用者で復元可能なセッションを開く。同じ作成を再試行できるよう sessionKey を保存する。
  const opened = await scoped.sessions.create(
    { agentId: 'orders-assistant', execution: { mode: 'auto' } },
    { idempotencyKey: sessionKey },
  )
  if (!opened.success)
    return opened

  const session = opened.data
  // このターンの turnKey を保存する。成功は受理を表し、最終結果はタスクの状態から確認する。
  const accepted = await session.submit({
    prompt: 'Summarize the published order cancellation policy.',
    idempotencyKey: turnKey,
  })
  if (!accepted.success)
    return accepted

  return { success: true, data: { sessionId: session.id, taskId: accepted.data.taskId } } as const
}
```

タスク ID を取得できたら最後に処理したイベント番号を保存し、同じタスクの続きから読みます。受理結果を受け取れなかった場合は、元のセッション ID とターンのキーで探します。`session.id` で業務セッションの ID を取得し、ターン送信前に保存します。次の関数は別の API ノードでも実行できます。

```ts
import { ai } from '@h-ai/ai'

export async function recoverEvents(
  identity: { tenantId: string, userId: string },
  sessionId: string,
  turnKey: string,
  lastSequence: number,
) {
  const scoped = ai.acp.scoped(identity)
  // 元のセッションとターンのキーで探す。成功して data が null ならまだ見つかっていない。
  const receipt = await scoped.tasks.findSubmission(sessionId, turnKey)
  if (!receipt.success || !receipt.data)
    return receipt
  // 処理済みのイベント番号の次から一ページ取得する。
  return scoped.tasks.events(receipt.data.taskId, lastSequence, 50)
}
```

ページを再読み込みして続きを取得します。`scoped.tasks.cancel(taskId)` を呼ぶと停止を要求できます。その後に最終状態と発生済みの業務処理を確認します。停止時はリクエストを終了してから AI、Runner、基盤モジュールの順に閉じます。[ACP セッションとタスク API](../function/ai.ja.md) · [実行状態と保管期間](../function/runner.ja.md)

<a id="agent-workspace"></a>

## 資料、ファイル、ツールへのアクセス範囲を定める

| タスクに必要なこと | 実行方法 |
| --- | --- |
| 同じ公開ルールを複数の担当者に説明する | 共有条件を満たすエージェントとリクエストだけ `shared` を使う |
| 同じ利用者の通常タスクを複数実行する | `user` は利用者と起動設定が一致する Worker を再利用する |
| 作業領域に書き込む、独立したプロジェクトタスクを実行する | `task` は専用 Worker を使い、作業領域とツールを明示的に許可する |
| デプロイ先のルールに任せる | `auto` を使い、`scoped.plan(input)` で実際のモードを確認する |

サーバーの計画プレビューに組み込みます。現在の利用者に許可された作業領域から `workspaceId` を取得し、成功時に実際の計画を表示します。

```ts
import { ai } from '@h-ai/ai'

export function previewPolicyTask(
  identity: { tenantId: string, userId: string },
  workspaceId: string,
) {
  // 本番で使う作業領域とモードで事前確認する。タスクは作成せず、送信時にも認可が必要。
  return ai.acp.scoped(identity).plan({
    agentId: 'orders-assistant',
    workspaceId,
    execution: { mode: 'task' },
  })
}
```

信頼できるサービスで作業領域を登録し、`acpPolicy.allowWorkspace` で利用者を確認します。利用者ごとに別のディレクトリやボリュームを登録し、必要ならセッション別の作業ツリーを作ります。作業ツリーは変更を分けて保存し、プロセスとネットワークは実行環境で分離します。プロジェクトを開く前に ACL を検証し、登録済みの Git スナップショットを取得します。変更は認可済みの公開処理で保存し、リモートへの公開前に利用者が対象と変更内容を確かめます。

手動とエージェントの集計は同じ `toolsRunner.createService()` インスタンスを利用できます。サービスは Runner ジョブと Storage を使い、画面には受理結果と成果物への参照を渡します。呼び出しごとに利用者、タスク、ツール、注文へのアクセスを確認し、認可済みのファイルルートから成果物を配信します。[Agent のファイル・成果物・ツール](../function/agent.ja.md#assets-and-tools) · [Tools Runner API](../function/tools-runner.ja.md)

<a id="managed-acp-interactions"></a>

## 届いたイベントに合わせて操作を表示する

`tasks.events` でツール、計画、許可要求を順に処理します。本文の既定の配信方式を使う場合は、本文の断片も同じイベントページに含まれます。エージェントが公開したスラッシュコマンドや設定を画面に表示します。承認には現在の利用者の `scoped.approvals.respond` を使います。`interactiveElicitation` を有効にした場合、フォームと URL の要求には `scoped.elicitations.respond` で応答します。URL の承諾は開く許可です。外部操作は別の完了イベントで確かめます。端末出力はホストの `acpPolicy.readTerminal` が利用者、セッション、端末 ID に基づいて取得します。

`delivery: "memory"` の場合は元のプロセスへ回答できるときだけ表示し、送信後に機密入力を消去します。配送を確認できない場合は再入力を依頼します。

<a id="resume-response-text"></a>

### 接続が切れた後で本文を復元する

管理 ACP は [Runner のイベント配信](../function/runner.ja.md#event-delivery) を使用します。`external` では本文、思考、計画、ツール、対話通知、成果物参照を同じ順序で配信し、本文は `eventSink` に送り `acpPolicy.publishText` を呼びません。`ready`、セッション、権限、非公開回答、成果物本体、最終結果はフレームワークが管理します。認可した管理タスクの受領記録から `taskId` を取得します。業務ジョブ ID や共有 Worker のスコープだけで利用者を認可しないでください。 [管理 ACP のイベント配信と再開](../function/ai.ja.md#acp-event-storage)

管理タスクの受領 ID を取得したら、Runner の `sequence` を使って永続化されたイベントの続きを読みます。ホストで `acpPolicy.publishText` を設定すると、本文の断片は専用コールバックに届き、実行世代内の独立した `sequence` で並びます。クライアントは受領 ID と実行世代ごとに 2 つのカーソルを記録します。

Hai Agent は Redis Streams から本文を再生します。EventSource の再接続時に `Last-Event-ID` が送られ、サーバーは残っている断片を再送します。`reset` を受け取ったら RelDB に最終応答が保存されるのを待って、表示中の断片を全文で置き換えます。一時的な読み取りエラーでは、表示済みの本文を保持したまま再試行できます。 [ワークスペースの SSE](../function/agent.ja.md#acp-workspace) · [本文の再生例](../function/cache.ja.md#redis-replay)

<a id="managed-tool-display"></a>

### 許可済みツールの結果を表示する

信頼できるホストは `acpPolicy.openToolDisplay` を実装し、認可済みの専用テキストターン内で `publish(tool, content)` を呼び出せます。ツール、ターン、引数を確認してから書き込みを待ち、ツールへ応答します。表示イベントは同じタスクに順番に追加され、ターン終了時に参照を解放します。[ワークスペースの操作と受理結果](../function/agent.ja.md#acp-workspace)

<a id="nested-rootless-podman"></a>

## 許可されたプロジェクト用に専用テストエンジンを用意する

単一ターンの Codex タスク向けに Linux の Rootless Podman ノード、対応する cgroup v2、crun、専用ストレージを用意します。フレームワークのリポジトリルートで専用イメージをビルドします。

```bash
# フレームワークのリポジトリルートで固定レシピをビルドし、返った imageId を登録する。
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
```

API と実行ノードで同じ環境と固定イメージを登録します。`podmanStorageSlots` に独立してマウントした ext4 または XFS を使い、`acpPolicy.allowNestedPodman` でテナント、利用者、エージェント、環境、プロジェクトを限定します。タスクは `task`、登録済みの環境、作業領域の権限を明示します。起動チェック、容量、取消時の後処理、ファイル回収を確認します。`unknown` は元の実行ノードで照合します。[Runner のコンテナ設定](../configuration/runner.ja.md#runner-container) · [イメージとテストの前提](../../../packages/ai/models/agents/README.md)

`podman` バリアントには Docker CLI と Compose プラグインが含まれます。`docker compose` は Unix ソケットでタスク専用の Podman に接続します。受領 ID を先に返す場合は、`request.execution.mode` を `task` にして `sessions.create(request, { singleTurn: true, idempotencyKey })` を呼び出し、ターンの冪等キー付きで `session.submit(request)` を実行します。`tasks.events` と `tasks.get` で受領 ID を追跡します。ターン終了後、親実行がコンテナを解放します。 [2 台の Worker の Compose 構成とデータ通信](../../../apps/agent/deploy/README.ja.md)

<a id="agent-compatibility"></a>

## 選んだ Agent の接続と画面操作を確認する

| 接続先 | 設定 | 公開前に確認すること |
| --- | --- | --- |
| Codex | `adapter: codex` と Responses 対応のモデルエンドポイント | セッション、承認、実際のファイル変更 |
| DeepSeek Harness | `adapter: deepseek-harness`、モデルの能力、Chat ゲートウェイを明示する | セッション再開と承認。共有モードは読み取り専用条件を個別に確認する |
| Goose | `adapter: goose` を管理対象 stdio で使うか、登録済み HTTP/WebSocket に接続する | リモート接続、認証、ツール、再開 |
| その他の ACP v1 Agent | ローカルの `embedded` + `adapter: generic` では提供元の `command` と `args` を指定し、リモートは対応する `custom-service` を選ぶ | 接続時の能力、セッションのライフサイクル、画面に必要なイベント |

イメージ一覧から固定版を選び、隔離されたテストプロジェクトで接続、モデル回答、ツール、承認を個別に試します。画面のイベント再生ではレイアウト、再読み込み、操作の受理を調べます。デプロイするエージェントとモデルで、コマンド通知、フォーム、差分、端末出力、取消を直接確認します。[固定イメージとテスト](../../../packages/ai/models/agents/README.md) · [ネイティブ ACP テスト](../../../packages/ai/tests/ai-acp-native.e2e.test.ts) · [ワークスペースのブラウザーテスト](../../../apps/agent/e2e/acp-interactions.spec.ts)
