# リリース・確認・ロールバック

Deploy を有効にした Fullstack の注文管理コンソールを例にします。コマンドはプロジェクトのルートで実行し、設定済みの隔離環境 `test` を使います。配備先には SSH の認証情報、コンテナ実行環境、ディレクトリ、ポートを準備します。初回リリースの前には DNS、HTTPS、永続データとバックアップも確認します。 [配備先の設定](../configuration/delivery.ja.md)

<a id="inspect-release-plan"></a>

## 対象、成果物、サービスを確認する

ローカルの計画で対象と成果物を確認します。リモートを調べて、前回成功したリリースがあるか確認します。

```sh
# ローカルの設定、対象、選択されたサービスと成果物を確認する。
pnpm run deploy --env test --plan
# SSH で前回成功したリリースを照会する。
pnpm run deploy --env test --plan --inspect-remote
```

`baseline.state` が `verified` なら、`baseline.release` で確認済みのリリースを参照できます。`not-inspected` ならリモートを調べ、`unavailable` なら接続を確認します。初回リリースで `missing` なら全体を配備します。計画の環境が意図した対象であることも確認してください。パスワードとトークンは操作端末の非公開環境か設定済みの秘密情報の保管先から渡し、調査時は項目名を使います。 [環境変数と秘密情報](../configuration/delivery.ja.md#environment)

<a id="deliver-and-verify"></a>

## アプリ全体をリリースする

初回リリースとサービス構成の変更では、全体を配備します。配布方法に応じて次のいずれかを使います。コンテナをビルドできる環境か、既存の成果物が必要です。

```sh
# アプリイメージをビルドし、SSH の配備先を更新する。
pnpm run deploy --env test --build

# パッケージを作る。同梱の README.txt に従い、後からアップロードかオフライン適用を行う。
pnpm run deploy --env test --build --bundle-only

# ビルド済みイメージを使う場合は、パスを実際のビルド出力に置き換える。
pnpm run deploy --env test --artifact-dir .hai/build/docker/example-build-id
```

全体配備パッケージには、既定で `.tar.gz` と補助スクリプトが含まれます。アーカイブだけを Linux に持ち込む場合は、展開後に `APPLY.txt` を読みます。HTTPS の有効化や構成変更は全体配備で行います。既存証明書を用意するか、ドメインと Certbot の実行環境を準備します。 [パッケージと手動配備](../configuration/delivery.ja.md#offline) · [HTTPS の設定](../configuration/delivery.ja.md#certificate)

公開 URL からユーザー操作を試します。テストアカウントでログインし、既存注文の表示と絞り込みを確認してから、ページを再読み込みします。デプロイ ID、URL、アカウントのロール、結果を記録します。画像は生成された Fullstack アプリのログイン画面です。

![配備後の Fullstack アプリのログイン画面](../images/deployment-login-desktop.png)

## 注文画面だけを更新する

全体配備が成功済みで、変更が `web` に限られる場合は差分配備できます。更新するサービスと保持するサービスを確認してから実行します。サービス構成の変更や、同梱ミドルウェアと外部ミドルウェアの切り替えには全体配備を使います。

```sh
# 計画を確認する。web を更新し、serv と既存ミドルウェアを保持する。
pnpm run deploy --env test --plan --inspect-remote --services web
# web を更新して、ログイン、絞り込み、既存注文の表示を再確認する。
pnpm run deploy --env test --build --services web
```

<a id="manage-containers"></a>

## サーバーで現在のリリースを確認する

配備に成功すると、配備先のルートに `start.sh`、`stop.sh`、`restart.sh`、`status.sh`、`logs.sh` が用意されます。配備したユーザーで実行します。各スクリプトは `current` から対象のリリースを特定します。起動、停止、再起動には配備と同じロックを使います。ロック取得済みの操作があれば、その終了を待ちます。

```sh
# 配備先の設定に記載されたディレクトリに置き換える。
cd /opt/hai/apps/order-console-test
./status.sh
# 現在のリリースで使うバックエンドのサービス名を指定する。
./logs.sh --tail 50 serv
```

<a id="restart-with-config"></a>

実行時の設定を変更するときは、配備ルートの `config/.env.runtime` をバックアップします。Serv は編集後に `./restart.sh serv` を実行し、SvelteKit SSR は `./restart.sh web` を使います。再起動後はヘルスチェックと対象機能を確認し、継続して使う設定は元の環境設定にも反映します。失敗した場合はファイルを戻して再起動します。静的 Web の設定、ポート、マウント、プロキシの変更には再配備が必要です。 [実行時設定の反映](../configuration/runtime.ja.md#restart)

<a id="recover-a-release"></a>

## 配備先の状態を確かめてから復旧する

配備先で `result-<デプロイID>.json`、`current`、実際のコンテナを調べます。操作端末の接続が切れた場合や公開 URL の確認が失敗した場合は、再接続して状態を読み取ります。リモートの処理が完了し `current` が更新されていれば、ファイアウォール、DNS、公開パスを確認します。復旧状態が `passed` なら旧バージョンで業務操作を試します。`failed`、`stopped`、または結果が不明なら、ログと結果ファイルを保存して失敗した段階を調べます。

配備先のルートで対象の記録を読みます。

```sh
# CLI の出力にあるデプロイ ID に置き換える。
DEPLOYMENT_ID=example-deployment-id
# 結果には stage、exitCode、recoveryStatus が含まれる。
if [ -f "result-$DEPLOYMENT_ID.json" ]; then
  cat "result-$DEPLOYMENT_ID.json"
fi
# current にはヘルスチェックに成功した最新リリースが入る。
if [ -f current ]; then
  cat current
fi
```

最初のリリースがまだ成功していない場合は、`current` と管理スクリプトが存在しないことがあります。

成功後に切り戻す場合は、対応する旧成果物と設定を用意し、データとスキーマの互換性を確認します。現在の CLI で新しい全体リリースとして配備します。旧成果物を指定し、`--build` と `--services` は付けません。新しいデプロイ ID でヘルスチェックと業務操作を確認します。デプロイツールが復元するのはコンテナと設定です。データベースの移行、送信済みの通知、完了した決済には、それぞれの復旧手順が必要です。データボリューム、認証情報、サーバーのバックエンド台帳は一緒にバックアップします。 [復旧状態と切り戻しの手順](../configuration/delivery.ja.md#rollback)
