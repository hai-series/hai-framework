# Hai Framework

**TypeScript で AI を活用するフルスタックアプリを開発し、Web・モバイル・デスクトップに展開できます。**

Svelte の画面と Node.js サービスで API 契約を共有し、3 つのクライアントで業務画面を再利用します。既存の照会処理をツールとして公開すれば、AI との会話で注文を調べ、傾向をグラフで見て、データの出典も確認できます。

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm 最新版](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)

**[アプリを作る](#first-app)** · [AI エージェント](#ai-agent) · [フルスタックの実例](#fullstack) · [各端末の画面](#clients) · [パッケージを試す](docs/usage/getting-started/package.ja.md)

![Hai の構成図。AI エージェントは許可されたツールで業務サービスにアクセスし、Web・モバイル・デスクトップは API とデータを共有します。](docs/usage/images/hai-framework.png)

<a id="hai-の特長"></a>
<a id="実際に動く三つの画面"></a>
<a id="ai-agent"></a>

## AI が資料を調べ、ツールを使い、成果物を届ける

「今週いちばん注文が多かった日は？ 前日と比べてみて。」[Hai Agent](apps/agent/README.ja.md) では、会話の中で棒グラフと折れ線グラフを切り替えられます。右側のツール履歴を開くと、集計条件と結果も確認できます。

![Hai Agent の会話に日別注文数のグラフが表示され、右側に注文の集計とグラフ描画の記録が並ぶ画面](docs/usage/images/runtime-agent.ja-JP.png)

_サンプルデータと模擬ツールの実行結果を使った Hai Agent の画面です。土曜日は 168 件で、金曜日より 63 件（60%）増えました。_

- **モデルを接続する。** [共通の対話 API](docs/usage/function/ai.ja.md#chat) で Chat Completions、OpenAI Responses、Anthropic Messages を呼び出し、ストリーミングや構造化出力を利用できます。[音声](docs/usage/function/ai.ja.md#audio)や[画像](docs/usage/function/ai.ja.md#images)も扱えます。
- **回答の根拠を示す。** ファイルを[ナレッジベース](docs/usage/function/ai.ja.md#knowledge)に登録し、[検索拡張生成（RAG）](docs/usage/function/ai.ja.md#rag)で利用者が参照できる箇所をモデルに渡します。ワークスペースで引用元を確認でき、[メモリ](docs/usage/function/ai.ja.md#memory)もアカウントごとに管理できます。
- **作業を任せる。** 業務関数を[ツール](docs/usage/getting-started/acp-tools.ja.md#order-tool)として登録したり、[MCP サービス](docs/usage/function/ai.ja.md#mcp)を接続したりできます。ACP で [Codex や DeepSeek Harness などのエージェント](docs/usage/development/ai-acp.ja.md#agent-compatibility)を接続し、ワークスペースで操作の承認、コード差分の確認、成果物のダウンロードができます。

[Hai Agent を起動する](docs/usage/function/agent.ja.md#quick-start) · [AI の実験画面を見る](docs/images/runtime-ai.ja-JP.png) · [注文照会に AI を組み込む](docs/usage/getting-started/acp-tools.ja.md)

<a id="注文を-1-件登録して仕組みを知る"></a>
<a id="fullstack"></a>

## フロントエンドとサーバーで 1 つの API 契約を共有

Fullstack テンプレートには、ログイン、ユーザー管理、ロールによる権限管理が組み込まれています。[注文管理のチュートリアル](docs/usage/getting-started/tutorial.ja.md)では、このプロジェクトに Svelte の入力フォームからデータベースへの保存までを追加します。

![フォームから 1250 セントの注文を送信し、入力と権限をサーバーで確認します。業務担当者には注文 ID が返り、監査管理者による登録は拒否されます。](docs/usage/images/order-flow.ja-JP.svg)

1. **入力と戻り値を一度だけ定義する。** [共通の契約](docs/usage/getting-started/serv.ja.md)に Zod で注文を定義します。`amountCents` は正の整数で、12.50 ドルなら `1250` です。クライアントは型付きで呼び出せ、サーバーは同じスキーマで入力を検証します。
2. **サーバーで権限を確認する。** [業務担当者](docs/usage/getting-started/kit.ja.md)が注文を登録すると注文 ID が返ります。監査管理者は参照できますが、登録 API を直接呼び出しても `success: false` と `error.httpStatus: 403` が返ります。
3. **AI からも同じ注文を照会する。** 金額の照会を[読み取り専用ツール](docs/usage/getting-started/acp-tools.ja.md#order-chat)にします。サーバーで権限を確認し、ツールは注文 ID と金額だけを返します。顧客名はサーバーに残ります。

[注文画面を見る](docs/usage/images/fullstack-order.png) · [トランザクション、監査、通知を追加する](docs/usage/getting-started/develop.ja.md) · [ビルドとデプロイ](docs/usage/operations/deployment.ja.md)

<a id="clients"></a>

## 1 つのプロジェクトから 3 つのクライアントを配布

画面、メニュー、翻訳、API 呼び出しを `*-shared` パッケージにまとめ、3 つのクライアントから共通の Node.js サービスに接続します。Web 版はブラウザーで動きます。Android・iOS 版は Capacitor で、Windows・macOS・Linux 版は Tauri でビルドします。

![Fullstack の Web 版はユーザーを表で、スマートフォンではカードで表示し、デスクトップ版にはロール管理画面を表示しています。](docs/usage/images/terminals.ja-JP.png)

_3 つのクライアントのブラウザープレビューです。左と中央は画面幅の異なる同じユーザー管理ページ、右はデスクトップ版のロール管理ページです。_

作成時に `--frontends web,app,desktop` と指定すると 3 つすべてを生成できます。必要なクライアントだけを選ぶこともできます。[プロジェクト構成](docs/usage/getting-started/create.ja.md#project-layout) · [モバイル・デスクトップ向けの開発環境](docs/usage/getting-started/build.ja.md#native-builds)

<a id="first-app"></a>

## 最初のアプリを作成

Git、Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` と pnpm `>=12.11.2` を用意します。Windows PowerShell では `pnpm.cmd` を使用します。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

Web フロントエンド、Node サービス、両者が共有する API 契約が生成されます。CLI は既定で依存関係をインストールし、Git を初期化します。端末に表示された Web のアドレスを開き、`admin` でログインします。自動生成された初期パスワードは、プロジェクトルートの `.env.dev.local` にある `HAI_ADMIN_DEFAULT_PASSWORD` で確認します。ログイン後はアバターのメニューからプロフィールを開いてパスワードを変更できます。 [動作環境](docs/usage/overview/environment.ja.md) · [クイックスタート](docs/usage/getting-started/README.ja.md)

「ユーザー管理」で `admin` を検索し、自分のアカウントが表示されたら、[リクエストの処理を追ってみましょう](docs/usage/getting-started/README.ja.md#project-layout)。アプリが起動しない場合は[トラブルシューティング](docs/usage/getting-started/README.ja.md#troubleshooting)を参照してください。

`@latest` は npm の公開タグに従います。同じバージョンを再現するには `pnpm view @h-ai/cli@latest version` で取得したバージョンを作成コマンドに指定します。

生成したプロジェクトの `AGENTS.md` と Skills は、コーディング支援 AI が契約、呼び出し元、検証コマンドを見つけるためのガイドです。上の [Hai Agent](apps/agent/README.ja.md) は独立したアプリです。起動時にはモデルと実行環境を別途設定してください。

## テンプレートを選ぶ

| 作りたいもの                         | 作成オプション                     | 生成されるもの                                                               |
| ------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------- |
| API を共有する複数端末向け業務アプリ | `--type fullstack --frontends web` | Node サービス、共有契約、選択したクライアント。`app` と `desktop` も選択可能 |
| 独立バックエンド                     | `--type api`                       | Node サービスと単独で参照できる API 契約                                     |
| 同一オリジンの管理画面               | `--type admin`                     | SvelteKit アプリ、ログインと管理画面                                         |
| 企業・製品サイト                     | `--type website`                   | SvelteKit サイト。既定は SSR で静的ビルドにも対応                            |
| モバイルサイトまたはネイティブアプリ | `--type h5` / `--type mobile-app`  | SvelteKit モバイル Web / Capacitor クライアント                              |

テンプレートは使用する依存関係をインストールします。AI、決済、ベクトル検索、テキスト処理は必要に応じて追加します。ミニアプリの選択肢は準備用の説明を提供し、ネイティブ配布物には各プラットフォームのツールが必要です。 [テンプレートと構成](docs/usage/getting-started/create.ja.md#project-layout) · [ネイティブビルド](docs/usage/getting-started/build.ja.md#native-builds)

<a id="分野別モジュール"></a>

## 既存の TypeScript プロジェクトで使う

`@h-ai/cache` だけを追加してメモリから `Alice` を読み出し、プロセス間で共有する場合は Redis に切り替えます。API 契約、認証、SQL トランザクション、検索からも導入できます。

[既存のアプリで試す](docs/usage/getting-started/package.ja.md) · [用途別に探す](docs/usage/reference/README.ja.md)

## 設定と環境変数

[モジュール別のファイルと変数の接頭辞](docs/usage/configuration/README.ja.md#file-map)を確認し、[リポジトリ直下の変数一覧](.env.example)で変数名を検索します。各サンプルはアプリのディレクトリにある環境ファイルを読みます。例えば開発時に手元の Agent のログだけを調整するには、`apps/agent/.env.dev.local` に `HAI_CORE_LOGGING_LEVEL=info` を追加し、`pnpm --filter agent dev` を再起動します。プロセス環境に同名の変数があれば、その値が優先されます。

このリポジトリの設定を変更したら、対象パッケージをビルドし、`pnpm generate:env` で一覧とサンプルを更新してから `pnpm check:env` で確認します。実際に適用される値は[読み込み順と起動コード](docs/usage/configuration/runtime.ja.md#sources)で確認してください。

<a id="役割別の読み方"></a>

## ビルドしてリリースする

`hai.json`、対象環境、配備に必要な認証情報を設定したプロジェクトで、イメージをビルドし、リリース計画を確認します。

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
```

計画には配備先、サービス、復旧条件が表示されます。確認後に `pnpm run deploy --env prod` を実行します。`--services` で差分更新の対象を選び、`--bundle-only` でオフライン用バンドルを作成できます。データベース移行や決済などの外部操作には個別の復旧方法を用意します。 [ビルドと配備](docs/usage/operations/deployment.ja.md) · [リリースの流れ](docs/images/delivery-flow.ja-JP.svg)

[フィードバックの調査](docs/usage/operations/feedback.ja.md) · [操作の再生](docs/images/runtime-feedback.ja-JP.png) · [貢献ガイド](docs/usage/governance/README.ja.md) · [LLMS.txt](LLMS.txt)

[テンプレートの画面例](https://framework.hai-infra.com/#template-previews) · [オンラインガイド](https://framework.hai-infra.com/docs/ja/) · [リポジトリのガイド](docs/usage/README.ja.md) · [リリース](https://github.com/hai-series/hai-framework/releases/latest)

[![CodeQL](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml)
[![Documentation website](https://github.com/hai-series/hai-framework/actions/workflows/pages.yml/badge.svg?branch=main)](https://framework.hai-infra.com/)
[![License](https://img.shields.io/github/license/hai-series/hai-framework)](LICENSE)

## 開発とテスト

リポジトリは pnpm で管理します。`packages/*` にフレームワーク、`apps/*` にサンプルとドキュメントサイト、`packages/cli/templates/` にアプリテンプレートと同梱の Skills があります。

```sh
pnpm install --frozen-lockfile
pnpm --filter admin-console dev
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter @h-ai/cli test:scaffold-gates
```

CI は型、ビルド、実行時の動作、ブラウザー操作を段階別に検証します。ネイティブ配布物は独立したワークフローで確認します。コンテナ、ミドルウェア、モデル、実機を使う検証の条件と証拠は [CI ガイド](.agents/instructions/ci.md) と [検証ガイド](docs/usage/governance/verification.ja.md) にあります。CI は [Tools のジョブテスト](packages/tools/README.ja.md#開発とテスト) の前に、バージョンを固定したプレビュー用コンパイラーを別途インストールします。

## ライセンス

[Apache-2.0](LICENSE)
