# @h-ai/cache 設定

[简体中文](cache.md) · [English](cache.en.md) · [日本語](cache.ja.md) · [README](../../../packages/cache/README.ja.md)

[最小例](../function/cache.ja.md#quick-start) · [API 一覧](../function/cache.ja.md#api-reference) · [データ構造](../data/cache.ja.md) · [設定項目と担当](#configuration-fields)

<a id="configuration-entry"></a>

## 設定の読み込み

Core で `config/_cache.yml` を読み込み、キャッシュ設定を `cache.init()` に渡します。バックエンドを指定しない場合、テンプレートは `memory` を選び、`keyPrefix: 'hai:'` を設定します。生成される `.env.prod` では Redis を選びます。環境変数で上書きする場合は `HAI_CACHE_TYPE` や `HAI_CACHE_KEYPREFIX` のように `HAI_CACHE_` を使います。プロセス間で共有する状態には Redis を使います。メモリー方式の状態は一つのプロセスに限られます。

`cache.createRedisReplay()` は構成、認証、`keyPrefix` などの Redis 接続項目を使い、専用接続を開きます。保持期間と件数の上限はファクトリーの引数で指定します。 [再生の設定例](../function/cache.ja.md#redis-replay)

<a id="configuration-fields"></a>

## 設定一覧

`type: memory` が使うのは `type` のみです。残りは `type: redis` で使用します。接続先は空でない `url`、空でない `cluster`、`sentinel`、`host` と `port` の順で選びます。切り替えるときは `HAI_CACHE_URL` などの環境変数も確認します。

| 項目 | 型と制約 | 必須条件・既定値 | 用途 |
| --- | --- | --- | --- |
| `type` | `memory` または `redis` | 必須 | プロセス内メモリか Redis を選択。 |
| `url` | 文字列 | 省略可 | `redis://` または `rediss://` の URL で認証情報と DB 番号を指定。 |
| `host` | 文字列 | `localhost` | 単体接続のホスト。 |
| `port` | 整数 1〜65535 | `6379` | 単体接続のポート。 |
| `password` | 文字列 | 省略可 | 単体、Cluster、Sentinel が検出したデータノードのパスワード。 |
| `db` | 整数 0〜15 | `0` | 単体と Sentinel の DB 番号。Cluster は 0。 |
| `cluster` | ノード配列 | 省略可 | 空でない場合は Cluster を使用。 |
| `cluster[].host` | 文字列 | ノードごとに必須 | 初期接続先。 |
| `cluster[].port` | 整数 1〜65535 | ノードごとに必須 | 初期接続ポート。 |
| `sentinel` | オブジェクト | 省略可 | Sentinel でプライマリを検出。 |
| `sentinel.name` | 文字列 | Sentinel で必須 | 監視対象のプライマリ名。 |
| `sentinel.sentinels` | 1 件以上の配列 | Sentinel で必須 | Sentinel のアドレス一覧。 |
| `sentinel.sentinels[].host` | 文字列 | ノードごとに必須 | Sentinel のホスト名。 |
| `sentinel.sentinels[].port` | 整数 1〜65535 | ノードごとに必須 | Sentinel のポート。 |
| `connectTimeout` | 非負整数、ミリ秒 | `10000` | 接続タイムアウト。 |
| `commandTimeout` | 非負整数、ミリ秒 | `5000` | 通常のコマンド用。`blpop` と `brpop` の待機は呼び出し時の `timeout` で指定。 |
| `keyPrefix` | 文字列 | 省略可 | キーの接頭辞。テンプレートは `hai:` を使用。 |
| `tls` | 真偽値 | `false` | TLS を有効化。 |
| `maxRetries` | 非負整数 | `3` | 要求と Cluster 初回接続の再試行上限。確立後の再接続は継続します。 |
| `retryDelay` | 非負整数、ミリ秒 | `50` | 基準値は最小 50 ミリ秒。揺らぎ付き指数バックオフの上限は 5 秒です。 |
| `readOnly` | 真偽値 | `false` | 単体と Sentinel のデータ接続で `READONLY` を送信。Cluster は役割ごとに管理し、既定でプライマリから読み取ります。書き込み権限は Redis ACL で管理します。 |

<a id="configuration-examples"></a>

## 設定例

各 YAML はそれぞれ `config/_cache.yml` として使えます。デプロイ先に合った例を選んでください。

### ローカル開発で Memory を使う

単一プロセスで開発やテストを行う場合は、アプリのプロセス内にデータを保存できます。Redis サービスを起動せずに開発を始められます。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: memory
```

### URL でマネージド Redis に接続する

マネージドサービスから接続 URL が提供される場合は、その値を `url` に指定します。この例の `rediss://` は TLS を有効にし、末尾の `/2` はデータベース番号 2 を選択します。認証が必要な場合は、サービスの認証情報を含む完全な URL をサーバーの非公開環境変数 `HAI_CACHE_URL` に設定します。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
url: 'rediss://redis.example.com:6380/2'
```

### 単体 Redis に接続してキーに接頭辞を付ける

単体 Redis には `host` と `port` で接続します。この例ではパスワードをサーバーの環境から読み込み、`keyPrefix` によってアプリの `total` キーを Redis に `orders:total` として保存します。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
host: redis.internal
port: 6379
password: '${HAI_CACHE_PASSWORD}'
keyPrefix: 'orders:'
```

ステージングで別の接続先を使う場合は、その環境で接続設定を上書きします。`HAI_CACHE_PASSWORD` は環境のシークレット設定から渡します。

```dotenv
HAI_CACHE_HOST=redis.staging.internal
HAI_CACHE_PORT=6380
```

### Redis Cluster に接続する

`cluster` には既存クラスターの接続先ノードを指定します。クライアントは指定されたアドレスから各シャードを検出し、データベース番号 0 にデータを保存します。この例は認証が有効なクラスターに接続します。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
cluster:
  - host: redis-1.internal
    port: 6379
  - host: redis-2.internal
    port: 6379
  - host: redis-3.internal
    port: 6379
password: '${HAI_CACHE_PASSWORD}'
```

### Sentinel でプライマリを検出する

`sentinel.name` に Sentinel が監視するプライマリ名を指定します。アプリは `sentinels` のアドレスに現在のプライマリを問い合わせ、`password` を使ってデータノードへ認証します。この例ではデータベース番号 1 を選択します。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
sentinel:
  name: orders-primary
  sentinels:
    - host: sentinel-1.internal
      port: 26379
    - host: sentinel-2.internal
      port: 26379
db: 1
password: '${HAI_CACHE_PASSWORD}'
```

### 設定の反映と確認

接続先は空でない `url`、空でない `cluster`、`sentinel`、`host`/`port` の順に選びます。URL 接続では URL 内の認証情報を使います。接続先やキーの接頭辞を変更したら Cache を再初期化し、読み書きが意図したバックエンドに届くことを確認してください。
