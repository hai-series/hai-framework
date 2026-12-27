# @h-ai/reldb Configuration

[简体中文](reldb.md) · [English](reldb.en.md) · [日本語](reldb.ja.md) · [README](../../../packages/reldb/README.en.md)

[Quick start](../function/reldb.en.md#quick-start) · [API reference](../function/reldb.en.md#api-reference) · [Data structures](../data/reldb.en.md) · [Settings and owners](#configuration-fields)

## Configuration entry

Generated projects use `config/_db.yml`. At startup, the application loads and validates `db` through `core.config` and passes it to `reldb.init()`. The server environment can override corresponding YAML values through `HAI_DB_*`. For example, `HAI_DB_POOL_MAX` overrides `pool.max`. See [configuration sources and precedence (Chinese)](runtime.en.md#sources).

Wait for a successful database connection before starting modules that need it, such as IAM and Audit. An SQLite database at `database: ":memory:"` lasts until its connection closes. Use PostgreSQL or MySQL in production. Processes that share business records must connect to the same database.

<a id="configuration-fields"></a>

## Configuration reference

| Field | Type | Requirement or default | Purpose |
| --- | --- | --- | --- |
| `type` | `sqlite`, `postgresql`, `mysql` | Required | Select one of the connection groups below. Each supports operation logging. |

### SQLite

| Field | Type | Requirement or default | Meaning |
| --- | --- | --- | --- |
| `database` | Nonempty string | Required | A database file or `:memory:`. File paths are relative to the application process's working directory. |
| `sqlite` | Object | Optional | File access and execution options. The following defaults apply when the object is omitted. |
| `sqlite.walMode` | Boolean | `true` | Try to enable write-ahead logging at startup to improve concurrent reads and writes on a local file. |
| `sqlite.readonly` | Boolean | `false` | Open an existing database file for reads only. |
| `sqlite.executor` | `"sync"` or `"worker"` | `"sync"` | `sync` runs operations on the main thread. With `worker`, a dedicated thread holds the connection and runs operations. |
| `sqlite.workerConnectTimeoutMs` | Positive integer | `10000` | Maximum time in milliseconds for the worker to start and open the connection. |

### PostgreSQL

| Field | Type | Requirement or default | Meaning |
| --- | --- | --- | --- |
| `database` | String | Required | Database name. The schema requires this field even when `url` is set. |
| `schema` | String | Optional | A provisioned schema. Omit to keep the connection default. |
| `url` | String | Optional | PostgreSQL connection string. The connection parameters parsed from this string by `pg` take precedence over separate fields. |
| `host` | String | `"localhost"` | Hostname or address. |
| `port` | Integer from 1 to 65535 | Optional | The driver uses `PGPORT` or the default port `5432`. |
| `user` | String | Optional | Database username. |
| `password` | String | Optional | Database password. Supply it through the private server environment. |
| `ssl` | Boolean, `"require"`, `"prefer"`, `"allow"`, `"disable"`, or object | Optional | TLS setting passed to `pg`. TLS options in the URL can override this field. |
| `pool` | Object | Optional | These defaults also apply when omitted. |
| `pool.min` | Nonnegative integer | `1` | Minimum number of established connections to retain. The pool opens connections on demand. |
| `pool.max` | Positive integer | `10` | Maximum connections per pool. |
| `pool.idleTimeout` | Nonnegative integer | `30000` | Idle timeout in milliseconds. `0` disables idle cleanup. |
| `pool.acquireTimeout` | 1–2147483647 | `10000` | Connection acquisition deadline in ms. Zero is invalid. |
| `pool.queueLimit` | Positive integer | `1000` | Maximum number of waiting requests. |
| `pool.statementTimeout` | 1–2147483647 | `60000` | Statement timeout in ms. |
| `pool.lockTimeout` | 1–2147483647 | `10000` | Lock timeout in ms. |

PostgreSQL limits pool acquisition, lock waits and individual statements separately. Six 9-second statements plus application work can take more than 60 seconds within one transaction. A single 64-second query is canceled with the defaults. After a lock timeout (`55P03`) or statement cancellation (`57014`), end the aborted transaction and verify the stored result. Manually committing an aborted transaction returns `hai:reldb:004`. [Transactions](../function/reldb.en.md#transactions)

### MySQL

Configure a trusted CA and matching DNS name for full authentication with mysql2. Verify TLS when connections fail. Keep unauthenticated public key retrieval disabled.

| Field | Type | Requirement or default | Meaning |
| --- | --- | --- | --- |
| `url` | String | Optional | A nonempty URL uses `mysql://` and may contain neither query parameters nor a fragment. The URL supplies the host, port, database, and credentials. An empty string is treated as omitted. |
| `database` | Nonempty string | Required without a URL | Database name. Omit this field when the URL names the intended database. |
| `host` | String | `"localhost"` | Hostname or address when using separate fields. |
| `port` | Integer from 1 to 65535 | `3306` (driver default) | Port when using separate fields. |
| `user` | String | Optional | Username when using separate fields. |
| `password` | String | Optional | Password when using separate fields. Supply it through the private server environment. |
| `ssl` | `false` or object | Optional | TLS is off when omitted or set to `false`. An empty object enables TLS and verifies the certificate chain and DNS hostname. The target must use a DNS hostname when both checks are enabled. |
| `ssl.rejectUnauthorized` | Boolean | `true` | Verify the certificate chain when TLS is configured as an object. |
| `ssl.verifyIdentity` | Boolean | `true` | Verify the DNS hostname when certificate chain verification is enabled. |
| `ssl.ca` | Nonempty string | Optional | Trusted CA in PEM format. Node.js uses its trust store if omitted. |
| `ssl.cert` | Nonempty string | Optional | Client certificate in PEM format. Supply it with `ssl.key`. |
| `ssl.key` | Nonempty string | Optional | Client private key in PEM format. Supply it with `ssl.cert`. |
| `pool` | Object | Optional | Supports the three fields below. The listed defaults apply even if the object is omitted. |
| `pool.max` | Positive integer | `10` | Maximum connections per pool. |
| `pool.acquireTimeout` | Integer from 1 to 2147483647 | `10000` | Time limit in milliseconds for queuing and acquiring a connection. SQL execution takes place after acquisition. |
| `pool.queueLimit` | Positive integer | `1000` | Maximum requests waiting for a connection. |
| `mysql` | Object | Optional | MySQL driver options. |
| `mysql.charset` | String | `"utf8mb4"` | Connection character set. |

<a id="connection-tls"></a>

### Encrypt connections with TLS

PostgreSQL and MySQL both support TLS. SQLite accesses a local file or memory directly.

For PostgreSQL, `pg` passes the `ssl` options to Node.js TLS. Set `ssl.ca` to PEM content when the server uses a private CA. If the `url` contains `sslmode`, `sslcert`, `sslkey`, or `sslrootcert`, the driver replaces the separate `ssl` object with the URL settings. See [node-postgres TLS configuration](https://node-postgres.com/features/ssl#usage-with-connectionstring).

MySQL accepts its own `ssl` object. An empty object enables TLS with certificate-chain and DNS hostname checks. Set `ssl.ca` for a private CA. Configure TLS separately from the MySQL URL.

### Operation logging

These settings apply to every backend. Enabled operation summaries use `debug` and are filtered by the [Core logging threshold](core.en.md#application-logging).

| Field | Type | Requirement or default | Meaning |
| --- | --- | --- | --- |
| `operationLog` | Object | Optional | Omit it to disable the normal-operation summaries below. |
| `operationLog.read` | Boolean | `false` | Summarize multi-row queries, single-row queries, and paginated queries. |
| `operationLog.write` | Boolean | `false` | Summarize schema changes, writes, batches, and transaction operations. |
| `operationLog.maxLength` | Nonnegative integer | `1000` | Character limit for the summary of counts. `0` omits that summary. It contains no SQL text or bound values. |

## Configuration examples

Each example goes in `config/_db.yml`. For local order storage, place the SQLite file in a writable `data` directory. After a successful startup, write and read a test order to confirm that the application uses the intended file.

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: sqlite
database: ./data/orders.db
```

### Share a PostgreSQL database

Point each service at the `orders` database on `postgres.internal` and provide `HAI_DB_PASSWORD` through the private server environment. Each process can use up to 10 connections and wait up to five seconds to acquire one. Write a test order from one service and read it from another to verify that they share the database. This example assumes the server has TLS enabled. Set `HAI_DB_SSL_CA` to the private CA’s PEM content and use the hostname on the server certificate.

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: postgresql
host: postgres.internal
port: 5432
database: orders
user: orders_app
password: ${HAI_DB_PASSWORD}
ssl:
  ca: ${HAI_DB_SSL_CA}
  rejectUnauthorized: true
pool:
  max: 10
  acquireTimeout: 5000
```

On an application connection, run `SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()`. A value of `true` confirms TLS on that connection.

For independent services in one database, provision each schema and grant access first. Add `schema: orders_app` to the example above. Restart and verify that `SELECT current_schema()` returns `orders_app`. Names are case sensitive, with up to 63 ASCII letters, digits or underscores. A leading digit, the `pg_` prefix and `information_schema` are forbidden. Invalid names return `CONFIG_ERROR`. Initialization fails if the schema is unavailable.

With `schema`, each transaction sets a local search path. Standalone statements also run in transactions for transaction pooling, adding round trips. Use a separate administrative connection for commands that cannot run in transactions. Migrate existing `public` data separately and restrict access with database privileges.

### Connect to an existing MySQL database

Have the database administrator create the `orders` database and its account first. This example sets the connection fields individually and reads the password from the private server environment. Set `HAI_DB_SSL_CA` to the PEM content of the CA trusted by the application.

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: mysql
host: mysql.internal
port: 3306
database: orders
user: orders_app
password: ${HAI_DB_PASSWORD}
ssl:
  ca: ${HAI_DB_SSL_CA}
```

On an application connection, run `SHOW SESSION STATUS LIKE 'Ssl_cipher'`. A nonempty `Value` confirms a cipher was negotiated.

If your deployment supplies a connection string, use the form below. The example URL shows only the host, port, database, and username. When a password is required, inject the full URL with credentials through the private `HAI_DB_URL` environment variable. For a server using TLS, keep the separate `ssl` object shown above. After startup, read and write a test record in the intended database to verify the account's application permissions.

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: mysql
url: mysql://orders_app@mysql.internal:3306/orders
```

### Run SQLite queries in a worker

Move synchronous SQLite work to a dedicated thread when local queries take time. The database stays at the same path, and the application needs read and write access to its directory. This example gives the worker ten seconds to start and open the database. Check for `executor: worker` in the startup log and read back an existing record.

```yaml schema=@h-ai/reldb:ReldbConfigSchema
type: sqlite
database: ./data/orders.db
sqlite:
  executor: worker
  workerConnectTimeoutMs: 10000
```

### Apply and verify changes

Restart the application after changing the YAML or environment so that startup passes the new settings to `reldb.init()`. Check the initialization result, then verify the connection target, account permissions, and TLS mode. Records remain in their original database after a connection change. Migrate them separately when needed. [Database types and addresses (Chinese)](data.en.md#database)
