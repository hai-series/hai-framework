# アプリを生成して起動する

[チュートリアル目次](tutorial.ja.md) · [次の章](serv.ja.md)

[クイックスタート](README.ja.md)で `order-console` を作成済みなら[アカウントの確認](#first-run-check)へ進みます。`my-app` をそのまま使う場合は、以降のパスとパッケージ名の `order-console` を `my-app` に、`orderConsoleContract` を `myAppContract` に読み替えてください。起動するのは 1 プロジェクトだけです。

新規作成の場合は親ディレクトリで以下を実行します。チームで検証済みのリリースがある場合は `latest` をそのバージョンに置き換えます。

<a id="install-cli"></a>
<a id="run-app"></a>

## Web と API を作成する

```sh
pnpm dlx @h-ai/cli@latest create order-console --type fullstack --frontends web --defaults
cd order-console
pnpm exec hai --version
pnpm dev
```

以降は `pnpm exec hai` でプロジェクトの CLI を呼び出します。`--no-install` を付けた場合はルートで先に `pnpm install` を実行します。

<a id="project-layout"></a>

## 編集するファイルを確認する

| 場所 | このあと追加する内容 |
| --- | --- |
| `packages/order-console-contract/src/` | API のパス、入力、レスポンス |
| `packages/order-console-serv/src/server/` | 注文の保存、認可、監査 |
| `packages/order-console-shared/src/lib/` | 注文画面と共有 API 呼び出し |
| `apps/order-console-web/` | Web ホストと Vite の同一オリジンプロキシ |
| `.env.dev.local` | ローカルの非公開設定と初期パスワード |

<a id="first-run-check"></a>

## 起動を確認する

ターミナルの Web アドレス（既定は `http://127.0.0.1:4173/`）を開き、[管理者での検索と起動確認](README.ja.md#verify-sign-in)を行います。ルートの `.env.dev.local` で初期パスワードを確認します。既存のアカウントは元のパスワードを使います。

| ユーザー名 | パスワード変数 | この演習での操作 |
| --- | --- | --- |
| `admin` | `HAI_ADMIN_DEFAULT_PASSWORD` | 「ユーザー」で下の 2 アカウントを確認します。 |
| `business_operator` | `HAI_BUSINESS_OPERATOR_PASSWORD` | 注文を登録、閲覧します。 |
| `audit_admin` | `HAI_AUDIT_ADMIN_PASSWORD` | 注文と監査記録を閲覧します。 |

注文メニューは権限、API、画面を追加してから表示されます。`Ctrl+C` でサービスを停止します。サーバーコードの変更後は `pnpm dev` で起動し直します。

[次の章でテーブルと注文 API を追加する](serv.ja.md)
