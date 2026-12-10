# クイックスタート

ログインできる Web アプリを作成して起動します。管理画面にログインし、生成されたプロジェクトで画面、バックエンド、共有 API コントラクトの場所を確認します。

<a id="prerequisites"></a>

## 動作環境

Git、ブラウザー、Node.js `^22.23.4 || ^24.22.1 || ^26.12.1`、pnpm `>=12.11.2` を用意し、npm レジストリにアクセスできることを確認します。Windows PowerShell では以下の `pnpm` を `pnpm.cmd` に置き換えます。 [動作環境](../overview/environment.ja.md)

<a id="create-project"></a>

## プロジェクトを作成して起動する

プロジェクトを作成したいディレクトリで以下のコマンドを実行します。CLI は `my-app` を作成し、依存関係をインストールして、Git を初期化します。この例では Fullstack テンプレートと Web クライアントを選びます。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

`pnpm dev` で Web 開発サーバーと Serv バックエンドが起動します。ローカル環境の既定値では SQLite とインメモリキャッシュを使用します。ターミナルに表示された Web の URL を開きます。

<a id="verify-sign-in"></a>

## ログインを確認する

1. プロジェクト直下の `.env.dev.local` をエディターで開き、`HAI_ADMIN_DEFAULT_PASSWORD` の値を確認します。CLI が生成したパスワードはローカルの非公開ファイルに保存されています。
2. ブラウザーで Web の URL を開き、ユーザー名 `admin` とそのパスワードでログインします。
3. サイドバーでユーザー管理を開き、一覧が表示されることを確認します。ページを再読み込みしてもログイン状態が維持されることを確認します。

API に接続できないと表示された場合は、`pnpm dev` を実行しているターミナルを確認します。Serv の既定のリスニングアドレスは `127.0.0.1:3000` です。別のターミナルでヘルスチェックのエンドポイントを確認できます。

```sh
curl --fail --silent --show-error http://127.0.0.1:3000/health
```

確認が終わったら、`pnpm dev` を実行したターミナルで `Ctrl+C` を押し、開発サーバーを停止します。

<a id="project-layout"></a>

## 生成されたプロジェクトを確認する

| ディレクトリ | 内容 |
| --- | --- |
| `apps/my-app-web/` | Web アプリのエントリーポイントと Serv への開発用プロキシ。 |
| `packages/my-app-contract/` | クライアントとバックエンドで共有する API 定義。 |
| `packages/my-app-serv/` | サービスの起動、ルートの実装、権限の確認。 |
| `packages/my-app-shared/` | 共有画面と型付き API 呼び出し。 |

<a id="注文運用コンソールを作る"></a>
<a id="まず始める"></a>
<a id="同じ注文フローを拡張する"></a>
<a id="next-steps"></a>

## 次のステップ

- 独自の画面や API を追加します。 [画面と API](../development/frontend-backend.ja.md)
- データ、認可、AI を組み合わせたアプリを作ります。 [注文運用コンソールのチュートリアル](tutorial.ja.md)
- 他のテンプレートや CLI オプションを確認します。 [フレームワーク概要](../overview/README.ja.md#application-structure) · [CLI リファレンス](../function/cli.ja.md)
