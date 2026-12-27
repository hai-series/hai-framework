# @h-ai/credential

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

LDAP、OAuth2、PostgreSQL、GitLab などの接続用認証情報をサーバーで管理します。サービス、接続先、用途を指定して利用を許可し、同じ ID で更新できます。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/credential @h-ai/reldb @h-ai/core
```

[依存関係と導入順序](../../docs/usage/function/credential.ja.md#module-dependencies) · [レポート用の認証情報を登録して利用する](../../docs/usage/function/credential.ja.md#quick-start)

## 設定一覧

[サーバーの鍵を設定](../../docs/usage/configuration/credential.ja.md#first-key)します。保存時は `activeKeyId` で鍵を選び、使用時は各版の `key_id` で元の鍵を取得します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/credential.ja.md)を参照してください。 [サービス認証情報と暗号鍵の交換時期](../../docs/usage/configuration/credential.ja.md#rotation-triggers)

[鍵の参照数を確認する · `credential.keyUsage`](../../docs/usage/function/credential.ja.md#key-usage) · [`credential.reencrypt`](../../docs/usage/function/credential.ja.md#reencrypt) · [管理画面の操作](../../docs/usage/function/credential.ja.md#console-keys) · [旧鍵を削除する](../../docs/usage/configuration/credential.ja.md#remove-old-key)

## 機能

| 操作                 | 入口                                                                 | 詳細                                                           |
| -------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| 鍵の読み込みと解放   | `credential.init`、`credential.close`                                | [使い方](../../docs/usage/function/credential.ja.md#lifecycle) |
| 登録と利用許可、停止 | `credential.create`、`credential.authorize`、`credential.setEnabled` | [使い方](../../docs/usage/function/credential.ja.md#create)    |
| ページ取得と絞り込み | `credential.list`                                                    | [使い方](../../docs/usage/function/credential.ja.md#list)      |
| 用途を限定して利用   | `credential.use`                                                     | [使い方](../../docs/usage/function/credential.ja.md#use)       |
| 更新と失効           | `credential.rotate`、`credential.revoke`                             | [使い方](../../docs/usage/function/credential.ja.md#rotation)  |

[全 API・引数・利用例](../../docs/usage/function/credential.ja.md#api-reference)

## データ構造

RelDB はメタデータと暗号化済みの各バージョンを保存します。一覧は暗号文を読み取りません。ユーザー名やクライアント ID も暗号化します。`CredentialValueSchema` は `hai_credential_versions.payload` に暗号化して保存するオブジェクトを定義します。[保存例](../../docs/usage/data/credential.ja.md#record-example) · [同時書き込みとロック待ち](../../docs/usage/data/credential.ja.md#write-locks) · [payload のバイト配置](../../docs/usage/data/credential.ja.md#payload)

## 開発とテスト

3 種類のデータベースのテストには Docker または Podman が必要です。

```bash
pnpm --filter @h-ai/credential typecheck
pnpm --filter @h-ai/credential lint
pnpm --filter @h-ai/credential build
pnpm --filter @h-ai/credential test
```

## ライセンス

Apache-2.0
