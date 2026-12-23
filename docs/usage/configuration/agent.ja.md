# Hai Agent 設定

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[最小例](../function/agent.ja.md#quick-start) · [API 一覧](../function/agent.ja.md#api-reference) · [データ構造](../data/agent.ja.md)

[Agent 対応一覧](../development/ai-acp.ja.md#agent-compatibility)

<a id="configuration-entry"></a>

## 設定の入口

`apps/agent` から起動すると Core が `./config/_*.yml` を読み込み、Schema で検証してからモジュールを初期化します。優先順はプロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML です。非公開の値は Git の対象外の環境ファイルかデプロイの Secret に置き、設定を変更したノードを再起動します。例のパスはアプリのディレクトリからの相対パスです。 [環境の読み込み](runtime.ja.md) · [環境変数の全例](../../../apps/agent/.env.example)

| ファイル | アプリの既定値と参照先 |
| --- | --- |
| `_core.yml`、`_kit.yml`、`_iam.yml` | Core はアプリ情報、言語、ログを設定します。Kit は信頼するプロキシ、アクセス、クライアント別の制限を管理し、既定で 60 秒に 360 件です。IAM の登録は既定で無効です。本機での登録には `HAI_IAM_REGISTER_ENABLED=true` を設定します。アプリは Cookie と同一オリジン保護を使い、`kit.transport` は `false` です。 [Kit](kit.ja.md) · [IAM](iam.ja.md) |
| `_db.yml`、`_cache.yml`、`_vecdb.yml`、`_storage.yml` | 開発の既定は SQLite、メモリキャッシュ、LanceDB、ローカルファイルです。本番は PostgreSQL または MySQL と、Redis、Qdrant、S3 を Web ノードと実行ノードで共有します。 [RelDB](reldb.ja.md) · [Cache](cache.ja.md) · [VecDB](vecdb.ja.md) · [Storage](storage.ja.md) |
| `_ai.yml` | 既定は `llm: {}` と `acp: {}` です。モデル、プロトコル、接続先、認証情報、アダプター、Runner 環境を登録します。有効で `environmentIds` のある Agent が画面に表示されます。音声、画像、検索はそれぞれ設定済みシナリオのモデルを使います。 [AI](ai.ja.md) |
| `_runner.yml` | 本機の既定は `nodeId: agent-local`、`executor: true`、`engine: podman`、`environments: []` です。固定したイメージ、機能、ネットワーク、上限を登録します。本番では再起動後も同じ一意のノード ID を使い、Web 専用ノードは `executor: false` にします。 [Runner](runner.ja.md) |
| `_agent.yml` | アプリ独自の設定です。`HAI_AGENT` の JSON または対応する `HAI_AGENT_*` で上書きします。タスクのモデル、権限、セッション設定は [タスク設定](../function/agent.ja.md#task-settings) を参照してください。 |

`apps/agent/.env.dev.local` に `HAI_AGENT_WORKBENCH_TOOLS=false` を設定して再起動すると、成果物の設定を維持したままツールを無効にできます。`HAI_AGENT_WORKBENCH_ENVIRONMENTS='{"documents":"docs-offline"}'` で Runner に登録済みの環境を選びます。JSON は対応表全体を置き換えるため、残したい他の設定も含めてください。

<a id="workspace-settings"></a>

## ワークベンチの設定項目

設定パスのルートは `agent` です。`_agent.yml` ではルート名を省きます。設定 ID は英字、数字、アンダースコア、ピリオド、ハイフンの 1～100 文字です。

| パス | 型と条件 | 既定値 | 用途 |
| --- | --- | --- | --- |
| `agent.tenant` | 設定 ID | `agent` | タスク、添付、記憶、Runner の所有者範囲。変更後は新しいテナントのデータを参照します。 |
| `agent.toolUrl` | 任意の URL | 未設定 | 実行コンテナから到達できる MCP Broker。設定するとタスク設定から有効なツールを参照できます。 |
| `agent.toolPort` | 任意の整数、1024～65535 | 未設定 | Broker の待受ポート。起動には `toolUrl`、`runner.executor`、`workbench.tools` も必要です。 |
| `agent.tools` | 最大 32 個のオブジェクト | `[]` | 手動ツールと Agent が共用する外部 MCP の許可済みマッピング。 |
| `agent.tools[].id` | 必須。1～50 文字で、先頭は英字、以降は英数字、下線、ハイフン | なし | 一覧に表示する `mcp_<id>` の元になります。 |
| `agent.tools[].serviceId` / `.tool` | 必須。登録済み MCP サービス ID / 1～128 文字の元のツール名 | なし | サーバーが外部ツールを呼び出す対象です。 |
| `agent.tools[].description` / `.inputSchema` | 必須。最大 500 文字の説明 / JSON Schema オブジェクト | なし | 一覧に説明を出し、入力を Schema で検証します。 |
| `agent.tools[].fileArguments` | 最大 8 個の文字列 | `[]` | 呼び出し元が所有する非公開リソースの UUID として検証する引数です。 |
| `agent.workbench.artifacts` | 真偽値 | `true` | 成果物画面、成果物へのアクセス、成果物に依存する内蔵ツールを制御します。 |
| `agent.workbench.tools` | 真偽値 | `true` | ツール画面とツールの利用を制御します。 |
| `agent.workbench.selection.groups` / `.tools` / `.exclude` | 設定 ID の配列、各最大 128 件 | `selection` の省略時は `documents,image,audio,web,video,analysis,mcp` | グループと個別ツールを合成した後に除外を適用します。`selection: {}` はすべて無効にします。 |
| `agent.workbench.environments` | `documents/office/ocr/browser/web/preview/video` を登録済み Runner 環境 ID に割り当てるオブジェクト | `{}` | 対応環境のあるコンテナツールを表示します。Office と OCR は `documents`、ブラウザーとプレビューは `web` です。 |
| `agent.workbench.browserProxy` | 最大 2048 文字の URL。対象ジョブは `http://ドット区切りの10進IPv4:ポート`、ルートパス、対応範囲を確認 | 未設定 | 信頼済みホストのプロキシ。ウェブとブラウザーツールには環境と有効なプロキシが必要です。 |
| `agent.skills` | 最大 24 個のオブジェクト | `[]` | 入力欄から選べるスキルです。 |
| `agent.skills[].id` / `.title` / `.content` | 必須。設定 ID、表示名、最大 8000 文字の本文 | なし | ユーザーが選んだスキルをターンに含めます。 |
| `agent.projects` | 最大 30 個のオブジェクト | `[]` | スナップショットとタスクブランチの公開用プロジェクト一覧です。 |
| `agent.projects[].id` / `.title` / `.directory` | 必須。設定 ID、表示名、信頼済み Git ディレクトリ | なし | デプロイでは絶対パスを使い、スナップショット取得には読み取り権限を付与します。 |
| `agent.projects[].revision` / `.remote` | Git ref / 任意の登録済みリモート | `refs/heads/main` / 未設定 | ref からスナップショットを作成します。公開にはリモートと権限が必要です。 |
| `agent.projects[].readers` / `.publishers` | IAM ユーザー名の配列。`readers` は 1 件以上 | `readers` 必須 / `publishers: []` | 読み取り権限のあるユーザーが選択できます。公開者にも読み取り権限が必要です。 |

Web、Runner API、Worker を分ける場合は、各ノードで `HAI_AGENT_RUNNERAPI` を設定します。Web は `{"role":"web","origin":"http://runner-api:3000","token":"<サービストークン>"}`、API は `{"role":"api","token":"<同じサービストークン>"}`、Worker は `{"role":"worker"}` を使います。トークンには 32～256 文字の英数字、アンダースコア、ハイフンを使用します。Worker で `runner.executor` を有効にします。任意の `HAI_AGENT_CONTAINERTESTS` JSON は `agentId` と `environmentId` で管理者用テスト環境を割り当てます。既定では両方の設定を省略し、同一プロセスがワークスペース API を提供します。 [起動設定と構成図](../../../apps/agent/deploy/README.ja.md)

<a id="enable-agent"></a>

## 利用例：リリース確認用の Agent を登録する

先にローカルデータで起動し、サインインします。ログイン、タスク履歴、有効な独立機能を確認できます。最初のターンを送るには、リポジトリのルートでイメージを作成し `imageId` を記録します。コンテナエンジンと、モデルゲートウェイに到達できる専用ネットワークを準備します。 [イメージ作成](../../../packages/ai/models/agents/README.md) · [ワークベンチの起動](../function/agent.ja.md#quick-start)

```bash
pnpm --filter @h-ai/ai agent:build codex-acp
```

両方の `sha256:333…` を同じ固定イメージ ID に置き換えます。`agent-internal` は使用するネットワーク名に変更します。環境 ID `release-agent` が 2 つの設定を結び付けます。

```yaml schema=@h-ai/runner:RunnerConfigSchema
# apps/agent/config/_runner.yml
nodeId: agent-local
executor: true
engine: podman
environments:
  - id: release-agent
    image: sha256:3333333333333333333333333333333333333333333333333333333333333333
    capabilities: []
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 1, memoryMiB: 1024, pids: 256, scratchMiB: 512 }
```

`your-responses-model` と `baseUrl` を実際の Responses モデルと接続先に置き換えます。`MODEL_API_KEY` はノードの非公開の環境に渡します。

```yaml schema=@h-ai/ai:AIConfigSchema
# apps/agent/config/_ai.yml
llm:
  models:
    - id: release-model
      model: your-responses-model
      protocol: responses
      baseUrl: https://models.example.invalid/v1
      apiKey: ${MODEL_API_KEY}
acp:
  agents:
    - id: release-review
      name: リリースレビューアシスタント
      mode: builtin-service
      adapter: codex
      image: sha256:3333333333333333333333333333333333333333333333333333333333333333
      modelIds: [release-model]
      defaultModelId: release-model
      environmentIds: [release-agent]
```

再起動してタスクを作成し、タスク設定で Agent を選択して実行計画をプレビューします。`release-agent` と `release-model` を確認した後、短いメッセージを送って受領情報と回答を確認します。計画、ツール、コマンド、ACP セッション設定は Agent のイベントに応じて表示します。端末ログにはホストの `readTerminal` コールバックが必要です。 [管理対象 ACP の操作](../development/ai-acp.ja.md#managed-acp-interactions)

<a id="enable-workbench"></a>

## 利用例：必要なツールだけを有効にする

`config/_agent.yml` でグループを選び、`environments` に Runner の ID を設定します。先に `documents.extract` を備えたオフラインの `document-tools` 環境を登録します。この例では文書抽出と条件を満たす分析ツールを表示します。

```yaml
workbench:
  artifacts: true
  tools: true
  selection:
    groups: [documents, analysis]
  environments:
    documents: document-tools
```

再起動後にツールの一覧を確認し、許可済みファイルを選んで抽出を実行します。待機中、実行中、完了の状態を追跡できます。`workbench.tools` を `false` にするとツールを停止し、既存の成果物は成果物画面から引き続き参照できます。Agent がツールを使うには Broker、タスク権限、必要な環境も設定します。 [ツールコンテナの設定](tools-runner.ja.md) · [成果物とツール](../function/agent.ja.md#assets-and-tools)

<a id="production"></a>

## 本番環境

- Web ノードと実行ノードで同じビルド、主体の範囲、共有サービス、プロジェクトの基準を使います。実行ノードにはコンテナエンジンと登録済みのリソース容量が必要です。パッチの公開では Git と許可されたブランチへの認証情報も使います。
- TLS リバースプロキシはクライアントの転送ヘッダーを取り除いてから信頼済みの値を設定します。アップロード時はプロキシと Node の本文サイズを確保します。例は `BODY_SIZE_LIMIT=12M` です。
- モデルの認証情報はサーバーか用途を限定したリレーに置き、コンテナには必要な範囲だけ渡します。ウェブ用プロキシはホストが設定し、Agent の入力で変更できません。 [デプロイガイド](../operations/deployment.ja.md)
