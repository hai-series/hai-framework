# フレームワーク概要

<a id="hai-を知る"></a>

Hai は、業務アプリや AI アプリを構築するためのモジュール型 TypeScript フレームワークです。新規プロジェクトには CLI テンプレートを使い、既存プロジェクトには必要な `@h-ai/*` パッケージを追加できます。

## 主な機能

| 機能 | アプリでの使い方 |
| --- | --- |
| **共有 API コントラクト** | API Contract で入出力を定義し、Serv でルートを実装します。API Client を通じて Web、モバイル、デスクトップで型を共有します。 [画面と API](../development/frontend-backend.ja.md) |
| **認証・認可と監査** | IAM でログイン、セッション、ロールを管理します。リソースへのアクセス権をサーバーで確認し、追跡が必要な操作を Audit に記録します。 [ログインと認可](../development/authentication.ja.md) |
| **データと AI の組み合わせ** | RelDB、Cache、Storage、VecDB から必要なストレージを選びます。AI でモデル呼び出し、ストリーミング、検索、ツール呼び出しを実装し、ACP でエージェントにつなげられます。 [データとトランザクション](../development/data.ja.md) · [アプリで AI を使う](../development/ai.ja.md) · [ACP とエージェント](../development/ai-acp.ja.md) |
| **開発からリリースまで** | CLI でプロジェクト、初期設定、`AGENTS.md`、モジュールの Skills を生成します。配布先に応じて SSH 経由のリリースやオフラインデプロイを構成できます。 [ビルドとデプロイ](../operations/deployment.ja.md) |

<a id="application-structure"></a>

## アプリの構成を選ぶ

| 目的 | 出発点 |
| --- | --- |
| Web、モバイル、デスクトップでバックエンドを共有する | Fullstack テンプレートで、独立した Serv サービス、共有コントラクト、選択したクライアントを生成します。 |
| 一つの Web アプリで管理画面と API を提供する | Admin テンプレートで、SvelteKit と Kit により同一オリジンのルートとログインを構成します。 |
| 独立した HTTP サービスを構築する | API テンプレートで、Node サービスと単体でインポートできるコントラクトを生成します。 |
| 企業サイトや製品サイトを公開する | Website テンプレートで、SvelteKit のサーバーサイドレンダリングや静的ビルドを利用します。 |
| 既存アプリに機能を追加する | 必要なパッケージをインストールし、依存関係と最小構成の実行例を確認します。 |

[クイックスタート](../getting-started/README.ja.md) · [CLI リファレンス](../function/cli.ja.md)

<a id="adopt-one-feature"></a>
<a id="一つの操作でモジュールの役割を確認する"></a>

## モジュールが連携する仕組み

ログインが必要な API では、クライアントがコントラクトに従ってリクエストを送ります。サーバーは入力を検証し、IAM で利用者を特定したうえで、その操作が許可されているかをアプリのルールに従って確認します。業務サービスは RelDB にデータを書き込み、コミット後に結果を返します。追跡が必要な操作は監査イベントにも記録できます。

RelDB、Cache、IAM は初期化と終了時の後処理が必要です。Serv は HTTP サーバーのファクトリー、Kit は SvelteKit 連携、UI はコンポーネントを提供します。引数、戻り値、ライフサイクルは各インターフェースの仕様を参照してください。 [API リファレンス](../function/README.ja.md)

<a id="reading-paths"></a>
<a id="次に読むガイドを選ぶ"></a>

## 次に読む

- プロジェクトを作成し、ログインを確認します。 [クイックスタート](../getting-started/README.ja.md)
- モジュールを組み合わせてアプリを作ります。 [チュートリアル](../getting-started/tutorial.ja.md)
- 作業に合わせてモジュールを導入し、設定や API、データ仕様を確認します。 [開発ガイド](../development/README.ja.md) · [技術リファレンス](../reference/README.ja.md)

<a id="production"></a>

デプロイ前に、利用するモジュールの永続ストレージ、共有状態、認証情報、ヘルスチェック、復旧手順を確認します。 [デプロイと運用](../operations/README.ja.md)
