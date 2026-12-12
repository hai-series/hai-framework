# @h-ai/iam

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

共通の `iam` オブジェクトで認証、セッション、認可、ユーザー管理を提供する Identity and Access Management モジュールです。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/audit](../audit/README.ja.md) · [@h-ai/cache](../cache/README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/crypto](../crypto/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md) · [@h-ai/reach](../reach/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/cache @h-ai/iam @h-ai/crypto
```

[依存関係と導入順序](../../docs/usage/function/iam.ja.md#module-dependencies) · [認証サービスを起動してログインセッションを検証する](../../docs/usage/function/iam.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、利用できるログイン方法、パスワードのルール、セッションの有効期間を `config/_iam.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `iam.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/iam.ja.md)を参照してください。

本番環境の初回起動前に、共有 Redis で権限キャッシュの世代を初期化します。書き込み登録が残ったときは、メンテナンス中にデータベースのトランザクションを確認してから世代を切り替えます。[初期化と復旧](../../docs/usage/data/iam.ja.md#iam-read-cache-recovery)

## 機能

IAM の組み込みの確認コード、パスワード再設定、初期設定の招待は、通知を控える時間帯にも Reach で即時送信を試みます。独自の送信コールバックも指定できます。[夜間の通知](../../docs/usage/function/reach.ja.md#reach-quiet-hours)

パスワードと API キーの SM3 計算は Crypto のワーカープールを共用します。保存済みのハッシュも引き続き有効です。キューが満杯の場合は `SECURITY_BUSY`（HTTP 429）を返し、ログイン失敗回数に加算しません。

[API 一覧](../../docs/usage/function/iam.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

ユーザー、権限、API キーの一覧では `search` をそのまま部分一致で検索します。既定データの初期化では不足している権限の割り当てだけを追加します。

アカウントの作成とロールの割当を一緒に確定します。管理者は `iam.user.createUser` と `iam.user.inviteUser` でロールを指定できます。招待は確定後に送信します。`iam.user.updateUserWithRoles` は利用者情報の変更とロールの割当を一緒に確定します。一回用チケットはキャッシュキーにダイジェストを使い、用途確認後に消費します。

LDAP の更新時は[既存の ID 関連付けを移行する](../../docs/usage/function/iam.ja.md#ldap-identity-migration)を参照してください。

- API キーとロール権限を共有 HTTP 契約で管理します。 [拡張 HTTP 契約](../../docs/usage/function/iam.ja.md#http-contract-extensions)

## データ構造

RelDB はアカウント、ロール、権限、ロックの世代を保存します。共有 Redis はセッション、ログイン失敗回数、ワンタイム認証情報を保持します。[データ構造](../../docs/usage/data/iam.ja.md)

## 開発とテスト

リポジトリのルートで実行します。

公開例は `@h-ai/iam` を使用し、既定値を省略できる `IamConfigInput` と解析済み `IamConfig` を区別します。依存を先に初期化し、`HaiResult.success` を確認し、会話更新には読取時の `version`、通知には永続的な冪等キーを使います。「模块内部上下文」の戦略・倉庫例はアプリ向け深い import の契約ではありません。チェッカーは型だけを確認し、Redis/DB・LDAP・配送の動作には対応する統合テストが必要です。[JSDoc 規約](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)も参照してください。

```bash
pnpm --filter @h-ai/iam typecheck
pnpm --filter @h-ai/iam lint
pnpm --filter @h-ai/iam build
pnpm --filter @h-ai/iam test
node scripts/check-module-jsdoc.mjs --package iam
```

## ライセンス

Apache-2.0
