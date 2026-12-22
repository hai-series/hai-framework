# Databases, cache, files and text

[简体中文](data.md) · [English](data.en.md) · [日本語](data.ja.md) · [Configuration index](README.en.md)

[Connect a database](#database) · [Share session state](#shared-cache) · [Download private files](#private-files) · [Clean and split text](#text)

<a id="database"></a>

## Connect a database

Pass the `db` settings from `config/_db.yml` to `reldb.init`. SQLite in memory is useful for a disposable run. For shared records, point processes to the same persistent database and verify a write through a second connection.

For a local database, choose SQLite in `config/_reldb.yml`. Give the service a writable, persistent directory and confirm that a row survives a restart.

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: sqlite
database: ./data/orders.db
sqlite:
  walMode: true
  readonly: false
  executor: worker
  workerConnectTimeoutMs: 10000
```

For PostgreSQL, supply the connection details of a database already provisioned for the application. Check the resulting database name before creating tables.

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

For MySQL, replace the previous block with the following settings. Use the same backend on each replica that handles orders.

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

[reldb](reldb.en.md)

<a id="shared-cache"></a>

## Share session state

Memory is local to a process. To share session or lock state, use the same Redis database and `keyPrefix` on each instance. Check expiry separately from connectivity.

Use the same `keyPrefix` on both service instances. Write `user:1` on the first and read it on the second before the expiry time.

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

With Sentinel, give the client the monitored primary name and discovery endpoints. Keep a separate prefix per environment.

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

[cache](cache.en.md)

<a id="private-files"></a>

## Download private files

Choose local storage for a single host or configure S3 for shared access. Authorize the caller and object key before signing. Verify the signed host is reachable from the browser and the URL expires.

For an existing bucket, set `createBucket: false`. The server reaches `endpoint` while clients reach `publicEndpoint`. After authorizing a test order, open its signed URL on the client network.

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

For a gateway with a path prefix, verify the final URL including the prefix and bucket path. Check that the signing host and forwarded request agree.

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

[storage](storage.en.md)

<a id="text"></a>

## Clean and split text

Keep file-processing settings with AI. To test a transform independently, pass an HTML sample to DataPipe, inspect plain text, then verify chunk boundaries before embedding.

[ai](ai.en.md) · [datapipe](datapipe.en.md)
