# @h-ai/cache Configuration

[简体中文](cache.md) · [English](cache.en.md) · [日本語](cache.ja.md) · [README](../../../packages/cache/README.en.md)

[Quick start](../function/cache.en.md#quick-start) · [API reference](../function/cache.en.md#api-reference) · [Data structures](../data/cache.en.md) · [Settings and owners](#configuration-fields)

## Configuration entry

Load `config/_cache.yml` through Core and pass the cache configuration to `cache.init()`. The template uses `memory` when no backend is selected and sets `keyPrefix: 'hai:'`. The generated `.env.prod` selects Redis. Use `HAI_CACHE_` environment overrides such as `HAI_CACHE_TYPE` or `HAI_CACHE_KEYPREFIX`. Use Redis for state shared across processes. The memory provider is local to one process.

`cache.createRedisReplay()` uses these Redis connection fields, including topology, authentication, and `keyPrefix`. It opens a dedicated connection. Set retention and entry limits in the factory options. [Set up replay](../function/cache.en.md#redis-replay)

<a id="configuration-fields"></a>

## Configuration reference

`type: memory` reads only `type`. The remaining fields apply to `type: redis`. Connection precedence is nonempty `url`, nonempty `cluster`, `sentinel`, then `host` and `port`. When switching, check for environment overrides such as an existing `HAI_CACHE_URL`.

| Field | Type and constraints | Requirement or default | Purpose |
| --- | --- | --- | --- |
| `type` | `memory` or `redis` | Required | Process memory or Redis. |
| `url` | String | Optional | A `redis://` or `rediss://` URL supplies credentials and database number. |
| `host` | String | `localhost` | Standalone host. |
| `port` | Integer 1–65535 | `6379` | Standalone port. |
| `password` | String | Optional | Password for standalone, Cluster or Sentinel-discovered data nodes. |
| `db` | Integer 0–15 | `0` | Standalone or Sentinel database. Cluster uses 0. |
| `cluster` | Node array | Optional | A nonempty list enables Cluster. |
| `cluster[].host` | String | Required per node | Startup host. |
| `cluster[].port` | Integer 1–65535 | Required per node | Startup port. |
| `sentinel` | Object | Optional | Discover the primary via Sentinel. |
| `sentinel.name` | String | Required with Sentinel | Monitored primary name. |
| `sentinel.sentinels` | At least one node | Required with Sentinel | Sentinel addresses. |
| `sentinel.sentinels[].host` | String | Required per node | Sentinel host. |
| `sentinel.sentinels[].port` | Integer 1–65535 | Required per node | Sentinel port. |
| `connectTimeout` | Nonnegative integer, ms | `10000` | Connection timeout. |
| `commandTimeout` | Nonnegative integer, ms | `5000` | Ordinary command timeout. The call's `timeout` controls server waits for `blpop` and `brpop`. |
| `keyPrefix` | String | Optional | Prefix for logical keys. The template uses `hai:`. |
| `tls` | Boolean | `false` | Enable TLS. |
| `maxRetries` | Nonnegative integer | `3` | Retry budget per request and initial cluster connection. Established clients keep reconnecting. |
| `retryDelay` | Nonnegative integer, ms | `50` | Exponential backoff with jitter. The base is at least 50 ms and the cap is 5 s. |
| `readOnly` | Boolean | `false` | Send `READONLY` on standalone or Sentinel data connections. Cluster manages roles and reads primaries by default. Redis ACLs control writes. |

## Configuration examples

Each YAML example can serve as `config/_cache.yml`. Choose the one that matches your deployment.

### Use Memory for local development

For single-process development or testing, store data in the application process and start it without a Redis service.

```yaml schema=@h-ai/cache:CacheConfigSchema
type: memory
```

### Connect to managed Redis by URL

When a managed service provides a connection URL, set `url` to that address. Here `rediss://` enables TLS and `/2` selects database 2. If authentication is required, set `HAI_CACHE_URL` privately in the server environment to the full URL with the service credentials.

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
url: 'rediss://redis.example.com:6380/2'
```

### Connect to standalone Redis with a key prefix

Use `host` and `port` to connect to standalone Redis. This example takes the password from the server environment and uses `keyPrefix` to store the application's `total` key as `orders:total`.

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
host: redis.internal
port: 6379
password: '${HAI_CACHE_PASSWORD}'
keyPrefix: 'orders:'
```

If staging uses a different endpoint, override the connection settings in that environment. Set `HAI_CACHE_PASSWORD` through the environment's secret configuration.

```dotenv
HAI_CACHE_HOST=redis.staging.internal
HAI_CACHE_PORT=6380
```

### Connect to Redis Cluster

List the startup nodes of an existing cluster under `cluster`. The client discovers the shards through these addresses and stores data in database 0. This example connects to an authenticated cluster.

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

### Discover the primary through Sentinel

Set `sentinel.name` to the primary name monitored by Sentinel. The application contacts the addresses in `sentinels` to look up the current primary, then authenticates to the data node using `password`. This example selects database 1.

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

### Apply and verify

Choose the connection using this priority order: non-empty `url`, non-empty `cluster`, `sentinel`, then `host`/`port`. URL mode uses the credentials in the URL. Reinitialize Cache after changing the connection or key prefix, then verify that a read or write reaches the intended backend.
