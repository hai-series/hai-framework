# @h-ai/crypto 設定

[简体中文](crypto.md) · [English](crypto.en.md) · [日本語](crypto.ja.md) · [README](../../../packages/crypto/README.ja.md)

[最小例](../function/crypto.ja.md#quick-start) · [API 一覧](../function/crypto.ja.md#api-reference) · [データ構造](../data/crypto.ja.md) · [設定項目と担当](#configuration-fields)

<a id="crypto-の設定ファイル"></a>

<a id="configuration-entry"></a>

## 設定の読み込み

`crypto.init()` はホストが直接呼び出します。デスクトップのサンプルでは Vite が `config/_crypto.yml` を読み、`transport` の公開設定だけをクライアントに渡します。開発時は `HAI_CRYPTO_TRANSPORT_KEYEXCHANGEPATH` でサーバーと同じパスを指定できます。ビルド時はモード別ファイルを読みません。変更後に再ビルドしてください。

アルゴリズム、通信マネージャー、registry の TTL・上限はコードの引数です。[呼び出し引数](../function/crypto.ja.md#call-options)を参照してください。

HTTP のファイル設定は `config/_serv.yml` と `config/_kit.yml` です。[Serv](serv.ja.md) と [Kit](kit.ja.md)、キャッシュ接続は [Cache](cache.ja.md) を参照してください。本番の秘密鍵は信頼できるサーバー起動処理から渡し、公開設定には置きません。

<a id="configuration-fields"></a>

## ホストが供給する通信用の鍵リング

通信暗号化を有効にした Fullstack サービスは起動時に `HAI_CRYPTO_TRANSPORT_SERVERKEYRING` を `crypto.transport.parseServerKeyRing` に渡します。JSON 文字列または同じ構造のオブジェクトを受け取ります。各項目は必須で、既定値はありません。

| 項目 | 型と制約 | 用途 |
| --- | --- | --- |
| `activeKeyId` | 半角英数字、下線、ハイフンで 1〜64 文字 | 新しいハンドシェイク用の版。`keys` 内に存在する必要があります。 |
| `keys` | 同じ形式の版 ID から鍵ペアへのマップ | 鍵の更新時に、有効なセッションのため旧版を維持できます。 |
| `keys.<版>.publicKey` | 空でない文字列、UTF-8 で最大 4096 バイト | この版の公開鍵。 |
| `keys.<版>.privateKey` | 空でない文字列、長さは最大 4096 | 対応する秘密鍵。サーバー側でのみ読み取ります。 |

`parseServerKeyRing` は構造を調べ、失敗時に `INVALID_KEY` を返します。次に [`createServer`](../function/crypto.ja.md#transport) が各鍵のペアを検証します。更新後はサービスを再起動し、新しいハンドシェイクとログインを確認します。鍵リングはログに出力しません。

サンプルアプリは `.env.dev` と `.env.test` の `HAI_CRYPTO_TRANSPORT_SERVERKEYRING` を読みます。サンプル専用鍵はコミットでき、クローン後にテストスクリプトが代替鍵を補う必要はありません。本番は別の非公開鍵を `.env.prod.local` または Secret Manager で配布します。どの環境でも実際の鍵を検証し、欠落、不正、鍵ペア不一致は起動失敗になります。
