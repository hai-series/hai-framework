# アプリの配備と復旧

[リリースと運用](README.ja.md) · [ビルドと配備の設定（中国語）](../configuration/delivery.md)

更新するサービス、配備先の環境、配備後の確認方法を決めます。このページでは操作の順序を説明します。設定項目と既定値は設定マニュアルを参照してください。

<a id="inspect-release-plan"></a>

## 対象とリリース計画を確認する

`hai.json` を設定したアプリのルートで、以下の読み取り専用コマンドを実行します。

```sh
pnpm run deploy --env test --plan
pnpm run deploy --env test --plan --inspect-remote
```

一つ目はローカルの成果物、対象環境、更新・維持するサービスを確認します。`root` はプロジェクトルート、`serviceDir` はサービスのソースと設定の場所です。二つ目は SSH で配備先の直近の成功済みリリースも確認します。`verified` は確認済み、`not-inspected` は未照会、`missing` は基準となるリリースが見つからず、`unavailable` は確認できなかった状態です。

対象環境に合わせてサーバー、認証情報、ポート、HTTPS、依存サービスを用意します。 [環境と秘密情報（中国語）](../configuration/delivery.md#环境和秘密的来源) · [サーバーの要件（中国語）](../configuration/delivery.md#离线交付与服务器条件)

## 配備方式に合う成果物を作る

`compile` はソースのコンパイル、`image` はサービスイメージ、`app` と `desktop` はネイティブパッケージを生成します。`serv` と `web` は Compose のサービスとして配備できます。ルートの `name` と `version`、`hai.json.build` のパスを確認します。

```sh
pnpm build --target image
# Replace this sample path with the artifact directory printed by the build.
ARTIFACT_DIR='.hai/build/docker/example-build-id'
pnpm run deploy --env test --artifact-dir "$ARTIFACT_DIR"
```

二つ目のコマンドは配備先を変更します。先に隔離したテスト環境で実行し、そこでアプリの動作を確認します。

## SSH と HTTPS を準備する

SSH の認証情報、ホスト鍵のフィンガープリント、配備先ディレクトリ、公開ポートを確認します。SSH の秘密鍵は操作端末で管理し、パスワードは非公開環境または非表示入力から渡します。対象設定には変数名を記録します。アーカイブは専用の一時ディレクトリにアップロードし、SHA-256 を検証してから展開します。操作端末では POSIX 用に `mktemp` と `sha256sum` または `shasum`、PowerShell 用に `Get-FileHash` が必要です。Linux の配備先には GNU `realpath` と `mv` が必要です。過去のバンドルは同梱のスクリプトを使います。

ミドルウェアの秘密情報は `.env.<environment>.local` またはシークレット管理サービス、公開設定は `.env.<environment>` に置きます。障害調査の前に配備時の適用順序を確認します。必要であれば対象環境で `HAI_CORE_LOGGING_LEVEL=debug` を設定して配備ログを確認します。 [SSH とミドルウェア（中国語）](../configuration/delivery.md#ssh端口中间件与云服务) · [環境の適用順序（中国語）](../configuration/delivery.md#环境和秘密的来源)

HTTPS は PEM 証明書と秘密鍵を指定するか、Certbot で発行・更新します。初回の HTTPS 有効化や証明書の構成変更には全体リリースを使います。`--yes` は保存済み設定を再利用します。自動発行には規約への同意、公開ドメイン、80 番ポート、認証局への接続が必要です。隔離環境では既存の証明書を用意します。 [HTTPS 設定（中国語）](../configuration/delivery.md#可选https证书)

<a id="deliver-and-verify"></a>

## 全体バンドルまたはサービス単位で配備する

![ビルド、事前確認、ヘルスチェック、実行時設定の流れ](../images/deployment-lifecycle.svg)

```sh
pnpm run deploy --env test --build --bundle-only
pnpm run deploy --env test --build --services web
```

一つ目はローカルに全体の `.tar.gz` バンドルを作ります。配布ディレクトリをまとめてコピーし、Windows では `deploy.ps1`、Linux と macOS では `deploy.sh`、隔離 Linux では `sh deploy-local.sh` を使用します。アーカイブだけをコピーしたときは Linux で展開して `apply.sh` と同じディレクトリにある `APPLY.txt` に従います。

二つ目は成功済みの全体リリースを基準に、対象の `web` を更新します。初回や配備構成の変更には全体リリースを使います。別の種類のデータベースやストレージへ移行する場合は別の配備先を用意してデータ移行を検証します。コンテナ内のホスト名を設定するには、`hai.json` で対応するイメージの `extra_hosts` を更新し、作り直して対象サービスを配備します。`manifest.partial`、`selectedServices`、バージョン、ビルド ID、チェックサム、ポート、維持するサービスを確認します。 [手動アップロード（中国語）](../configuration/delivery.md#只复制归档时手工部署) · [全体と差分の選び方（中国語）](../configuration/delivery.md#全量和增量怎样选择)

成功するとアップロードしたアーカイブと展開用ディレクトリを削除し、リリース設定と結果を保存します。イメージはエンジンが保持します。ヘルス、準備状態、公開バージョン、ログイン、一覧の更新、保存済みデータを確認します。サーバーはローカルのヘルスチェック後に `current` を更新します。HTTP ヘルスを明示的に無効にしたサービスはコンテナの稼働を確認します。操作端末からの確認が失敗しても配備先で成功している場合があります。再試行前に結果、ファイアウォール、DNS、ネットワークを確認します。

![生成した Fullstack アプリの公開ログイン画面](../images/deployment-login-desktop.png)

<a id="manage-containers"></a>

## サーバーでコンテナを管理する

Docker または Podman で配備が成功すると、`apply.sh` が配備ルートに五つのスクリプトを設置します。元の配備アカウントで実行します。各スクリプトは `current` の完全な Compose スナップショットを使い、コンテナストアの識別情報を検証します。

| コマンド | 動作 |
| --- | --- |
| `./start.sh [サービス…]` | ローカルイメージで起動し、欠けたコンテナを復元します。既存のコンテナとボリュームを保持します。同梱サービスの現用ボリュームがなければ起動を中断します。 |
| `./stop.sh [サービス…]` | コンテナを停止し、コンテナとボリュームを保持します。 |
| `./restart.sh [サービス…]` | 既存のコンテナを再起動します。 |
| `./status.sh [サービス…]` | コンテナの稼働、停止、欠落を表示します。 |
| `./logs.sh [--tail N] [-f] [サービス…]` | 既定で各コンテナの末尾 100 行を表示します。`--tail` で行数を変更し、`-f` または `--follow` で追跡します。 |

サービス名を省略すると現在のリリース全体が対象です。起動、停止、再起動はリリースと `.deploy.lock` を共有します。ロック中は実行中の操作を待ちます。状態とログはリリース中も参照できます。事前確認で同名の独自スクリプトが見つかった場合は、別の場所へ移動して再実行します。

```sh
cd /opt/hai/apps/my-app-prod
./status.sh
./logs.sh --tail 50 -f serv
```

パスと `serv` は実際の配備ルートとサービス名に置き換えます。`Ctrl+C` でログの追跡を終了します。

<a id="restart-with-config"></a>

## 実行時設定を変更して再起動する

Serv と SvelteKit SSR は起動時に `<deployment-root>/config/.env.runtime` を `/run/hai/config` の読み取り専用マウントから読みます。先にバックアップし、たとえば `HAI_STORAGE_PUBLICENDPOINT` を変更して `./restart.sh serv`、SvelteKit SSR なら `./restart.sh web` を実行します。ヘルスと対象機能を確認し、失敗したらバックアップを戻して再起動します。恒久変更は配備元の環境にも反映します。

エディターがファイルをアトミックに置き換えても、次の起動で読み込まれます。静的 Web、ミドルウェア固有の環境、ポート、マウント、ゲートウェイの経路や上限は再配備が必要です。Web やミドルウェアだけの更新は現行のアプリ設定を保持します。バックエンドだけの更新はサーバー管理の接続を保持し、残りは新しいバンドルの設定を使います。全体配備は新しいバンドルから既存の管理認証情報を考慮して確定します。各リリースは設定のスナップショットを保持します。 [実行時設定（中国語）](../configuration/runtime.md#部署后重启加载运行配置)

バンドル外部の `README.txt` と内部の `APPLY.txt` にファイル、適用順序、変数名が載っています。バンドルの `.env.runtime` は配備への入力、配備ルートのファイルは現在の実行用、`releases/<ID>/` は履歴です。外部 PostgreSQL のパスワード変更後は配備元の設定を更新してバックエンドを配備します。接続 URL と個別パスワードの競合は解消します。外部と同梱ミドルウェアの切り替えには全体配備を使います。

<a id="recover-a-release"></a>

## 認証情報とボリュームを照合して復旧する

`managed-secrets.env`、`persistent-backends`、データボリュームをまとめてバックアップします。既存のボリュームは台帳のサービス、ボリューム名、バックエンドの種類と一致する必要があります。現用ボリュームや台帳に欠落や競合があるときは、検証済みのバックアップから復元して再試行します。

本番は `remote.runtime` を明示します。Rootless Docker の場合は `remote.dockerMode: rootless` を設定し、配備アカウントの Docker ユーザーサービスを使います。新しいエンジンの導入後に `auto` が別のストアを選んだときは、元のエンジン、アカウント、ストアを戻します。エンジンを変更する場合はデータ移行と検証が必要です。 [配備先のエンジン識別（中国語）](../configuration/delivery.md#目标服务器的引擎身份)

障害時は `result-<deploymentId>.json`、`current`、実際のコンテナ、`remoteRecovery` を確認します。`passed` は旧ポートと経路の正常を確認済み、`failed` は復旧失敗、`unknown` は新しい読み取り専用接続で再確認が必要です。固定ロックファイルはそのまま使います。強制終了や停電では、ロックが解放されても復旧処理が走らない場合があります。

成功済みリリースを戻すには、**現在の CLI** と以前の成果物、その設定から**新しい全体配備 ID** を作ります。`--build` と `--services` は省略し、`current` の更新は配備手順に任せます。ミドルウェアのメジャーバージョンとデータ形式、Schema の互換性を確認し、必要ならバックアップを復元します。送金や通知などの外部作用は別途処理します。Compose は選んだコンテナを置き換えるため短時間停止することがあります。メンテナンス時間を確保し、復旧手順を事前に試します。 [復旧とロールバック（中国語）](../configuration/delivery.md#失败恢复与发布后回滚)
