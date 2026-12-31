# Agent ワークベンチと 2 台の Docker Worker

[简体中文](README.md) · [English](README.en.md) · [構成図とシーケンス図](README.md#deployment)

この Compose プロジェクトでは、既存の Agent ワークベンチを A（Web）、B（Runner API）、C と D（Worker）に分けて実行します。各 Worker は同時に 1 件の Codex テストタスクを実行できます。

| 接続                               | プロトコルと役割                                                                                                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ブラウザー ↔ A ↔ B                 | スナップショットの取得と操作には同一オリジンの HTTP を使います。A はサービストークンと IAM セッションを付けて B に転送します。B の SSE は A を経由し、ブラウザーは `Last-Event-ID` で受領 ID とイベント番号から再開します。 |
| B および C/D ↔ RelDB               | B はワークベンチと Runner の状態を登録、取得します。Worker は SQL でタスクを取得し、リースを更新してイベントと結果を保存します。B はカーソルから制御イベントを取得します。                                                  |
| C または D ↔ Codex コンテナ        | Worker はターン専用の Rootless Podman タスクコンテナを作成します。ACP を stdio で使い、セッション、プロンプト、ツール、許可、キャンセルを処理します。画面は受信したイベントに対応する操作を表示します。                     |
| Codex → テスト依存サービス・モデル | `docker compose` は `/tmp/hai-podman.sock` の Docker 互換 API でタスク専用の Rootless Podman を操作します。Codex は Worker のプライベートな `hai-acp` ネットワーク内の固定 Responses リレーに接続します。                   |

Redis は本文断片、セッション、レート制限、Qdrant はベクトル、RustFS は S3 ストレージを担当します。これらはワークベンチの共有基盤です。テスト用の PostgreSQL と Redis はタスクごとに起動し、終了時に片付けます。ツール環境を登録すると、ツール画面から A 経由で B にジョブを送信し、Worker が実行します。

本番環境では入口、API、特権 Worker を別ホストに配置します。[複数ホストの運用と復旧](../../../examples/deployment/ha/README.md)を参照してください。

## 起動

cgroup v2、ユーザー名前空間、loop デバイス、ext4 を利用できる Linux Docker ホストを用意します。信頼できる実行ノードで C/D を実行してください。外側の Docker コンテナは、cgroup の委譲とタスク用ディスクのマウントに `privileged` を使います。各 Worker は独立した subuid/subgid 範囲、イメージストア、6 GiB の ext4 スロットを使用します。

リポジトリのルートで Codex イメージをビルドし、両方の Worker 用にエクスポートします。

```bash
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
mkdir -p tmp
podman save --format docker-archive -o "$PWD/tmp/codex-compose.tar" 'sha256:<ビルド出力のダイジェスト>'
cp apps/agent/deploy/compose.env.example .env.agent-compose
chmod 600 .env.agent-compose
```

`HAI_CODEX_IMAGE` に完全な `imageId`、`HAI_CODEX_ARCHIVE` にアーカイブの絶対パスを設定します。`HAI_CODEX_MODEL` にモデル名、`HAI_CODEX_UPSTREAM_URL` に Responses API のベース URL（例は `/v1` まで）、`HAI_CODEX_UPSTREAM_KEY` にリレー用の上流認証情報を設定します。`HAI_RUNNER_API_TOKEN` と `HAI_CODEX_RELAY_TOKEN` はそれぞれ 32 文字以上の別々のランダム値を使用します。管理者パスワードとデータストアの認証情報も設定します。B はユーザーテーブルが空の場合に `admin` を作成します。

```bash
docker compose --env-file .env.agent-compose -f apps/agent/deploy/compose.yaml up -d --build --wait
docker compose --env-file .env.agent-compose -f apps/agent/deploy/compose.yaml ps
```

既定は PostgreSQL です。MySQL は `HAI_AGENT_MYSQL_ROOT_PASSWORD` を設定し、独立したプロジェクトで起動します。

```bash
docker compose -p hai-agent-mysql --env-file .env.agent-compose \
  -f apps/agent/deploy/compose.yaml -f apps/agent/deploy/compose.mysql.yaml up -d --build --wait
```

既定で `http://127.0.0.1:3100` の `HAI_AGENT_ORIGIN` を開き、ログインしてタスクを送ります。本番環境では HTTPS リバースプロキシを使い、ブラウザー向けのオリジンを設定し、SSE の応答バッファリングを無効にします。タスクで使うイメージと依存パッケージは事前に準備します。タスクネットワークからプライベートなモデルリレーに接続できます。起動状況は同じ Compose プロジェクトで `logs web runner-api worker-c worker-d` を実行して確認します。`down` はサービスを停止し、永続ボリュームを保持します。

B は新規 IAM データベースの Redis キャッシュ世代を初期化します。既存の IAM データベースでキャッシュ世代が失われた場合は、オフラインで復旧します。各 Worker は起動時にモデル上流の IPv4 アドレスを解決します。上流のアドレスが変わった場合は C/D を再起動してください。 [IAM キャッシュの復旧](../../../docs/usage/data/iam.ja.md#iam-read-cache-recovery)

同じホストでイメージのインポートとテストを並行実行すると、ディスク I/O が競合することがあります。Compose では通常の Redis コマンドのタイムアウトを 30 秒、Runner のリースを 60 秒に設定します。本文の再生用クライアントは独自に 400 ミリ秒のコマンドタイムアウトを使います。A/B のキャッシュエラーと C/D のリースログを調べてから、[最終受領状態とデータベースのロック待ちを確認してください](../../../docs/usage/data/agent.ja.md#events)。

RelDB はワークベンチ、キュー、リース、制御イベント、最終履歴を保存します。C/D は Redis Streams に本文を追加し、A は SSE と `Last-Event-ID` を転送します。B は二つのカーソルから再開し、完了ターンをバックグラウンドで保存します。断片が期限切れの場合はプレビューを消去し、保存済みの回答が届くと表示します。

Streams は実行世代あたり最大 1,024 件かつ 512 KiB の本文を、最後の書き込みから 1 時間保持します。50 ミリ秒ごとの本文バッチの SQL 書き込みを削減します。Redis のメモリ使用量、AOF I/O、RelDB の保存待ちを監視します。長時間停止した Runner API は Runner の結果保持期間内に復旧します。

## 2 Worker の受け入れ確認

```bash
pnpm --filter agent exec playwright install chromium
pnpm --filter agent test:compose
HAI_AGENT_TEST_DB=mysql pnpm --filter agent test:compose
```

両方の構成でブラウザーと 2 つの Codex CLI を ACP 経由で検証します。各タスクは `hai create` と Docker Compose で PostgreSQL と Redis を使うアプリの統合テストを実行します。SSE の再接続、断片の期限切れ、ページを閉じた後の保存、RelDB の最終回答の再表示を確認します。証拠とスクリーンショットは `tmp/agent-compose-e2e.*` に保存します。
