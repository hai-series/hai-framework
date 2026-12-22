# HTTP、クライアント、通信

[简体中文](http.md) · [English](http.en.md) · [日本語](http.ja.md) · [設定一覧](README.ja.md)

[Serv に API をマウントする](#listen) · [オリジンとプロキシ](#cors) · [本番で Cookie を更新する](#refresh) · [SvelteKit のフックを使う](#hooks) · [通信容量を確認する](#transport) · [クライアントを接続する](#client)

<a id="listen"></a>

## Serv に API をマウントする

独立 API は `_serv.yml` の HTTP 設定を `serv.createApp` に渡し、指定ポートで待ち受けます。ゲートウェイ経由で公開 API の接頭辞を確認します。

次の `config/_serv.yml` で Serv を起動します。ヘルスチェックと API の両方を呼び出してください。全インターフェイスで待ち受ける場合は公開先のネットワークを確認します。

```yaml schema=@h-ai/serv:ServConfigSchema
server: { host: 0.0.0.0, port: 3000 }
http:
  apiPrefix: /api/v1
  trustedProxies: auto
  access: false
  health: { path: /health, readyPath: /ready }
  openapi: false
  docs: false
transport: false
```

[serv](serv.ja.md)

<a id="cors"></a>

## オリジンとプロキシ

ブラウザーの許可オリジンと上流プロキシの経路を別々にテストします。指定した経路からの転送アドレスだけを信頼します。

ブラウザーのオリジンと、実際に接続する直前のプロキシのアドレスを指定します。許可したオリジンとリスト外のオリジンでブラウザーから試します。

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  trustedProxies: [192.0.2.10]
cors:
  origin: https://app.example.invalid
  credentials: true
  allowedHeaders: [Authorization, Content-Type, X-Requested-With, X-Hai-Reauthentication, X-Hai-Terminal]
  exposedHeaders: []
```

[request-access](request-access.ja.md)

<a id="refresh"></a>

## 本番で Cookie を更新する

外部のスキーム、ドメイン、Cookie パスを更新ルートと照合します。HTTPS ゲートウェイ経由で更新し、次の認証付き要求を確認します。

[serv](serv.ja.md)

<a id="hooks"></a>

## SvelteKit のフックを使う

`_kit.yml` の設定を `kit.createHandle` に渡します。サーバーのガードを実行する前に要求コンテキストのセッションを確認します。

SvelteKit ではホストが `config/_kit.yml` を読み込みます。次はローカル検証用の例です。サーバーフックでリクエスト ID とセッションを確認します。

```yaml schema=@h-ai/kit:KitConfigSchema
server: { host: 127.0.0.1, port: 3000 }
transport: false
```

[kit](kit.ja.md)

<a id="transport"></a>

## 通信容量を確認する

ハンドシェイクと API のパスを両端で揃えます。上限付近のアップロードで符号化後の容量とサービス、ゲートウェイの制限を確認します。

鍵交換パスと添付ルートを一緒に確認します。次の設定では一致するルートの平文上限は 8 MiB です。エンコード後の本文、ゲートウェイ、Feedback 自体の上限も確認してください。

```yaml schema=@h-ai/serv:ServConfigSchema
transport:
  maxPlaintextBytes: auto
  maxFutureSkewSeconds: 30
  maxRequestAgeSeconds: 300
  routePlaintextBytes:
    /api/v1/feedback/*/attachments: 8388608
  keyExchangePath: /api/v1/_hai/key-exchange
  excludePaths: [/health, /ready]
```

[crypto](crypto.ja.md) · [api-contract](api-contract.ja.md)

<a id="client"></a>

## クライアントを接続する

ベース URL とタイムアウトを確認し、公開 API に続いて対象端末でトークン保存と復旧を検証します。

[api-client](api-client.ja.md)
