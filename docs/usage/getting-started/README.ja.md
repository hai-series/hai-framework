# クイックスタート

管理者としてログインし、「ユーザー」で自分のアカウントを検索します。その検索が画面から API、データベースまでどう届くかを追ってみましょう。既定の SQLite とメモリキャッシュを使うので、パソコン 1 台で試せます。

[简体中文](README.md) · [English](README.en.md)

<a id="prerequisites"></a>

## 1. 開発環境を確認する

ターミナルを開き、以下のコマンドでバージョンを確認します。ブラウザーと npm レジストリへの接続も必要です。Windows PowerShell では `pnpm.cmd` と `curl.exe` を使います。

```sh
node --version
pnpm --version
git --version
```

Node.js は `^22.23.4 || ^24.22.1 || ^26.12.1` のいずれか、pnpm は 12.11.2 以上を使います。例えば Node.js 24 系なら 24.22.1 以上が必要です。[動作環境とバージョン選択](../overview/environment.ja.md#development-tools)

<a id="create-project"></a>

## 2. プロジェクトを作り、2 つのサーバーを起動する

プロジェクトを置く親ディレクトリで実行します。続けて注文管理のチュートリアルに進む場合は、2 か所の `my-app` を `order-console` に置き換えます。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

`dlx` で CLI を一時的に実行します。`fullstack` はクライアント、API サーバー、共通の API 定義を同じプロジェクトにまとめます。`--frontends web` で Web クライアントだけを選び、`--defaults` で既定の設定を使います。CLI が依存関係をインストールし、Git を初期化します。

プロジェクト直下で `pnpm dev` を実行すると、API 定義と翻訳をコンパイルしてから 2 つのサーバーを並行して起動します。ターミナルを開いたまま、両方の起動を待ちます。

| 確認先 | 期待する結果 |
| --- | --- |
| [Web アプリ](http://127.0.0.1:4173/) | Vite がログイン画面を表示します。ターミナルに出た Web の URL を使います。 |
| [Serv のヘルスチェック](http://127.0.0.1:3000/health) | API サーバーが `{"status":"ok"}` を返します。 |

<a id="verify-sign-in"></a>

## 3. ログインして自分のアカウントを検索する

1. ルートの `.env.dev.local` をエディターで開き、`HAI_ADMIN_DEFAULT_PASSWORD` の値だけを引用符を除いてコピーします。秘密情報を含むため、共有やコミットは避けてください。
2. Web アプリを開き、ユーザー名 `admin` と先ほどのパスワードでログインします。初回のガイドは後で確認できます。
3. 「ユーザー」で `admin` を検索します。ユーザー名が `admin` の行があり、再読み込み後も管理画面に入れることを確認します。これで認証、権限の確認、データベースの読み取りを試せました。

![検索前の order-console のユーザー一覧と初期アカウント 4 件（中国語表示）](../images/fullstack-users-list.png)

<a id="project-layout"></a>

## 4. 検索処理をたどる

ブラウザーの開発者ツールでネットワークパネルを開き、`users/list` で絞り込んでもう一度検索します。`POST /api/v1/admin/users/list` が表示されます。ブラウザーは Web のオリジンに送信し、Vite が `/api` を Serv に転送します。テンプレートはアプリケーション層で通信内容を暗号化します。

| 確認したいこと | ファイルと処理 |
| --- | --- |
| 検索時に何が起きるか | `packages/my-app-shared/src/lib/pages/users.svelte` が一覧を表示します。同じライブラリの `stores/management-store.svelte.ts` にある `loadUsers()` が `managementApi.admin.users.list()` を呼びます。 |
| 要求と応答の項目をどこで決めるか | `packages/my-app-contract/src/admin-contract.ts` にメソッド、パス、入出力を定義します。両側で共有するこの定義を契約と呼びます。 |
| 誰が閲覧を許可するか | `packages/my-app-serv/src/server/procedures/admin-procedures.ts` で `app.users.manage` を確認し、`iam.user.listUsers()` で検索します。 |
| アカウントをどこに保存するか | サービスの `config/_db.yml` が SQLite を選びます。既定のファイルは `packages/my-app-serv/data/app.db` です。再起動後もアカウントは残り、メモリ上のセッションは消えます。 |

<a id="troubleshooting"></a>

## うまくいかない場合

| 症状 | 最初に確認すること |
| --- | --- |
| ファイル生成後にインストールがタイムアウトした | 生成先に `package.json` と `pnpm-workspace.yaml` があることを確認します。npm への接続が戻ったら同じディレクトリで `pnpm install --prefer-offline` を実行し、キャッシュを利用してから `pnpm dev` で起動します。プロジェクトの再生成は不要です。 |
| 起動しない | 現在のディレクトリにルートの `package.json` と `pnpm-workspace.yaml` があるか確認します。インストールを省略した場合は `pnpm install` を実行します。 |
| ポートが使用中 | 別のサンプルが動いていれば、元のターミナルで `Ctrl+C` を押して停止します。 |
| 画面は開くが API に接続できない | 別のターミナルで下の 2 つを実行します。失敗したら Serv の最初の起動エラーを確認します。成功したら `apps/my-app-web/vite.config.ts` の転送先と Serv のアドレスを照合します。 |
| パスワードが通らない | プロジェクト、開発環境、ユーザー名を確認します。初期パスワードはアカウント作成時に使います。環境ファイルを編集しても既存のパスワードは変わりません。 |

```sh
curl --fail --silent --show-error http://127.0.0.1:3000/health
curl --fail --silent --show-error http://127.0.0.1:3000/ready
```

それぞれ `{"status":"ok"}` と `{"status":"ready"}` が返れば、HTTP アプリは応答しています。業務処理まで確かめるには[ユーザー検索](#verify-sign-in)を繰り返します。

<a id="注文運用コンソールを作る"></a>
<a id="まず始める"></a>
<a id="同じ注文フローを拡張する"></a>
<a id="next-steps"></a>

## 次のステップ

元のターミナルで `Ctrl+C` を押すと両方のサーバーが停止します。次回はルートで `pnpm dev` を実行します。

- [注文管理のチュートリアル](tutorial.ja.md)でテーブル、2 つの API、画面を追加します。
- 既存プロジェクトへの導入は[画面と API](../development/frontend-backend.ja.md)を参照してください。
- ほかの構成については[テンプレートの選択](../overview/README.ja.md#application-structure)と [CLI リファレンス](../function/cli.ja.md)を参照してください。
