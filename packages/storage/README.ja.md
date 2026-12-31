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

S3 の接続タイムアウトは試行ごとに 5 秒です。ソケットで 60 秒間通信がない場合もタイムアウトします。転送が続く場合や SDK が再試行する場合は、合計時間がこれより長くなります。`signal` に対応する操作は `AbortSignal` で早めに中止できます。書き込みがタイムアウトした場合は、再試行の前にオブジェクトの状態を確認してください。

## 機能

プレフィックス削除の失敗時は `error.ext.deletePrefix` に完了ページ数と確認済みの削除件数が入ります。

| 操作                        | 入口                     | 詳細                                                          |
| --------------------------- | ------------------------ | ------------------------------------------------------------- |
| キーを指定して保存          | `storage.file.put`       | [使い方](../../docs/usage/function/storage.ja.md#files)       |
| 一覧を取得                  | `storage.dir.list`       | [使い方](../../docs/usage/function/storage.ja.md#directories) |
| 属性のみ取得                | `storage.file.head`      | [使い方](../../docs/usage/function/storage.ja.md#files)       |
| 一時アップロード URL を発行 | `storage.presign.putUrl` | [使い方](../../docs/usage/function/storage.ja.md#signed-urls) |

[全 API・引数・利用例](../../docs/usage/function/storage.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

ローカルファイルと S3 オブジェクト、キー、メタデータ、保持期間については[データ構造](../../docs/usage/data/storage.ja.md)を参照してください。

ローカルの `file.put()` と `file.copy()` は呼び出し時に `contentType` と `metadata` をコピーします。その後に元のオプションを変更しても、書き込み内容や戻り値には影響しません。コピー時に省略した項目は、読み取った版の値を引き継ぎます。

1.0.0-rc.4 から Windows のローカルストレージではメタデータのファイル名が変わります。更新前に[移行手順](../../docs/usage/data/storage.ja.md#windows-metadata)に従って旧版で既存のオブジェクトをエクスポートしてください。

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
