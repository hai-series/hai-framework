# 動作環境

Hai アプリをローカルで動かすには、開発ツールとブラウザーが必要です。ブラウザーの自動テスト、コンテナのビルド、ネイティブアプリのパッケージングには、それぞれのツールチェーンを用意します。

<a id="開発環境を準備する"></a>
<a id="development-tools"></a>

## 開発コマンドを実行する

Git、Node、pnpm と、アクセスできる npm レジストリを用意します。現在のリポジトリと Fullstack テンプレートの Node 対応範囲は `^22.23.4 || ^24.22.1 || ^26.12.1` です。必要なバージョンは、使うプロジェクトの `engines` と `packageManager` で確認します。PowerShell では `pnpm.cmd` を使います。

```sh
# 出力をプロジェクトの engines と packageManager と照合する。
node --version
pnpm --version
git --version

# CLI のバージョンを固定する前に公開バージョンを調べる。
pnpm view @h-ai/cli@latest version
```

プロジェクトの作成後、ルートディレクトリで `pnpm exec hai --version` を実行すると、そのプロジェクトが使う CLI のバージョンを確認できます。 [クイックスタート](../getting-started/README.ja.md)

<a id="browser-tests"></a>

## ブラウザテストを実行する

プロジェクトの Playwright 設定に合わせてブラウザと依存サービスを用意します。データベース、キャッシュ、LDAP などを起動するテストでは、専用のポートとデータを使います。

```sh
# 依存のインストール後、Chromium を使う設定ならプロジェクトのルートで実行する。
pnpm exec playwright install chromium
# テンプレートのスクリプトがアプリを起動し、設定済みのテストを実行する。
pnpm run test:e2e
```

<a id="container-deployment"></a>

## コンテナをビルドして配備する

ビルド機では Docker または Podman を起動します。Windows では Linux コンテナを使います。配備先の Linux には `--pull never` 対応の Compose、ディレクトリへのアクセス権、ポート、ファイルロック、システムツールが必要です。オフラインの配備先では、アーカイブからイメージを読み込んで実行します。 [サーバーとオフラインの要件](../configuration/delivery.ja.md#offline)

<a id="native-tools"></a>

## ネイティブのインストーラーを作る

Android には SDK、JDK、署名設定が必要です。iOS には macOS、Xcode、署名が必要です。デスクトップ版には対象 OS 向けの Rust、Tauri ツールチェーン、システム依存が必要です。`cap:sync` はネイティブプロジェクトのウェブ資産を更新します。デバイス権限、プッシュ通知、セキュアストレージは新しいパッケージをインストールして確認します。 [ネイティブ配布の設定](../configuration/delivery.ja.md)
