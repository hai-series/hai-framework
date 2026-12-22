# データベース、キャッシュ、ファイル、テキスト

[简体中文](data.md) · [English](data.en.md) · [日本語](data.ja.md) · [設定一覧](README.ja.md)

[データベースに接続する](#database) · [セッションを共有する](#shared-cache) · [非公開ファイルを取得する](#private-files) · [テキストの整形と分割](#text)

<a id="database"></a>

## データベースに接続する

`config/_db.yml` の `db` 設定を `reldb.init` に渡します。使い捨ての実験にはインメモリ SQLite が使えます。共有時は同じ永続 DB に接続し、別の接続から書き込み結果を確認します。

ローカルでは `config/_reldb.yml` で SQLite を選べます。サービスが書き込める永続ディレクトリを用意し、再起動後にも同じ行が読めることを確認します。

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: sqlite
database: ./data/orders.db
sqlite:
  walMode: true
  readonly: false
  executor: worker
  workerConnectTimeoutMs: 10000
```

PostgreSQL ではアプリ用に用意したデータベースの接続先を指定します。テーブルを作る前に接続先のデータベース名を確認します。

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: postgresql
host: db.internal.example
port: 5432
database: orders
user: orders_app
password: ${DB_PASSWORD}
ssl: { rejectUnauthorized: true }
pool: { min: 1, max: 10, idleTimeout: 30000, acquireTimeout: 10000 }
operationLog: { read: false, write: false, maxLength: 1000 }
```

MySQL では上の例を次の設定に置き換えます。注文を処理するすべてのレプリカで接続先をそろえます。

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: mysql
host: mysql.internal.example
port: 3306
database: orders
user: orders_app
password: ${MYSQL_PASSWORD}
ssl: { rejectUnauthorized: true, verifyIdentity: true }
pool: { max: 8, acquireTimeout: 5000, queueLimit: 100 }
mysql: { charset: utf8mb4 }
```

[reldb](reldb.ja.md)

<a id="shared-cache"></a>

## セッションを共有する

メモリはプロセス内だけで有効です。セッションやロックを共有するには Redis の接続先と `keyPrefix` を揃えます。疎通と失効は別々に確認します。

両方のサービスで `keyPrefix` をそろえます。片方で `user:1` を保存し、期限が切れる前にもう片方で読み出します。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
host: cache.internal.example
port: 6379
password: ${REDIS_PASSWORD}
db: 0
tls: true
connectTimeout: 10000
commandTimeout: 5000
keyPrefix: 'orders:'
maxRetries: 3
retryDelay: 50
readOnly: false
```

Sentinel を使う場合は監視対象のプライマリ名と探索先を渡します。環境ごとにプレフィックスを分けます。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
password: ${REDIS_PASSWORD}
keyPrefix: 'orders-prod:'
sentinel:
  name: orders-master
  sentinels:
    - { host: sentinel-a.internal.example, port: 26379 }
    - { host: sentinel-b.internal.example, port: 26379 }
```

[cache](cache.ja.md)

<a id="private-files"></a>

## 非公開ファイルを取得する

単一ホストならローカル、共有には S3 を設定します。利用者とキーの権限を確認してから署名し、ブラウザーからの到達性と期限切れを試します。

既存バケットでは `createBucket: false` を指定します。サーバーは `endpoint` に、クライアントは `publicEndpoint` に接続します。テスト注文の認可後、クライアント側のネットワークで署名付き URL を開きます。

```yaml schema=@h-ai/storage:StorageConfigSchema
type: s3
bucket: orders-private
region: us-east-1
accessKeyId: ${S3_ACCESS_KEY_ID}
secretAccessKey: ${S3_SECRET_ACCESS_KEY}
endpoint: https://s3.internal.example
publicEndpoint: https://files.example.com
createBucket: false
forcePathStyle: true
prefix: orders/
multipart: { partSizeBytes: 8388608, queueSize: 3 }
operationLog: { read: false, write: true, maxLength: 1000 }
```

ゲートウェイのパスに接頭辞がある場合は、接頭辞とバケット名を含む URL を確認し、署名時のホストと転送後のリクエストが一致するか調べます。

```yaml schema=@h-ai/storage:StorageConfigSchema
type: s3
bucket: business-files
region: us-east-1
endpoint: http://storage:9000
publicEndpoint: https://app.example.com/delivery/files
forcePathStyle: true
createBucket: true
accessKeyId: ${HAI_STORAGE_ACCESSKEYID}
secretAccessKey: ${HAI_STORAGE_SECRETACCESSKEY}
prefix: private
```

[storage](storage.ja.md)

<a id="text"></a>

## テキストの整形と分割

ファイル処理の設定は AI に置きます。単体では HTML を DataPipe に渡して平文を確認し、埋め込みの前に分割位置を調べます。

[ai](ai.ja.md) · [datapipe](datapipe.ja.md)
