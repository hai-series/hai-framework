# hai Framework

**TypeScript で認証と権限管理を備えたアプリを作り、必要な機能に AI を組み込み、同じサービスを Web・モバイル・デスクトップに提供できます。**

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm 最新版](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml)
[![Documentation website](https://github.com/hai-series/hai-framework/actions/workflows/pages.yml/badge.svg?branch=main)](https://framework.hai-infra.com/)
[![License](https://img.shields.io/github/license/hai-series/hai-framework)](LICENSE)

[テンプレートの画面例](https://framework.hai-infra.com/#template-previews) · [オンラインガイド](https://framework.hai-infra.com/docs/ja/) · [リポジトリのガイド](docs/usage/README.ja.md) · [リリース](https://github.com/hai-series/hai-framework/releases/latest)

## 最初のアプリを作成

Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` と pnpm `>=12.11.2` を用意します。Windows PowerShell では `pnpm.cmd` を使用します。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

Web フロントエンド、Node サービス、両者が共有する API 契約が生成されます。CLI は既定で依存関係をインストールし、Git を初期化します。端末に表示された Web のアドレスを開き、`admin` でログインします。自動生成された初期パスワードは、プロジェクトルートの `.env.dev.local` にある `HAI_ADMIN_DEFAULT_PASSWORD` で確認します。ログイン後はアバターのメニューからプロフィールを開いてパスワードを変更できます。 [動作環境](docs/usage/overview/environment.ja.md) · [クイックスタート](docs/usage/getting-started/README.ja.md)

`@latest` は npm の公開タグに従います。同じバージョンを再現するには `pnpm view @h-ai/cli@latest version` で取得したバージョンを作成コマンドに指定します。

### テンプレートを選ぶ

| 作りたいもの                         | 作成オプション                     | 生成されるもの                                                               |
| ------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------- |
| API を共有する複数端末向け業務アプリ | `--type fullstack --frontends web` | Node サービス、共有契約、選択したクライアント。`app` と `desktop` も選択可能 |
| 独立バックエンド                     | `--type api`                       | Node サービスと単独で参照できる API 契約                                     |
| 同一オリジンの管理画面               | `--type admin`                     | SvelteKit アプリ、ログインと管理画面                                         |
| 企業・製品サイト                     | `--type website`                   | SvelteKit サイト。既定は SSR で静的ビルドにも対応                            |
| モバイルサイトまたはネイティブアプリ | `--type h5` / `--type mobile-app`  | SvelteKit モバイル Web / Capacitor クライアント                              |

テンプレートは使用する依存関係をインストールします。AI、決済、ベクトル検索、テキスト処理は必要に応じて追加します。ミニアプリの選択肢は準備用の説明を提供し、ネイティブ配布物には各プラットフォームのツールが必要です。 [テンプレートと構成](docs/usage/getting-started/create.ja.md#project-layout) · [ネイティブビルド](docs/usage/getting-started/build.ja.md#native-builds)

## hai の特長

| 特長                                | プロジェクトでの使い方                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **開発とアプリの両方に AI を活用**  | 生成プロジェクトに `AGENTS.md`、モジュール別 Skills、検証手順が付属します。モデル、MCP ツール、RAG、メモリ、画像、音声を組み合わせ、ACP でローカル、コンテナ、リモートのエージェントを接続できます。 |
| **設定で接続先を選ぶ**              | YAML と `HAI_*` 環境変数で接続、モデル、ポリシーを指定します。モジュールごとに SQLite/PostgreSQL/MySQL、Memory/Redis、Local/S3 を選び、起動時に Schema で有効な設定を検証します。                    |
| **認証・認可・監査が連携**          | IAM のセッションと RBAC で、アカウント管理、業務操作、監査を別々のロールに割り当てます。Crypto は SM2/SM3/SM4 とアプリケーション層の通信暗号化を提供し、アクセスと権限はサーバーで確認します。       |
| **共通 API 契約とプライベート配備** | サービスとクライアントで入出力の型を共有します。SSH でのリリース、オフライン配備、サービス単位の更新に対応し、リリースの基準点からサービスと設定を復元できます。                                     |

![Fullstack プロジェクトの開発規約、Web・モバイル・デスクトップ、API 契約、業務モジュールの関係](docs/images/framework-overview.ja-JP.svg)

### 実際に動く三つの画面

| AI Playground                                                     | Fullstack 管理画面                                                  | フィードバック診断                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| モデルとの会話と利用者のメモリ                                    | アカウント、設定、監査をロールで分担                                | 担当者が入力を伏せた操作リプレイを確認                                            |
| ![AI Playground の会話とメモリ](docs/images/runtime-ai.ja-JP.png) | ![Fullstack のユーザー管理](docs/images/runtime-identity.ja-JP.png) | ![フィードバック詳細のマスク済みリプレイ](docs/images/runtime-feedback.ja-JP.png) |
| [AI の組み込み](docs/usage/development/ai.ja.md)                  | [認証と権限](docs/usage/development/authentication.ja.md)           | [フィードバックと障害調査](docs/usage/operations/feedback.ja.md)                  |

画面にはデモ用アカウントとデータを使っています。[Agent ワークスペース](apps/agent/README.ja.md)では、管理ワークスペースでのタスク実行、複数ノードにまたがるイベントの再開、認可されたツール操作、編集可能な成果物の保存を試せます。

### ビルドしてリリースする

`hai.json`、対象環境、配備に必要な認証情報を設定したプロジェクトで、イメージをビルドし、リリース計画を確認します。

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
```

計画には配備先、サービス、復旧条件が表示されます。確認後に `pnpm run deploy --env prod` を実行します。`--services` で差分更新の対象を選び、`--bundle-only` でオフライン用バンドルを作成できます。データベース移行や決済などの外部操作には個別の復旧方法を用意します。 [ビルドと配備](docs/usage/operations/deployment.ja.md) · [リリースの流れ](docs/images/delivery-flow.ja-JP.svg)

## 分野別モジュール

既存のプロジェクトにも必要な `@h-ai/*` パッケージをインストールできます。生成プロジェクトでは対応モジュールを `hai add <module>` で追加できます。各 README から初期化順序、実行例、設定、API、データの保存先を確認できます。

| 分野               | モジュール                                                                                                                                                                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 基盤とセキュリティ | [core](packages/core/README.ja.md) 設定・ログ・結果型 · [crypto](packages/crypto/README.ja.md) パスワードと暗号化 · [iam](packages/iam/README.ja.md) 認証・セッション・RBAC                                                                                                                                 |
| データ             | [reldb](packages/reldb/README.ja.md) SQL とトランザクション · [cache](packages/cache/README.ja.md) キャッシュとロック · [storage](packages/storage/README.ja.md) ファイル · [vecdb](packages/vecdb/README.ja.md) ベクトル検索 · [datapipe](packages/datapipe/README.ja.md) テキスト処理と分割               |
| AI とツール        | [ai](packages/ai/README.ja.md) モデル・MCP・RAG・メモリ・マルチモーダル・A2A・ACP · [tools](packages/tools/README.ja.md) ツール定義と認可 · [runner](packages/runner/README.ja.md) 永続ジョブとコンテナ実行 · [tools-runner](packages/tools-runner/README.ja.md) ツールジョブと再開用の受付情報             |
| 業務と運用         | [feedback](packages/feedback/README.ja.md) フィードバック診断 · [audit](packages/audit/README.ja.md) 監査とアラート · [reach](packages/reach/README.ja.md) メッセージ配信 · [scheduler](packages/scheduler/README.ja.md) 定期実行 · [payment](packages/payment/README.ja.md) 決済                           |
| API とクライアント | [api-contract](packages/api-contract/README.ja.md) 共有契約 · [serv](packages/serv/README.ja.md) Hono/oRPC サービス · [api-client](packages/api-client/README.ja.md) 型付きクライアント · [kit](packages/kit/README.ja.md) SvelteKit 統合 · [capacitor](packages/capacitor/README.ja.md) ネイティブブリッジ |
| 画面と配備         | [ui](packages/ui/README.ja.md) Svelte コンポーネントとテーマ · [cli](packages/cli/README.ja.md) 作成・生成・アップグレード · [deploy](packages/deploy/README.ja.md) Vercel と Docker SSH 配備                                                                                                               |

ライフサイクルを持つモジュールは依存順に `init → use → close` で使い、`HaiResult` を返す呼び出しは `success` を確認します。契約、ファクトリー、コンポーネントにはそれぞれの入口があります。 [モジュール API 索引](docs/usage/function/README.ja.md)

## 役割別の読み方

| やりたいこと                       | 読む順序                                                                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| フレームワークを選び、アプリを作る | [フレームワーク概要](docs/usage/overview/README.ja.md) → [クイックスタート](docs/usage/getting-started/README.ja.md) |
| 一つのサンプルで開発を学ぶ         | [注文運用コンソールを作る](docs/usage/getting-started/tutorial.ja.md)                                                |
| 業務機能やエージェントを組み込む   | [機能別の開発ガイド](docs/usage/development/README.ja.md) → [モジュール API](docs/usage/function/README.ja.md)       |
| 設定、配備、障害に対応する         | [設定と既定値](docs/usage/configuration/README.ja.md) → [リリースと運用](docs/usage/operations/README.ja.md)         |
| フレームワークの保守や AI との協業 | [開発規約](AGENTS.md) → [AI 向け文書索引](LLMS.txt) → [コントリビューション](docs/usage/governance/README.ja.md)     |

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

CI は型、ビルド、実行時の動作、ブラウザー操作を段階別に検証します。ネイティブ配布物は独立したワークフローで確認します。コンテナ、ミドルウェア、モデル、実機を使う検証の条件と証拠は [CI ガイド](.agents/instructions/ci.md) と [検証ガイド](docs/usage/governance/verification.md) にあります。CI は [Tools のジョブテスト](packages/tools/README.ja.md#開発とテスト) の前に、バージョンを固定したプレビュー用コンパイラーを別途インストールします。

## ライセンス

[Apache-2.0](LICENSE)
