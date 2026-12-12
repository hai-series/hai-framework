# @h-ai/storage

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

共通の `storage` 入口で S3 互換ストレージとローカルファイルシステムを操作するオブジェクトストレージモジュールです。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/storage
```

[依存関係と導入順序](../../docs/usage/function/storage.ja.md#module-dependencies) · [一時ディレクトリに書き込み、同じキーで読み戻す](../../docs/usage/function/storage.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、ローカルディレクトリまたは S3 互換ストレージへの接続設定を `config/_storage.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `storage.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/storage.ja.md)を参照してください。

## 機能

オブジェクト全体と MIME タイプや ETag を一度に取得するには、`storage.file.getStreamWithMetadata()` を使います。

ブラウザーでは `@h-ai/storage/client` から `storage` を import し、認可済み URL に `storage.client.uploadWithPresignedUrl()` でアップロードします。ダウンロード、保存、ファイル用ツールも `storage.client` に統一し、初期化は不要です。Node のルート入口と Browser 条件入口も同じ呼び出し方です。

進捗表示とキャンセルボタンの使い方は[アップロードのキャンセル例](../../docs/usage/function/storage.ja.md#cancel-upload)を参照してください。

Local と S3 で `storage.dir.list` の `maxKeys` に指定できる値は 1〜1000 の整数です。S3 が無効なページを返すと、接頭辞による削除はそのページの処理前に停止します。

`storage.dir.delete(prefix)` はキーの文字列プレフィックスに一致するオブジェクトをページ単位で削除します。たとえば `reports/draft-` は `reports/draft-1.txt` に、`reports/` はそのパス配下のキーに一致します。空のプレフィックスはコンテナ内の全オブジェクトに一致します。

[API 一覧](../../docs/usage/function/storage.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

- 共有 HTTP 契約でファイルのアップロードとダウンロードを認可し、中継します。 [拡張 HTTP 契約](../../docs/usage/function/storage.ja.md#http-contract-extensions)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

ローカルファイルと S3 オブジェクト、キー、メタデータ、保持期間については[データ構造](../../docs/usage/data/storage.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/storage test
```

S3 統合テストには Docker または互換ランタイムが必要です。初期化、ファイル、ディレクトリー、署名付き URL、実際の HTTP アップロード・ダウンロードの同じテストを MinIO と RustFS で実行し、コンテナー起動失敗をスキップしません。

- MinIO：[`ghcr.io/coollabsio/minio:RELEASE.2025-10-15T17-29-55Z`](https://github.com/coollabsio/minio)。上流ソースからビルドしたコミュニティーイメージ。
- RustFS：[`ghcr.io/rustfs/rustfs:1.0.1`](https://github.com/rustfs/rustfs)。公式イメージ。

コンテナーは一時生成したテスト認証情報を使用します。サービスの準備完了後に S3 API でバケットを作成し、最後のリース解放時にコンテナーと匿名ボリュームを削除します。

ソースの JSDoc は[共通規約](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)に従います。公開例は実際の公開入口、内部例は元のモジュールスコープで型検査します。ビルド後に `pnpm check:jsdoc --package storage` を実行してください。例の型検査は実バックエンドの動作検証の代わりにはなりません。

実Chromeの回帰ゲートはChromeを用意し、`HAI_STORAGE_RUN_BROWSER_GATES=1` を設定して `pnpm --filter @h-ai/storage exec vitest run tests/storage-client-browser.test.ts` を実行します。実際のHTTP PUTでネイティブキャンセルとリスナー解放を検証し、ブラウザーがなければ失敗します。

## ライセンス

Apache-2.0
