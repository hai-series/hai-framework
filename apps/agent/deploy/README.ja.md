# Agent ワークベンチと 2 台の Docker Worker

[简体中文](README.md) · [English](README.en.md) · [構成図とシーケンス図](README.md#deployment)

この Compose プロジェクトでは、既存の Agent ワークベンチを A（Web）、B（Runner API）、C と D（Worker）に分けて実行します。各 Worker は同時に 1 件の Codex テストタスクを実行できます。

| 接続                               | プロトコルと役割                                                                                                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ブラウザー ↔ A ↔ B                 | スナップショットの取得と操作には同一オリジンの HTTP を使います。A はサービストークンと IAM セッションを付けて B に転送します。B の SSE は A を経由し、ブラウザーは `Last-Event-ID` で受領 ID とイベント番号から再開します。 |
| B および C/D ↔ PostgreSQL          | B はワークベンチと Runner の状態を登録、取得します。Worker は SQL でタスクを取得し、リースを更新してイベントと結果を保存します。B は実行中の購読ごとにカーソル以降のイベントを取得します。                                  |
| C または D ↔ Codex コンテナ        | Worker はターン専用の Rootless Podman タスクコンテナを作成します。ACP を stdio で使い、セッション、プロンプト、ツール、許可、キャンセルを処理します。画面は受信したイベントに対応する操作を表示します。                     |
| Codex → テスト依存サービス・モデル | `docker compose` は `/tmp/hai-podman.sock` の Docker 互換 API でタスク専用の Rootless Podman を操作します。Codex は Worker のプライベートな `hai-acp` ネットワーク内の固定 Responses リレーに接続します。                   |

Redis はセッションとレート制限、Qdrant はベクトル、RustFS は S3 ストレージを担当します。これらはワークベンチの共有基盤です。テスト用の PostgreSQL と Redis はタスクごとに起動し、終了時に片付けます。ツール環境を登録すると、ツール画面から A 経由で B にジョブを送信し、Worker が実行します。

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

既定で `http://127.0.0.1:3100` の `HAI_AGENT_ORIGIN` を開き、ログインしてタスクを送ります。本番環境では HTTPS リバースプロキシを使い、ブラウザー向けのオリジンを設定し、SSE の応答バッファリングを無効にします。タスクで使うイメージと依存パッケージは事前に準備します。タスクネットワークからプライベートなモデルリレーに接続できます。起動状況は同じ Compose プロジェクトで `logs web runner-api worker-c worker-d` を実行して確認します。`down` はサービスを停止し、永続ボリュームを保持します。

B は新規 IAM データベースの Redis キャッシュ世代を初期化します。既存の IAM データベースでキャッシュ世代が失われた場合は、オフラインで復旧します。各 Worker は起動時にモデル上流の IPv4 アドレスを解決します。上流のアドレスが変わった場合は C/D を再起動してください。 [IAM キャッシュの復旧](../../../docs/usage/data/iam.ja.md#iam-read-cache-recovery)

同じホストでイメージのインポートとテストを並行実行すると、ディスク I/O が競合することがあります。Compose では Redis コマンドのタイムアウトを 30 秒、Runner のリースを 60 秒に設定します。A/B のキャッシュログ、C/D のリースログ、PostgreSQL の最終受領状態を確認できます。

## 2 台の Worker を検証

```bash
pnpm --filter agent exec playwright install chromium
pnpm --filter agent test:compose
```

テストは実際のワークベンチにログインし、2 つのブラウザータブで SSE を確認します。実際の Codex CLI が ACP 経由で `hai create` を実行し、Docker Compose 上の PostgreSQL と Redis で統合テストを実行します。アプリのビルド、起動、データの読み書きも確認します。モデルフィクスチャは再現可能なツール呼び出しを返します。C/D が成功した受領 ID を各 1 件所有し、親実行が終端状態になったことを確認します。スクリーンショット、受領 ID、ログは表示された `tmp/agent-compose-e2e.*` に保存し、テスト用の Compose プロジェクトとコンテナはテスト終了時に片付けます。
