# @h-ai/capacitor

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

hai Framework のモバイルアプリ向け Capacitor ネイティブブリッジ。安全な Token ストレージ、端末情報、プッシュ通知、カメラ、ステータスバーを共通 API で提供します。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/api-client](../api-client/README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/capacitor @capacitor/core @capacitor/preferences
```

[依存関係と導入順序](../../docs/usage/function/capacitor.ja.md#module-dependencies) · [Capacitor アプリでテーマ設定を保存して読み出す](../../docs/usage/function/capacitor.ja.md#quick-start)

## 設定一覧

Capacitor プロジェクトで、プッシュ通知やカメラなど必要なネイティブプラグインをインストールして設定します。起動時に `capacitor.init()` を呼び出した後、`capacitor.push` や `capacitor.camera` を使います。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/capacitor.ja.md)を参照してください。

## 機能

| 操作                     | 入口                         | 詳細                                                            |
| ------------------------ | ---------------------------- | --------------------------------------------------------------- |
| テーマを保存             | `capacitor.preferences.set`  | [使い方](../../docs/usage/function/capacitor.ja.md#preferences) |
| 写真を撮影               | `capacitor.camera.takePhoto` | [使い方](../../docs/usage/function/capacitor.ja.md#camera)      |
| 実機でプッシュ通知を登録 | `capacitor.push.register`    | [使い方](../../docs/usage/function/capacitor.ja.md#push)        |

[全 API・引数・利用例](../../docs/usage/function/capacitor.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

ネイティブ設定、認証情報、写真、プッシュトークンについては[データ構造](../../docs/usage/data/capacitor.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/capacitor test
```

> ネイティブプラグインへの依存があるため、テストでは `@capacitor/*` モジュールを mock する必要があります。

公開操作、内部リソースと型には型検査できる例があります。[JSDoc 規約（中国語）](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) を参照してください。型検査は端末権限や FCM/APNs の実配信を保証しません。

## ライセンス

Apache-2.0
