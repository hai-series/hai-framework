# @h-ai/deploy データ構造

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.ja.md)

[最小例](../function/deploy.ja.md#quick-start) · [API 一覧](../function/deploy.ja.md#api-reference) · [設定](../configuration/deploy.ja.md)

ビルド機は `buildId` でエクスポートしたイメージのバッチを識別します。パッケージの作成時には、選んだ環境用の `deploymentId` を発行します。ターゲットはこの ID をステップログ、結果、リリースディレクトリの名前に使います。同じ `buildId` から複数のパッケージを作成できます。配布前はビルド ID で成果物を検査し、実行や回復の確認にはデプロイ ID を使います。

<a id="files"></a>
<a id="ファイルと成果物"></a>

## ファイルと実行記録

Deploy が所有する SQL テーブルとキャッシュキーはどちらも 0 件です。アプリのデータは各ミドルウェアのボリュームや外部サービスが保持します。Vercel とクラウドのプロビジョナーは各プラットフォームでリソースを管理します。Deploy は照会に使うリソース識別子を返します。

| 場所 | 書き込み元と用途 | 読み取りと保持 |
| --- | --- | --- |
| プロジェクトの環境ディレクトリ | プロジェクトの管理者とデプロイウィザードが接続先やアプリの変数を保存 | CLI と SDK がモード別に読み取る。共有ファイルと非公開ファイルは管理者が管理 |
| `~/.hai/credentials.yml` | `deploy.credentials` が操作端末の認証情報を保存 | CLI または `deploy.credentials.load()` を呼んだプロセスが読み取る。ローカルの利用者が管理し、自動失効は行われない |
| `.hai/build/docker/build-<プロジェクト>-image-<buildId>/` | CLI がビルドでイメージ tar と `manifest.json` を公開 | Deploy が選んだバッチを読み取る。`.hai/build/docker/latest` の 1 行は最新のバッチディレクトリ名。例は `build-orders-image-20261130-093015-a1b2c3-1.2.3` |
| `.hai/cache/images/` | パッケージを作る端末が、エンジン、イメージ内容の ID、参照をキーにミドルウェアの tar とダイジェストをキャッシュ | 再利用前にハッシュを検査。作成中のプロセスがないときに削除でき、必要に応じて再エクスポート |
| 非公開の配布ディレクトリ | `.tar.gz` または `.tar`、転送スクリプト、説明書を作成 | 操作端末またはターゲットが読み取る。配布と確認の完了まで非公開で管理 |
| `<root>/` | ターゲットスクリプトが実行記録、実行時設定、永続的な関連付けを保存 | `<root>` は `<remote.baseDir>/<projectName>`。例は `/opt/hai/apps/orders-test`。運用担当者が照会、バックアップ、整理に利用 |

<a id="environment-records"></a>

### 環境ファイルとローカルの認証情報

| 記録 | 形式と例 | 読み書きの規則 |
| --- | --- | --- |
| `.env.<mode>` | dotenv。例は `.env.test` の `HAI_DB_HOST=db.intranet.example` | 明示的なデプロイモードの共有設定。空でも可。`targetValues` はここに直接書いたキーと値のみを含む |
| `.env.<mode>.local` | 非公開の dotenv。例は `.env.test.local` の `HAI_DEPLOY_PROVIDER_SSH_HOST=staging.example.com` | モード専用の非公開上書き値や認証情報を保存。非公開ファイルの書き込み時に Git の除外規則を整える |
| `~/.hai/credentials.yml` | スカラー値の YAML マッピング。例は `HAI_DEPLOY_PROVIDER_SSH_USERNAME: deploy` | `deploy.credentials.saveAll()` は文字列値と `HAI_DEPLOY_*` のキーを受け付ける。読み込み時はプロセスにない値だけを補う |
| `DeploymentEnvironment` | `environment`（正規化したモード）、`envDir`（絶対パス）、`values`（統合された変数）、`targetValues`（モードの共有ファイルの変数） | `deploy.loadDeploymentEnvironment()` が返す。秘密値を含む場合がある。`values` に選択した `HAI_DEPLOY_ENVIRONMENT` を設定し、Core の環境が未指定ならモードから求める |

環境を保存する際は、置換内容と復元用のコピーを先に用意します。後続の書き込みに失敗した場合は、置換済みファイルと権限を逆順で復元し、この処理で新規に作成したファイルを削除します。並行変更や復元エラーで完全に戻せなければ、エラーの `ext.rollbackIncomplete` が `true` になります。必要に応じて非公開の復元コピーと Git の除外規則を残します。ディレクトリの状態を確認してから、環境を読み直して操作します。 [環境の読み込みと保存](../function/deploy.ja.md#environments)

<a id="example-data"></a>
<a id="artifact-manifest"></a>
<a id="配布するファイル群を照合"></a>

### ビルドマニフェストとレシート

`DeploymentArtifact` はイメージバッチの `manifest.json` です。アプリバージョンはプロジェクトルートの `package.json.version` から取得します。CLI はビルド時刻、ランダムな文字列、アプリバージョンからビルド ID を生成します。

| フィールド | 型、既定値、例 | 用途 |
| --- | --- | --- |
| `version` | 固定値 `5` | マニフェスト形式 |
| `primaryService` | `serv` または `web`、必須 | メインのアプリロール。サイト単体なら `web`、バックエンドとサイトの両方がある場合は `serv` |
| `appVersion`、`buildId` | セマンティックバージョン（最大 80 文字）とバッチ ID（最大 128 文字）、どちらも必須 | アプリバージョンと今回のビルドを識別 |
| `source.commit`、`source.dirty` | 任意の `source` 内のコミット SHA または `unknown`、および真偽値または `null` | ビルド開始時に観測した Git の状態。`null` は作業ツリーがクリーンか判定できなかった場合 |
| `partial`、`hasWeb` | 真偽値、既定値はいずれも `false` | 部分ビルドか、全体構成に Web が存在するか。部分ビルドでも全体構成を保持 |
| `webBasePath` | 必須の文字列。例は `/orders`、サイトルートなら空文字列 | Web ビルドのパス接頭辞。末尾のスラッシュは不可。空でない場合は Web ロールが必要 |
| `servContainerPort`、`webContainerPort` | 任意の整数、1–65535 | 全体構成の明示的なポート。部分ビルドにも保持 |
| `images[].name`、`images[].file` | `serv` または `web` と `<ロール>-<appVersion>.tar` | 1 件以上、各ロールは最大 1 件。完全なバッチには全ロールのイメージが必要 |
| `images[].imageRef`、`images[].sha256` | バージョン付き参照と 64 桁の小文字の 16 進数 | アーカイブ内のイメージ参照と tar の SHA-256。`latest` タグは不可 |
| `images[].platform`、`images[].containerPort` | 任意の `OS/アーキテクチャ`（例 `linux/amd64`）と任意の整数ポート 1–65535 | エンジンが報告したプラットフォームとコンテナポート |

以下は `orders` のバックエンド単体のビルドです。ハッシュは形式の例です。配布時には、Deploy が同じディレクトリの `serv-1.2.3.tar` の SHA-256 を再計算します。

```json schema=@h-ai/deploy:DeploymentArtifactSchema
{
  "version": 5,
  "primaryService": "serv",
  "appVersion": "1.2.3",
  "buildId": "20261130-093015-a1b2c3-1.2.3",
  "partial": false,
  "hasWeb": false,
  "webBasePath": "",
  "images": [
    {
      "name": "serv",
      "file": "serv-1.2.3.tar",
      "imageRef": "localhost/hai-orders-serv:20261130-093015-a1b2c3-1.2.3",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "platform": "linux/amd64",
      "containerPort": 3000
    }
  ]
}
```

`hai build --target image --json` が成功すると、`BuildReceipt` を 1 行の JSON として出力します。`schemaVersion: 1` はレシート形式のバージョンです。`artifactDir` はバッチの絶対パス、`manifestPath` はその下の `manifest.json` の絶対パス、`manifest` は上記マニフェスト全体です。自動化の呼び出し元はレシートを保存し、期待するプロジェクトルート、ロール、プラットフォームを使ってパス、マニフェスト、イメージ内容を照合します。 [レシートの確認 API](../function/deploy.ja.md#programmatic-release-verification)

<a id="deployment-bundle"></a>

### 非公開のデプロイパッケージ

オフライン配布用のディレクトリには、アーカイブ、`deploy.sh`、`deploy.ps1`、`deploy-local.sh`、`deploy-target.json`、`read-target.awk`、`README.txt` が入ります。`deploy-target.json` はホスト、ユーザー、対象ディレクトリなどの転送に必要な情報を保持します。パスワード認証では `HAI_DEPLOY_PROVIDER_SSH_PASSWORD` などの環境変数名を記録します。アーカイブ内の `APPLY.txt` にはターゲットで手動適用する方法も含まれます。

| アーカイブ内のパスまたはフィールド | 内容と用途 |
| --- | --- |
| `manifest.json` の `bundleFormat`、`deploymentId` | 形式は固定値 `2`。リリース ID は `YYYYMMDD-HHmmss-<16 進数 6 桁>`。例は `20261130-094510-d4e5f6` |
| `manifest.json` の `deploymentTarget` | `projectName`、`directory`、`runtime`、`dockerMode`、`hostAddress`、`hostPort`、`publicUrl`。SSH 設定がある場合は `host`、`port`、`username` も保持 |
| `manifest.json` の `selectedServices`、`partial`、`images`、`metadata` | 選択したロールやサービス、配布範囲、同梱するアプリイメージ、レイアウト、ヘルスチェック、依存関係、プロキシ、関連付けなどの実行時メタデータ |
| `apply.sh`、`.hai/SHA256SUMS` | ターゲット側のスクリプトと、`images/serv-1.2.3.tar` などの同梱ファイルの SHA-256。段階実行 API は呼び出し元が保存したアーカイブ全体のハッシュも確認 |
| `config/.env.runtime`、`.hai/middleware-runtime.env` | アプリ環境のリリース入力と、ミドルウェア固有の環境。どちらも秘密値を含む場合がある |
| `.hai/compose.json` と `.hai/` 内のその他のファイル | 選択したサービスの Compose 定義と、必要に応じて生成したプロキシ、TLS、リクエストポリシー、認証情報の候補、実行時ローダー |
| `images/` | 選んだアプリ、ゲートウェイ、依存イメージのアーカイブ。ターゲットのエンジンがインポート |

<a id="remote-records"></a>
<a id="展開が進んだ段階を確認"></a>

### ターゲットのリリースと進捗

| `<root>` 以下のパス | 内容と書き込み時点 | 保持と参照 |
| --- | --- | --- |
| `incoming/` | アップロードしたアーカイブと展開内容。転送ごとに専用のサブディレクトリを使用 | 成功後に該当の転送分を削除。失敗や状態不明の場合は診断に使える |
| `.deploy.lock` | 配備、回復、管理スクリプトによる起動・停止・再起動で取得するファイルロック | 同じファイルを維持し、並行するプロセスが別々にロックすることを防ぐ |
| `releases/<deploymentId>/` | Compose スナップショット、管理スクリプト `.hai/manage.sh`、実行時設定、メタデータ、回復用ファイル。部分更新時は未選択サービスの定義を統合 | リリースとともに保持。イメージ本体はエンジンに保存。過去のディレクトリを削除する前にマウントと回復参照を確認 |
| `current` | ターゲットのローカル検査に成功した最新デプロイの ID を 1 行で保存 | コミット時にアトミックに置換。部分更新、回復、管理スクリプトが参照するリリースを示す |
| `start.sh`、`stop.sh`、`restart.sh`、`status.sh`、`logs.sh` | ターゲットのヘルスチェックに成功した後、`apply.sh` がインストールする実行用スクリプト | 配備に使ったアカウントで実行。たとえば `./status.sh serv` は現在のリリースの Serv コンテナの状態を表示する |
| `config/.env.runtime` | アプリが使用中の実行環境 | 適用時にリリース入力と調整して更新。失敗時に旧ファイルを復元できる |
| `managed-secrets.env`、`persistent-backends` | 管理対象の長期認証情報と、対象ユーザー、エンジンストレージ、バックエンド系統、データボリュームの関連付け | 複数のリリース間で保持。サービスの削除や自動回復でも永続的な関連付けを維持。データボリュームと一緒にバックアップ |
| `steps-<deploymentId>.jsonl`、`result-<deploymentId>.json` | 追記する進捗と、アトミックに公開する最終結果 | デプロイ ID で参照。`diagnostics-<deploymentId>.log` はコンテナの出力を含む場合があるため、非公開ログとして扱う |

例えば `steps-20261130-094510-d4e5f6.jsonl` の以下の行は、`health` が 2 秒で成功したことを示します。各行が 1 つの JSON オブジェクトです。`status` は `passed` または `failed`、`durationSeconds` はそのステップの所要秒数です。

```json
{"stage":"health","status":"passed","durationSeconds":2}
```

<a id="terminal-result"></a>
<a id="展開全体の最終結果"></a>

### ターゲットスクリプトの最終記録

`result-20261130-094510-d4e5f6.json` の `deploymentId` はファイル名と一致します。`stage` は最後の段階で、`preflight`、`credentials`、`recover`、`images`、`configuration`、`dependencies`、`start`、`https`、`health`、`complete` のいずれかです。`exitCode` は 0–255 の整数、`durationSeconds` は処理全体の所要秒数です。

| `recoveryStatus` | 意味 |
| --- | --- |
| `not-needed` | 回復は不要だった |
| `passed` | 以前のサービスの復元とローカルの HTTP 検査に成功 |
| `failed` | 回復に失敗。結果の状態は診断ログで確認 |
| `stopped` | 成功済みのリリースがなく、失敗後に変更したサービスを停止。データボリュームは保持 |

```json
{
  "deploymentId": "20261130-094510-d4e5f6",
  "stage": "complete",
  "exitCode": 0,
  "durationSeconds": 42,
  "recoveryStatus": "not-needed"
}
```

例はサーバー上でのローカル検査の完了を示します。外部の呼び出し元は、実際のクライアントネットワークから登録済みの入口を確認します。アプリデータのバックアップと復元はミドルウェアの運用担当者が行います。 [リリースと回復の手順](../function/deploy.ja.md#programmatic-release-verification)

<a id="api-records"></a>

## API 応答と確認記録

<a id="scan-plan-records"></a>

### スキャン結果と計画

| 記録とフィールド | 内容と用途 |
| --- | --- |
| `ScanResult` | `appName` はルートパッケージ名。`appDir` と `envDir` は読み取った場所。`isSvelteKit`、`adapterInstalled`、`nodeAdapterInstalled` でビルド条件を確認。`haiModules`、`requiredServices`、`serviceBackends`、`middlewares` は依存関係と選択済みバックエンド |
| `MiddlewareRequirement` | `service`、`backend`、`source`、`configName`、`configPath`、`envPrefix`、`config`。例えば `postgresql` を使う `db` の変数は `HAI_DB` から始まる。`config` は秘密値を含む場合がある |
| 計画の `projectName`、`root`、`serviceDir`、`environment`、`target` | 例の対象名は `orders-test`。`root` はプロジェクトルート、`serviceDir` はサービスの設定と依存関係のディレクトリ。`target` はプロバイダーと該当するホスト、ディレクトリ、エンジン、公開入口を示す |
| 計画の `artifact`、`selected`、`retained` | Docker 成果物のパス、バージョン、ビルド ID、イメージ参照と検査済みのハッシュ。選択したサービスと維持するサービスの一覧 |
| 計画の `containers`、`composeManagedServices`、`logicalVolumes`、`middleware` | 予定する実行オブジェクト、論理ボリューム、ミドルウェアの処理 |
| 計画の `configuration`、`baseline`、`recovery` | 設定ファイルのパスと変数名。`baseline.state` は `not-inspected`、`verified`、`missing`、`unavailable` のいずれか。回復情報には成功済みの基準点とボリュームの保持範囲を含む |

次は `orders` のテスト環境向け Docker 計画の一部です。`artifact.verified` はローカル成果物を検査済み、`baseline.state` はリモートが未確認であることを示します。

```json
{
  "projectName": "orders-test",
  "environment": "test",
  "artifact": {
    "buildId": "20261130-093015-a1b2c3-1.2.3",
    "verified": true
  },
  "selected": [
    "serv"
  ],
  "retained": [],
  "baseline": {
    "required": false,
    "state": "not-inspected"
  }
}
```

<a id="deployment-results"></a>

### デプロイとプロビジョニングの結果

`DeployResult.deploymentId` はパッケージまたはプラットフォームが発行します。`url` はアプリの入口で、パッケージ作成のみの場合は空です。`envVarsSet` は設定した環境変数名を保持します。Docker では `provider` がターゲット種別、`bundlePath` がローカルアーカイブの場所を示し、パッケージ作成時には `instructions` が付きます。

| 状態 | 呼び出し元が確認できること |
| --- | --- |
| `ready` | Docker ターゲットのローカル検査と設定済みの公開検査に成功、または Vercel が準備完了を報告。Docker の `healthCheck` は `passed` または `container-only`。後者は公開 HTTP の検査対象がなく、コンテナを検査したことを示す |
| `packaged` | 引き渡し可能なパッケージを生成済み。`healthCheck` は `skipped` |
| `building` | Vercel は受理済みで、ポーリング終了時に準備完了を確認できていない。プラットフォームの ID で確認を続ける |

`DeployResult` の型は `error` も許容します。現在の配布処理では、終端エラーを `HaiResult.success: false` で返します。クラウドミドルウェアの `ProvisionResult` は `serviceType`、`provisionerName`、`resourceStatus`（`created` または `reused`）、`resourceInfo`、`envVars` を含みます。例えば Neon の結果は `db`、`neon`、`created` を記録します。接続用の変数値は認証情報として扱います。

次はパッケージ作成のみの結果の一部です。`bundlePath` のあるディレクトリと `deploymentId` をターゲットの運用者に引き渡します。

```json
{
  "deploymentId": "20261130-094510-d4e5f6",
  "url": "",
  "status": "packaged",
  "provider": "docker-ssh",
  "healthCheck": "skipped",
  "envVarsSet": [],
  "bundlePath": "/workspace/orders/.hai/orders-test-1.2.3/orders-test-1.2.3.tar"
}
```

<a id="execution-state"></a>
<a id="切断後に確認できる状態"></a>

### 切断と回復の記録

`DeployCommandState.reason` は `timeout`、`aborted`、`output`、`input`、`spawn`、`exit`、`configuration` です。`localTermination` はローカルのプロセスツリーが終了した（`confirmed`）、状態不明（`unknown`）、未起動（`not-started`）のいずれかです。SSH が切れた直後、`remoteExecution` は通常 `unknown` です。同じ ID の完全な終端結果を読めると、`finished` と `remoteExitCode`、`remoteStage`、`remoteRecovery` が得られます。

```json
{
  "reason": "timeout",
  "localTermination": "confirmed",
  "remoteExecution": "unknown",
  "deploymentId": "20261130-094510-d4e5f6",
  "resultFile": "/opt/hai/apps/orders-test/result-20261130-094510-d4e5f6.json"
}
```

例では操作端末のプロセスは終了しましたが、ターゲットのスクリプトは動き続けている可能性があります。`resultFile` が指す同じ ID の終端結果を確認します。`DeployRecoveryInfo` には、失敗した `stage`、`projectName`、任意の `platformProjectId`、各リソースのサービスタイプ、プロビジョナー、識別子、`created`、`reused`、`unknown` のいずれかも記録されます。失敗後のリソース確認と保持に使います。

<a id="verification-result"></a>

### 独立した検証結果

`verifyDeployment()` は指定した ID の `DeployReleaseVerificationResult` を返します。終端レシートにはターゲットスクリプトの最終記録と同じフィールドを使用します。

| `status` | フィールドと意味 |
| --- | --- |
| `pending_verify` | `deploymentId`。実行中のリリースを確認する証拠が不足。同じ ID で照会を続ける |
| `failed` | `deploymentId`、`receipt`。例えば初回デプロイに失敗し、成功済みの基準点がない状態で終端結果を確認できた |
| `succeeded` | `deploymentId`、`receipt`、`proof`。公開ヘルスチェック、現在のリリース、今回の実行イメージの同一性を確認済み |
| `restored` | `deploymentId`、`receipt`、`proof`。今回の変更は失敗し、前のリリースが実行中であることを確認済み |

更新が失敗して以前のリリースが復元された例では、外側の `deploymentId` が `20261130-094510-d4e5f6`、`proof.deploymentId` が稼働中の `20261130-090000-112233` になります。`proof.runtime` は実際のエンジンです。`proof.images` はロールごとに `reference`、`imageId`、`archiveSha256` を記録します。`imageId` はイメージ設定内容の SHA-256、`archiveSha256` はローカルイメージアーカイブ全体の SHA-256 です。呼び出し元は信頼できる入力と確認結果を保存します。 [段階的な実行と確認](../function/deploy.ja.md#programmatic-release-verification)
