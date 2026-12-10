# アプリを生成して起動する

[チュートリアル目次](tutorial.ja.md) · [次の章](serv.ja.md)

まず生成直後のプロジェクトを起動し、ログインできることを確認します。注文処理を追加したあとで問題が起きたときも、この章の手順で起動を切り分けられます。

<a id="install-cli"></a>

## CLI を用意する

対応バージョンの Node.js と pnpm を使用します。CLI をインストールしたらバージョンを確認します。チームでは `latest` を確認済みの公開バージョンに置き換えられます。生成される `package.json` にも Node.js と pnpm の要件があります。

```sh
# 公開バージョンを確認して CLI をインストールする。
pnpm view @h-ai/cli@latest version
pnpm add -g @h-ai/cli@latest
hai --version
```

PowerShell では `pnpm.cmd` を使用します。 [動作環境](../overview/environment.ja.md)

<a id="run-app"></a>

## Web アプリと API を生成する

```sh
# フロントエンドは Web のみ生成し、共有契約と独立した API サービスを使う。
hai create order-console --type fullstack --frontends web --defaults
cd order-console

# プロジェクトのルートから起動し、端末に表示される URL を開く。
pnpm dev
```

生成時に `--no-install` を使った場合は、`pnpm dev` の前に `pnpm install` を実行します。開発時は Vite が API リクエストをローカルの Serv に転送します。ポートの競合が報告されたら、同じポートを使っている別の開発プロセスを終了します。

<a id="project-layout"></a>

| 場所 | このあと追加する内容 |
| --- | --- |
| `packages/order-console-contract/src/` | API のパス、入力、レスポンス |
| `packages/order-console-serv/src/server/` | 注文の保存、認可、監査 |
| `packages/order-console-shared/src/lib/` | 注文画面と共有 API 呼び出し |
| `apps/order-console-web/` | Web ホストと Vite の同一オリジンプロキシ |
| `.env.dev.local` | ローカルの非公開設定と初期パスワード |

<a id="first-run-check"></a>

## 起動を確認する

```sh
# 別の端末で HTTP を確認し、続いてブラウザーで画面とログインを確認する。
curl --fail --silent --show-error http://127.0.0.1:3000/health
```

端末に表示された Web の URL を開きます。`admin` と、ルートの `.env.dev.local` にある `HAI_ADMIN_DEFAULT_PASSWORD` でログインします。後の章では同じファイルの `HAI_BUSINESS_OPERATOR_PASSWORD` と `HAI_AUDIT_ADMIN_PASSWORD` も使用します。値はローカルの非公開ファイルに保管します。作成済みのアカウントは元のパスワードを使います。

サイドバーでユーザー管理を開きます。一覧が表示されたらページを再読み込みし、セッションの復元を確認します。接続エラーが出た場合は、先にサービス側の端末とヘルスチェックを確認し、次に Web アプリが正しい API に接続しているか調べます。注文 API もテンプレートのログイン、セッション更新、アプリケーション層の通信暗号化を利用します。

[次の章でテーブルと注文 API を追加する](serv.ja.md)
