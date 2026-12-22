# 検証・デプロイ・更新

[チュートリアル目次](tutorial.ja.md) · [前の章](acp-tools.ja.md)

同じ `order-console` を検証します。注文の登録と監査担当者の権限を確認してから、テスト環境に渡すイメージを作ります。アプリのバージョンとイメージのビルド ID を両方記録しておきます。

<a id="browser-startup"></a>
<a id="浏览器启动检测"></a>

## ブラウザーでの確認とコンパイル

開発プロセスを終了し、プロジェクトのルートで実行します。生成されたブラウザーテストには Google Chrome が必要です。生成テストはテンプレートの動作を確認します。注文機能は個別のテストを用意するか、表の手順で確認します。

```sh
# 契約の型とアプリのコードを確認する。
pnpm typecheck
pnpm lint

# 契約、サービス、フロントエンドの順にコンパイルする。
pnpm build

# テンプレートのテストとブラウザーの回帰テストを実行する。
pnpm test
pnpm test:e2e
```

| シナリオ | 期待結果 |
| --- | --- |
| 担当者が注文を登録して再読み込みする | 金額と注文 ID が変わらない |
| 監査担当者が注文を読み取り、登録も試す | 読み取りは成功し、登録は業務エラー 403 になる |
| 最低バージョンに満たないブラウザーで開く | 独立した更新ページに検出したバージョン、確認できる安定版の公開日、最低バージョン、公式更新リンク、管理対象端末向けの案内が表示される |

<a id="verify-artifact"></a>
<a id="统一命名"></a>
<a id="在自动化中使用本次结果"></a>

## テスト環境向けのイメージを作る

Docker または Podman と対象環境の設定を用意します。`serv` と `web` は一度にビルドできます。並行実行する場合はジョブごとに結果ファイルを分けます。

```sh
# CLI を直接呼び出す。成功すると今回のビルド結果が標準出力に出る。
pnpm exec hai build --target image --json > build-result.json

# マニフェストとアーカイブへのパスをリリース記録に保存する。
# パスを置き換え、対象環境に書き込まずにデプロイ計画を確認する。
pnpm exec hai deploy packages/order-console-serv --env test --artifact-dir /path/to/this-build --plan
```

`build-result.json` の `artifactDir` は今回の成果物ディレクトリで、`manifestPath` はマニフェストへのパスです。イメージの役割、バージョン、プラットフォーム、SHA-256 を確認してから、ディレクトリを `pnpm exec hai deploy` に渡します。初回はすべてのサービスが必要です。ヘルスチェック、ログイン、既存注文と新規注文を確認してから本番への展開を判断します。ロールバック前には旧アプリが現在の DB を読めるか確認します。 [デプロイとロールバックのガイド](../operations/deployment.ja.md) · [ビルドとデプロイ設定](../configuration/delivery.ja.md)

<a id="upgrade"></a>

## 同じアプリを更新する

更新用ブランチに現在のロックファイルと設定を残します。公開済みの更新先を事前検査し、パッケージ、設定、Skills の差分を確認します。

```sh
# 確認済みの正確なバージョンを変数に設定する。このコマンドは調査のみ。
target_version=$(pnpm view @h-ai/cli@latest version)
pnpm exec hai upgrade "$target_version"
```

結果の `releaseComplete`、`releases`、プロジェクト固有の変更を確認します。依存関係と設定の変更には同じ検証手順を適用します。複製したデータでマイグレーション後のログイン、既存注文、監査を確認します。ロールバック条件を満たす場合に備えて、旧イメージとリリース前のバックアップを保管します。 [CLI の事前検査](../function/cli.ja.md)

<a id="native-builds"></a>
<a id="原生和离线条件"></a>

## ネイティブビルドとオフラインの前提

このチュートリアルで生成するのは Web です。モバイルやデスクトップを追加する場合は、プロジェクト生成時に対応するフロントエンドを選び、共有の注文画面を使います。既存プロジェクトには同じバージョンのテンプレートを参考に追加します。Android は SDK と JDK、またはコンテナーが必要です。iOS は macOS と Xcode、デスクトップは対象の Tauri ツールチェーンを使います。

```sh
# 対応ホストを有効にしたプロジェクトでデバッグ版を作り、実機にインストールする。
pnpm build --target app --platform android --runtime auto --debug
# Linux ホストで Linux x64 のデスクトップ版を作る。
pnpm build --target desktop --platform linux --arch x64
```

<a id="原生应用名称"></a>

### ネイティブアプリの表示名

フルスタックのネイティブアプリはサービスパッケージの `config/_core.yml` から表示名を読みます。`HAI_CORE_NAME` で上書きできます。プロジェクトの識別子とバージョンは `package.json` に従います。既存のネイティブプロジェクトでは各プラットフォーム側の表示名も更新します。

<a id="desktop-updates"></a>

### デスクトップアプリの更新

Linux x64 AppImage と Windows x64 NSIS は任意で自動更新機能を使えます。保護された署名キーと HTTPS の更新マニフェストを用意します。隔離した端末で、旧バージョンでの通知、署名、インストール、再起動後のバージョンを確認します。 [デスクトップ更新の設定](../configuration/experience.ja.md)
