# @h-ai/iam

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

共通の `iam` オブジェクトで認証、セッション、認可、ユーザー管理を提供する Identity and Access Management モジュールです。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/audit](../audit/README.ja.md) · [@h-ai/cache](../cache/README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/credential](../credential/README.ja.md) · [@h-ai/crypto](../crypto/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md) · [@h-ai/reach](../reach/README.ja.md)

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

`iam.user.updateCurrentUser` · 本人と管理者の更新では `metadata` をキーごとにマージします。`{ metadata: { theme: 'dark' } }` で他の設定を保持し、`{ metadata: { theme: null } }` でテーマを削除します。 プロフィール更新では `avatar` と `avatarUrl` を受け付けません。アバター専用のアップロード API を使ってください。

サーバーでアバターを変更するには `iam.user.replaceAvatar` を使います。アカウントを削除して最後のアバター URL を取得するには `iam.user.deleteUser` を使います。コミット成功後にアプリが管理する古いファイルを削除します。

パスワードログインと再設定では、入力したユーザー名を優先し、次に一意のメールアドレスまたは電話番号を照合します。電話番号の空白とハイフンは省略できます。

確認コードで新規登録すると、連絡先とは別のユーザー名が生成されます。`iam.user.inviteUser` はアカウント作成前に `passwordReset.mode` が指定するメールアドレスまたは電話番号を検証します。

`iam.user.deleteUser` はアカウント、ロールの割り当て、対象アカウントの全 API キーを同じトランザクションで削除します。途中で失敗するとロールバックします。

空のデータベースでは `iam.user.bootstrapAdministrator` で初期管理者を登録します。`iam.user.runAdminMutation` はコミット前に権限、世代、任意のリースを確認します。休眠判定には DB の UTC 時刻を使います。

Core の設定更新を利用する場合は検証済みの設定を `iam.init` に渡し、`externalProviders` の参照を保持してください。

| 操作                               | 入口                                             | 詳細                                                              |
| ---------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| アカウントを認証                   | `iam.auth.login`                                 | [使い方](../../docs/usage/function/iam.ja.md#authentication)      |
| 外部ログインと同名アカウント連携   | `iam.auth.loginWithLdap`、`iam.auth.startOAuth2` | [使い方](../../docs/usage/function/iam.ja.md#external-login)      |
| プロバイダーの有効化と更新者の確認 | `iam.providers.list`、`iam.providers.save`       | [使い方](../../docs/usage/function/iam.ja.md#provider-management) |
| サーバーで権限を確認               | `iam.authz.checkPermission`                      | [使い方](../../docs/usage/function/iam.ja.md#authorization)       |
| セッションの照会と失効             | `iam.session.get`、`iam.session.deleteByUserId`  | [使い方](../../docs/usage/function/iam.ja.md#sessions)            |
| 認証元で絞り込む                   | `iam.user.listUsers`                             | [使い方](../../docs/usage/function/iam.ja.md#users)               |

[全 API・引数・利用例](../../docs/usage/function/iam.ja.md#api-reference)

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
