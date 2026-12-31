<a id="hai-framework"></a>

# <img src="assets/brand/hai.svg" width="80" height="40" align="middle" alt="Hai" /> Framework

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm 最新版](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)

**Hai は TypeScript で AI を組み込んだフルスタックアプリを開発するためのオープンソースフレームワークです。** Web、モバイル、デスクトップで Svelte の画面を共有し、共通の API 契約を通じて Node.js のサービスを呼び出します。画面から注文を検索できるようにしたら、権限を確認するツールを通じて AI アシスタントからも同じ検索を実行できます。

[アプリを作成](#first-app) · [クライアントの比較](#clients) · [注文チュートリアル](#fullstack) · [AI ツール](#ai-agent) · [パッケージ単体で使う](docs/usage/getting-started/package.ja.md) · [オンラインマニュアル](https://framework.hai-infra.com/docs/ja/) · [更新履歴と移行手順（中国語）](CHANGELOG.md)

<a id="first-app"></a>

## 最初のアプリを作成

Git、Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` と pnpm `>=12.31.0` を用意します。Windows PowerShell では `pnpm.cmd` を使用します。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

CLI が依存関係をインストールし、Git を初期化します。Web クライアント、独立した Node.js サービス、共有契約が生成されます。

1. 端末に表示された Web の URL を開き、`admin` でログインします。ランダムな初期パスワードはプロジェクト直下の `.env.dev.local` の `HAI_ADMIN_DEFAULT_PASSWORD` にあります。
2. 「ユーザー管理」で `admin` を検索し、自分のアカウントが表示されることを確認します。アバターメニューから個人設定を開き、初期パスワードを変更します。

[動作環境](docs/usage/overview/environment.ja.md) · [最初のリクエストを追う](docs/usage/getting-started/README.ja.md#project-layout) · [起動時の問題を解決する](docs/usage/getting-started/README.ja.md#troubleshooting)

<a id="hai-の特長"></a>
<a id="実際に動く三つの画面"></a>
<a id="clients"></a>

## 1 つのプロジェクトから 3 つのアプリへ

上のコマンドでは Web 版を生成します。`--frontends web` を `--frontends web,app,desktop` に置き換えると、同じプロジェクトに 3 つのクライアントが生成されます。画面、メニュー、API 呼び出しは `*-shared` パッケージで共有します。

![Fullstack の Web 版はユーザーを表で、スマートフォンではカードで表示し、デスクトップ版にはロール管理画面を表示しています。](docs/usage/images/terminals.ja-JP.png)

ブラウザーでのプレビューです。ユーザー一覧は画面幅に応じて表からカードに切り替わります。右はデスクトップ版のロール管理です。モバイル版は Capacitor、デスクトップ版は Tauri でビルドします。

[プロジェクト構成](docs/usage/getting-started/create.ja.md#project-layout) · [モバイル・デスクトップ向けの開発環境](docs/usage/getting-started/build.ja.md#native-builds)

<a id="注文を-1-件登録して仕組みを知る"></a>
<a id="fullstack"></a>

## 生成したアプリに注文画面を追加

[注文管理チュートリアル](docs/usage/getting-started/tutorial.ja.md)では、Fullstack テンプレートに [`CrudPage`](docs/usage/getting-started/kit.ja.md#order-page) で注文画面を追加します。12.50 元の方眼ノートを 1 冊登録します。再読み込み後、注文 ID の末尾で検索し、詳細で完全な ID を確認できます。

![先頭列は注文 ID の末尾 6 文字で、顧客名、商品、数量、注文金額、注文日時が続きます。先頭の注文は 12.50 元の方眼ノートです。](docs/usage/images/fullstack-order.ja-JP.png)

1. **入力と戻り値を一度だけ定義する。** [共通の契約](docs/usage/getting-started/serv.ja.md)に Zod で注文を定義します。`amountCents` は正の整数で、12.50 元なら `1250` です。クライアントは型付きで呼び出せ、サーバーは同じスキーマで入力を検証します。
2. **サーバーで権限を確認する。** [業務担当者](docs/usage/getting-started/kit.ja.md)が注文を登録すると注文 ID が返ります。監査管理者は参照できますが、登録 API を直接呼び出しても `success: false` と `error.httpStatus: 403` が返ります。
3. **AI からも同じ注文を照会する。** 金額の照会を[読み取り専用ツール](docs/usage/getting-started/acp-tools.ja.md#order-chat)にします。サーバーで権限を確認し、ツールは注文 ID と金額だけを返します。顧客名はサーバーに残ります。

[権限の流れを見る](docs/usage/images/order-flow.ja-JP.svg) · [トランザクション、監査、通知を追加する](docs/usage/getting-started/develop.ja.md) · [ビルドとデプロイ](docs/usage/operations/deployment.ja.md)

<a id="ai-agent"></a>

## 1 週間の注文数について AI に質問

[Hai Agent](apps/agent/README.ja.md) はモデルと実行環境を別途設定して使う独立したアプリです。注文検索を読み取り専用ツールとして登録すると、「一番注文が多かった日は？」と質問し、実行記録で検索条件と描画データを確認できます。

![Hai Agent の会話に日別注文数のグラフが表示され、右側に注文の集計とグラフ描画の記録が並ぶ画面](docs/usage/images/runtime-agent.ja-JP.png)

_サンプルデータと模擬ツールの実行結果を使った Hai Agent の画面です。土曜日は 168 件で、金曜日より 63 件（60%）増えました。_

[Hai Agent を起動する](docs/usage/function/agent.ja.md#quick-start) · [AI の実験画面を見る](docs/images/runtime-ai.ja-JP.png) · [注文照会に AI を組み込む](docs/usage/getting-started/acp-tools.ja.md) · [モデル接続](docs/usage/function/ai.ja.md#chat) · [RAG](docs/usage/function/ai.ja.md#rag) · [MCP](docs/usage/function/ai.ja.md#mcp) · [ACP](docs/usage/development/ai-acp.ja.md#agent-compatibility)

## テンプレートを選ぶ

| 作りたいもの                         | 作成オプション                     | 生成されるもの                                                               |
| ------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------- |
| API を共有する複数端末向け業務アプリ | `--type fullstack --frontends web` | Node サービス、共有契約、選択したクライアント。`app` と `desktop` も選択可能 |
| 独立バックエンド                     | `--type api`                       | Node サービスと単独で参照できる API 契約                                     |
| 同一オリジンの管理画面               | `--type admin`                     | SvelteKit アプリ、ログインと管理画面                                         |
| 企業・製品サイト                     | `--type website`                   | SvelteKit サイト。既定は SSR で静的ビルドにも対応                            |
| モバイルサイトまたはネイティブアプリ | `--type h5` / `--type mobile-app`  | SvelteKit モバイル Web / Capacitor クライアント                              |

テンプレートは使用する依存関係をインストールします。AI、決済、ベクトル検索、テキスト処理は必要に応じて追加します。ミニアプリの選択肢は準備用の説明を提供し、ネイティブ配布物には各プラットフォームのツールが必要です。 [テンプレートと構成](docs/usage/getting-started/create.ja.md#project-layout) · [ネイティブビルド](docs/usage/getting-started/build.ja.md#native-builds)

`@latest` は npm の公開タグに従います。同じバージョンを再現するには `pnpm view @h-ai/cli@latest version` で取得したバージョンを作成コマンドに指定します。

生成された `AGENTS.md` と Skills には、コーディング支援 AI が参照する API 契約、呼び出し元、検証コマンドの場所が記載されています。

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

計画には配備先、サービス、復旧条件が表示されます。確認後に `pnpm run deploy --env prod` を実行します。`--services` で差分更新の対象を選び、`--bundle-only` でオフライン用バンドルを作成できます。データベース移行や決済などの外部操作には個別の復旧方法を用意します。 [ビルドと配備](docs/usage/operations/deployment.ja.md) · [高可用構成と復旧演習](examples/deployment/ha/README.md) · [リリースの流れ](docs/images/delivery-flow.ja-JP.svg)

[フィードバックの調査](docs/usage/operations/feedback.ja.md) · [操作の再生](docs/images/runtime-feedback.ja-JP.png) · [貢献ガイド](docs/usage/governance/README.ja.md) · [本番リリース前の確認](docs/usage/governance/verification.ja.md#production-release) · [LLMS.txt](LLMS.txt)

[テンプレートの画面例](https://framework.hai-infra.com/#template-previews) · [リポジトリのガイド](docs/usage/README.ja.md) · [ブランド素材](assets/brand/) · [リリース](https://github.com/hai-series/hai-framework/releases/latest)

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

CI は型、ビルド、実行時の動作、ブラウザー操作を段階別に検証します。ルートの `pnpm e2e` はプロジェクト生成とデプロイ SDK を検証します。[CLI デプロイ統合テスト](docs/usage/governance/verification.ja.md#repository-deployment-tests)は `pnpm --filter @h-ai/cli test:deploy-gates` で別途実行します。

Linux の各ジョブは用途に応じて zstd で圧縮した完全版または軽量版のビルド成果物を取得します。固定版のミドルウェアイメージはダウンロード時の一時的な障害に限り再試行します。ネイティブ配布物は独立したワークフローで確認します。コンテナ、ミドルウェア、モデル、実機を使う検証の条件と証拠は [CI ガイド](.agents/instructions/ci.md) と [検証ガイド](docs/usage/governance/verification.ja.md) にあります。CI は [Tools のジョブテスト](packages/tools/README.ja.md#開発とテスト) の前に、バージョンを固定したプレビュー用コンパイラーを別途インストールします。

## ライセンス

[Apache-2.0](LICENSE)
