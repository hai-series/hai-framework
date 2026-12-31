# OpenTelemetry でサービス間の要求を追跡する

[简体中文](tracing.md) · [English](tracing.en.md) · [日本語](tracing.ja.md)

## 画面の通知から下流のサービスを調べる

注文に失敗したら通知の詳細を開き、32 桁の小文字 16 進数 `traceId` をコピーします。その値でクライアント、サーバー、監査のログを検索し、`spanId` で失敗した操作を特定します。経路上の HTTP 要求にはそれぞれ別の `requestId` があります。

Serv と Kit は W3C の `traceparent` と `tracestate` で親のトレースを引き継ぎます。親ヘッダーの欠落、重複、形式エラー時は新しいトレースを開始します。成功、拒否、レート制限の各応答は `X-Trace-Id` と `X-Request-Id` を返します。ゲートウェイの相関 ID は別の `traceHeader` に返し、親 Span には使いません。

<a id="settings"></a>

## サーバーで伝播とエクスポートを設定する

`config/_core.yml` で両方を設定します。サンプルと CLI 生成サービスには初期化と終了処理が含まれます。既定の `enabled: false` でも伝播は有効で、フレームワークは Collector に接続しません。以下では送信を有効にしてルートの 10% を記録し、有効な親があればそのサンプリング判断に従います。

```yaml
tracing:
  traceHeader: X-Correlation-Id
  compatTraceHeaders: [X-Gateway-Id]
  propagateHeaders:
    - header: X-Region
      aliases: [X-Area]
      maxLength: 16
      allowedValues: [east, west]
      spanAttribute: app.region
telemetry:
  enabled: true
  serviceName: orders
  protocol: http/protobuf
  sampleRatio: 0.1
```

主ヘッダーが優先され、別名は入力専用です。機密性のない値だけを登録します。既定の上限は可視 ASCII 128 文字で、カンマ、複数値、制御文字、許可リスト外の値は破棄します。資格情報は登録しません。`spanAttribute` で指定した項目だけを Span に記録し、本文、Cookie、認証ヘッダーは収集しません。外部のサンプリングフラグはゲートウェイの信頼方針に従って扱います。

環境変数が優先されます。共通エンドポイントには `/v1/traces` が追加されます。シグナル別と YAML の `endpoint` は完全な URL を指定します。認証ヘッダーはサーバーの非公開環境に置きます。

```ini
OTEL_SERVICE_NAME=orders
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_TRACES_SAMPLER_ARG=0.1
# OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://127.0.0.1:4318/v1/traces
# OTEL_EXPORTER_OTLP_HEADERS
```

<a id="instrumentation"></a>

## 独自のサービスとクライアント

Node サービスを独自に組み立てる場合、設定の読み込み後に初期化し、受付停止と処理中の要求の完了後に終了します。登録済みのホスト SDK があればサンプリング、送信、終了を任せます。ブラウザーでは伝播 API を使えます。Node の送信処理はサーバー専用です。

SDK も親 Span もない場合、フレームワークが発行するトレースのサンプリングフラグは `00` です。下流のサービスは既定でこの判断に従います。ブラウザーからのトレースを Collector で確認する場合は、ブラウザーの OpenTelemetry SDK でサンプリングを設定してください。ログの照合だけならブラウザー SDK は不要です。

送信に失敗しても HTTP 応答は維持されます。最後のバッチ送信が失敗するかタイムアウトすると `close()` は `success: false` を返すため、アプリで記録できます。

```ts
import { core } from '@h-ai/core'

async function serve(run: () => Promise<void>) {
  core.init({ configDir: './config' })
  const ready = await core.telemetry.init()
  if (!ready.success)
    throw new Error(ready.error.message)
  try {
    await run()
  }
  finally {
    const closed = await core.telemetry.close()
    if (!closed.success)
      core.logger.warn('Telemetry shutdown failed', { code: closed.error.code })
  }
}
```

`serv.createApp`、`kit.createHandle`、`apiClient.init`、`kit.client.create` の `tracing` で規則を上書きできます。API Client と同一オリジンの Kit は子 Span を自動注入します。独自の要求は送信直前にヘッダーを設定します。転送先を信頼できるサービスに限定し、CORS で対象のオリジンを許可します。

```ts
import { core } from '@h-ai/core'

async function readStock() {
  return core.tracing.withSpan('inventory.read', { kind: 'client' }, async () => {
    const headers = new Headers({ 'X-Request-Id': core.id.request() })
    core.tracing.injectTraceHeaders(headers)
    const response = await fetch('http://127.0.0.1:8080/stock', { headers, redirect: 'error' })
    core.tracing.setSpanAttributes({ 'http.response.status_code': response.status })
    return response
  })
}
```

## 動作確認

以下の要求を送信し、応答にトレース ID `4bf92f3577b34da6a3ce929d0e0e4736` と個別の要求 ID `check-42` があることを確認します。Collector ではサーバー Span の親が `00f067aa0ba902b7` で、下流に新しい Span ID が渡ることを確認します。キューは最大 2048 件で、超過分は破棄します。警告の頻度を制限し、終了時は最長 5 秒待ちます。

```bash
curl -i http://127.0.0.1:3000/health \
  -H 'traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' \
  -H 'X-Request-Id: check-42' -H 'X-Area: east'
```
