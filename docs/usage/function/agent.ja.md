# Hai Agent API リファレンス

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/agent.ja.md) · [データ構造](../data/agent.ja.md)

[Agent 対応一覧](../development/ai-acp.ja.md#agent-compatibility)

Hai Agent は、サインインしたユーザーがタスクを作り、管理対象の Agent とやり取りし、ツールの要求と成果物を確認する SvelteKit のワークベンチです。

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| リポジトリ指定の Node.js、pnpm、ブラウザー | インストール、ビルド、起動、操作 | 常時 | ルートで実行環境と依存先を準備します。 |
| `@h-ai/core`、`@h-ai/reldb`、`@h-ai/cache`、`@h-ai/crypto`、`@h-ai/storage`、`@h-ai/vecdb` | 設定、永続化、キャッシュ、暗号化、ファイル、ベクトル | 常時 | 設定を読んでこの順で初期化し、アプリのテーブルを準備します。 |
| `@h-ai/iam`、`@h-ai/kit`、`@h-ai/ui` | ログイン、ルート保護、ブラウザー UI | 常時 | IAM の初期化後にリクエストを検証します。Svelte はビルド済み UI を使用します。 |
| `@h-ai/runner`、`@h-ai/ai`、`@h-ai/tools`、`@h-ai/tools-runner` | ACP、モデル、ジョブ、ツール、Broker | アプリが初期化します。実タスクには対応する実行環境が必要です。 | Runner とアプリのポリシーを AI に渡し、ツールサービスと必要な Broker を起動します。失敗時は起動を止め、終了は逆順です。 |
| コンテナエンジン、固定イメージ、モデルゲートウェイ、必要に応じて Git | Agent、コンテナツール、プロジェクトの公開 | 機能を有効にする場合 | 実行環境とモデルを準備し、許可済みのプロジェクトとツールを登録します。 [設定](../configuration/agent.ja.md#enable-agent) |

<a id="quick-start"></a>

## クイックスタート

1. リポジトリのルートで依存をインストールし、workspace 依存をビルドしてから開発サーバーを起動します。

   ```bash
   pnpm install --frozen-lockfile
   pnpm exec turbo run build --filter=agent^...
   pnpm --filter agent dev
   ```

2. ターミナルに表示されたアドレスを開きます。本機で登録するには `apps/agent/.env.local` に `HAI_IAM_REGISTER_ENABLED=true` を設定して再起動します。サインインしてタスクを作成し、タスク履歴で確認します。
3. 実際のメッセージを送る前にモデルと Runner の環境を登録します。タスク設定で Agent を選び、実行計画をプレビューしてから保存・送信します。結果パネルでツール、引用、成果物、変更を確認します。 [Agent の登録](../configuration/agent.ja.md#enable-agent)

<a id="api-reference"></a>

## API リファレンス

`/api/workspace` と `/api/media` は検証済みセッションを要求し、書き込みは同一オリジンから行います。成功時は JSON、ファイル、音声を返します。まず `response.ok` を確認し、失敗時は HTTP ステータスと `{ code, traceId?, currentVersion? }` を読みます。401 ではサインインをやり直し、409 は実行中または版の競合を表すことがあります。依存先の `HaiResult` はアプリのサーバーで処理します。サブディレクトリのパスは SvelteKit の `resolve` で構築します。

### ログイン、履歴、タスク設定 `/` と `/api/workspace`

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `GET /`、`POST /?/login`、`POST /?/logout` | サインイン、登録、サインアウト | `username` は 3～100 文字、`password` は 1～128 文字。登録が有効なら `operation=signup`。 | 成功時にリダイレクト。サインアウトを確認できなければ、元のセッションで再試行できます。 | ホームのフォームを操作します。 |
| `GET /api/workspace` | 現在の主体で利用できる設定を取得 | クエリなし。 | `HomeView`。個人設定、Agent、プロジェクト、ツール、スキル、音声の利用可否。 | `fetch(workspaceUrl)` |
| `GET /api/workspace?pane=tasks&query=&archived=0&cursor=…` | 履歴の検索、アーカイブ絞り込み、ページ送り | `query` は最大 400 文字、`archived` は `0` または `1`。`cursor` には前ページの `nextCursor` を渡します。 | `{items,nextCursor?}`、1 ページ最大 100 件。 | タイトルで検索して「さらに読み込む」を選びます。 |
| `POST /api/workspace`、`new`、`rename`、`archive` | 作成、名前変更、アーカイブ、復元 | タスク UUID `id`。名前変更は `title` 1～120 文字、アーカイブは真偽値 `archived`。 | タスク情報。実行中は `busy` の場合があります。 | `{type:'archive',id:taskId,archived:true}` |
| `POST /api/workspace`、`plan`、`settings` | タスク設定のプレビューと保存 | `id` と `settings`。保存時の任意の `carry` は既定 `false`。 | プレビューは実際の方式、理由、モデル、環境。保存はタスクを更新し前のセッションとの紐付けを解除します。 | `{type:'plan',id:taskId,settings}` |

<a id="task-settings"></a>

##### タスク設定の項目

| 項目 | 値と用途 |
| --- | --- |
| `agentId`、`modelId`、`reasoningEffort` | 登録済み Agent、任意のモデルと推論レベル。後 2 つを省略するとバックエンドの既定値を使います。 |
| `mode` | 既定の `auto`、`shared`、`user`、`task`。共有は確認済みの読み取り専用バックエンド向け、個人方式は同じ主体で Worker を再利用できます。プロジェクトや分離が必要な作業には専用方式を使います。実際の方式はプレビューで確認します。 |
| `profile`、`approval` | `read-only/workspace/full-access`、既定は `workspace`。承認は既定の `on-request` または `never`。フルアクセスには管理者の許可と専用方式が必要です。共有は読み取り専用です。 |
| `project`、`tools`、`rules` | 許可済みプロジェクト、最大 12 個の有効ツール、最大 32 個の既存ルール ID。配列の既定は空です。 |
| `output`、`runTimeoutMs` | 既定の `text` または `json`。任意で 1,000～600,000 ミリ秒を指定でき、省略時はフレームワークの制限を使います。 |

#### 利用例：実行環境を確認する

登録したリリースレビュー Agent のタスクを作ります。タスク設定でプレビューし、`release-agent` と `release-model` を確認して保存します。バックエンド変更前に履歴要約の引き継ぎを有効にすると、次のセッションへ要約を渡せます。以前のターンも履歴に残ります。 [設定例](../configuration/agent.ja.md#enable-agent)

<a id="acp-workspace"></a>

### 会話、ACP の操作、受領情報 `/api/workspace`

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `POST /api/workspace`、`send` | ターン送信 | `task` と `turn` は UUID。`text` は 1～24,000 文字、`knowledge/files/skills` は最大 6/8/8 件で既定は空。`memory` の省略時は個人設定に従います。 | `AgentTurn`、受理後は `receipt`。応答が途切れた場合は同じタスクから元の送信を照合します。 | `{type:'send',task:taskId,turn:crypto.randomUUID(),text:'リリースノートを確認'}` |
| `GET /api/workspace?task=…&after=0&offset=0&latest=1` | タスクの再読込とイベントの続き | タスク UUID。`after` は 0～100,000、`offset` は 0～10,000、ともに既定は 0。`latest=1` の場合、最新ターンだけを返します。 | `{task,turns,events}`。実行中イベントは最大 100 件。 | 最後の `sequence` を次回の `after` に使います。 |
| `GET /api/workspace?task=…&stream=1` | 進捗と回答本文を購読します。 | タスク UUID と任意の `checkpoint`。再接続では `Last-Event-ID` を優先します。 | `workspace` は最新のターンと制御イベント、`fragments` は本文の差分を返します。再生できないときは `reset` が届き、保存済みの終端状態を送信すると接続が閉じます。 | `new EventSource(workspaceUrl + '?task=' + taskId + '&stream=1')` |
| `POST /api/workspace`、`approval`、`revoke` | 権限要求への応答とルール取り消し | `approvalId`、`decision=allow-once/allow-session/always-allow/deny`。取り消しはルール ID。 | 決定の受理、または所有者、競合、期限のエラー。 | `{type:'approval',id:approvalId,decision:'allow-once'}` |
| `POST /api/workspace`、`acp-elicitation` | 入力要求に応答 | 要求 `id` と `response.action=accept/decline/cancel`。フォーム受理時は Schema に従う `content`、URL 受理時はアクションのみ。 | 成功は `null`。サーバーで所有者、期限、入力を確認します。 | `{type:'acp-elicitation',id:requestId,response:{action:'decline'}}` |
| `POST /api/workspace`、`acp-config` | ターン間にネイティブ設定を更新 | `task`、設定 `id`、公開済みの文字列・真偽 `value`。編集可能なセッションの推論レベルと速度を更新できます。 | 確定した設定。実行中やセッションが変わった場合は失敗。 | `{type:'acp-config',task:taskId,id:'speed',value:true}`。ID は Agent の通知を使います。 |
| `POST /api/workspace`、`cancel` | 元のターンを停止 | `id` はターンの UUID。 | 停止要求の状態を返し、続けて終了状態を照合します。受領情報待ちは `busy`。 | `{type:'cancel',id:turnId}` |

ブラウザーは GET でスナップショットを取得し、SSE で進行状況を購読します。送信、承認、応答、キャンセルは POST を使います。分離デプロイでは、フロントエンドサービス A がRunner API サービス B の SSE を転送します。B は制御イベントと最終ターンを RelDB から、一時的な本文を Redis Streams から取得します。状態を保持して購読を再作成する際は最後の `checkpoint` を渡せます。EventSource の再接続では `Last-Event-ID` が優先されます。`reset: true` を含む `fragments` イベントを受け取ったら最終応答を待ちます。 [デプロイ構成とシーケンス図](../../../apps/agent/deploy/README.ja.md)

#### 利用例：リリースノートを確認し、次のターンを停止する

1. リリースノートの確認とパッチ作成を依頼します。思考と計画が届いたら展開して確認し、権限要求で「今回のみ許可」を選びます。
2. フォームではタイトルと形式を入力します。HTTPS の要求は全アドレスを表示します。新しいページを開く操作は移動への同意です。完了は Agent が別に通知できます。
3. 結果パネルのツール行を展開し、状態、Diff、ホストが提供した端末出力を確認します。同一呼び出しの更新は同じ行に反映されます。狭い画面ではヘッダーまたは会話のツールボタンでドロワーを開きます。Escape で閉じ、元のボタンにフォーカスが戻ります。
4. ターン終了後、入力欄の「ACP セッション設定」を展開します。公開され編集可能な推論レベルと速度を変更できます。モデルはタスク設定で選択します。スラッシュコマンドを選ぶと入力欄に追加され、編集後に送信するか `Ctrl/⌘ + Enter` を押せます。
5. 受領情報がある場合はタスクの停止を選びます。再読み込み後も元のタスクでキャンセルの完了を確認できます。応答が途切れた場合は元のターンを追跡します。 [受領情報と保存](../data/agent.ja.md#events)

```text
ブラウザーがターン UUID を送信
  → アプリがターンを予約しセッションを関連付け
  → Runner が受理して受領情報を返す
  → ブラウザーが連番で読み取り、要求に応答
  → アプリが最終結果と要約を保存
```

テストでは実際の SvelteKit 画面でサインインしてタスクを作成し、ACP のイベントはフィクスチャで再生します。`pnpm --filter agent test:e2e e2e/acp-interactions.spec.ts` でデスクトップ、暗色、狭い画面の画像を生成できます。モデルと実端末の対応はデプロイ先で確認します。 [ブラウザーテスト](../../../apps/agent/e2e/acp-interactions.spec.ts) · [Agent 対応一覧](../development/ai-acp.ja.md#agent-compatibility)

<a id="assets-and-tools"></a>

### 添付、ナレッジ、成果物、ツール `/api/workspace`

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `GET /api/workspace?pane=…` | リソースまたはルールの取得 | `pane=knowledge/documents/memory/files/artifacts/permissions`。添付、成果物、ナレッジベースと文書は `cursor`、記憶は `query` を使用できます。 | リソースのページ、ナレッジと文書、記憶、またはルール。 | `GET /api/workspace?pane=artifacts` |
| `POST /api/workspace`、multipart `file` | 非公開の添付をアップロード | 空でないファイル、最大 8 MiB、名前は最大 128 文字。 | リソース ID とメタデータ。無効なファイルは `file-type`。 | 入力欄からファイルを選びます。 |
| `POST /api/workspace`、`knowledge-add/index/remove/delete` | 作成、取り込み、文書削除、ナレッジ削除 | コレクションのリソース UUID `id`。作成は `title` 1～120 文字。取り込みは UUID `document`、`title` 1～160 文字、`text` 最大 400,000 文字または添付 `file`。文書削除は `document`。 | リソースの所有者を確認し、Knowledge の結果を返します。 | `{type:'knowledge-remove',id:baseId,document:docId}` |
| `GET /api/workspace?download=…`、`?preview=…` と `POST` `publish` | プロジェクトのパッチを取得、確認、公開 | リソース UUID。公開にはプロジェクト権限と登録済みリモートが必要です。 | ファイル、`title/patch/files/project/partial`、またはタスクブランチ情報。 | 成果物で `workspace.patch` を開き、差分を確認して公開します。 |
| `POST /api/workspace`、`artifact-create/save/rewrite` | 成果物作成、版の保存、書き換え案 | 作成は `title`（1～160 文字）、`kind=markdown/html/table/chart`、任意のリソース UUID `id`。いずれも `content` を使用し、編集可能な本文は最大 1 MiB。保存と書き換えは `id` と整数の `baseVersion`（1～999,999）。書き換えは `selectedText`（1～64,000 文字）と `instruction`（1～4,000 文字）も指定します。 | 文書、`{status:'saved',document}`、または確認用の `{content}`。競合時は下書きを保持できます。 | `{type:'artifact-save',id:artifactId,baseVersion:1,content:'# Release'}` |
| `GET/HEAD /api/workspace?artifact=…`、`?artifactHistory=…`、`?media=…` | 成果物本文、版の履歴、メディア参照 | リソース UUID。`artifact/media` は任意の `version`、省略時は最新版。メディアは `attachment=1` と Range に対応。 | 権限のある文書、履歴、ファイルストリーム。 | `GET /api/workspace?artifact=<UUID>&version=2` |
| `GET /api/workspace?catalog=1`、`?toolRun=…`、`?toolKey=…` と `POST` `tool-run/tool-cancel` | 手動ツールの一覧、実行、停止 | カタログの `name`（最大 64 文字）、引数オブジェクト `input`、呼び出し元で生成する `idempotencyKey`（1～128 文字）、任意のタスク UUID `task`。`toolRun` と停止には受領 ID（最大 2048 文字）を使用します。失われた応答を照合するには元のキーを `toolKey` で渡します。 | カタログ、ジョブ状態、成果物参照、またはエラー。 | ツール画面で選択、入力、実行し、成果物を開きます。 |

`pane=knowledge` で最大 100 件のナレッジベースを取得し、選択後に `pane=documents&query=<ベース UUID>` で文書を最大 40 件取得します。一覧ごとに `nextCursor` を `cursor` として渡します。`knowledgeState` は `initializing`、`ready`、`failed` のいずれかです。状態がない既存のベースも読み取れます。初期化に失敗した場合は同じ ID で `knowledge-add` を再試行できます。文書の読み込みも個別に再試行できます。

#### 利用例：成果物を確認して保存する

成果物で Markdown を作成し、版を保存します。履歴から過去版を下書きとして開き、確認後に保存します。別のタブで新版が確定していたら、編集中の内容を退避し、最新の内容を読み直してから統合します。パッチが途中まで表示される場合は全体をダウンロードします。差分と公開先を確認してからタスクブランチへの公開を確定します。 [データ構造](../data/agent.ja.md#files) · [ツールの設定](../configuration/agent.ja.md#enable-workbench)

<a id="personal-and-audio"></a>

### 個人設定、記憶、音声 `/api/workspace` と `/api/media`

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `POST /api/workspace`、`personal` | 既定値と記憶の保存方針を変更 | `preferences` の `agentId/voice/preference` は空、`mode` は `auto`、`memoryRead` は `false`、`memoryWrite=none/confirm/on-success` は `confirm` が既定です。 | 個人設定を保存し、次の新規タスクに Agent と記憶の既定を反映します。 | 個人設定で保存します。 |
| `POST /api/workspace`、`memory-add/edit/remove/confirm` | 本人の記憶の管理 | 追加・編集の `text` は 1～4,000 文字。編集・削除は項目 `id`、確定は提案 `id` と真偽値 `save`。 | 追加、変更、削除または提案を解決します。 | `{type:'memory-confirm',id:proposalId,save:true}` |
| `POST /api/media` | 書き起こしまたは読み上げ | multipart `audio` は WAV/MP3、最大 8 MiB。JSON の `text` は 1～5,000 文字、任意の `voice` は最大 100 文字。 | 書き起こしは `{text}`、読み上げは WAV。無効な入力やモデル未設定で失敗します。 | 入力欄のマイク、または回答の読み上げを使います。 |

#### 利用例：内容を確認して記憶に保存する

個人設定で保存前の確認を選び、そのターンで記憶を参照します。完了後、記憶画面で候補を確認して保存か破棄を選びます。ASR が有効な場合、書き起こしを入力欄で編集してから送信できます。TTS が有効なら、回答の読み上げを開始し、手動で停止できます。 [モデルとシナリオ](../configuration/ai.ja.md)
