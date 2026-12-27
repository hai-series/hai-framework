# @h-ai/cache 配置

[简体中文](cache.md) · [English](cache.en.md) · [日本語](cache.ja.md) · [README](../../../packages/cache/README.md)

[最小接入](../function/cache.md#quick-start) · [接口参考](../function/cache.md#api-reference) · [数据结构](../data/cache.md) · [配置项与归属](#configuration-fields)

<a id="cache-配置"></a>

<a id="configuration-entry"></a>

## 配置入口

生成的项目将缓存设置写在 `config/_cache.yml`。应用启动时通过 Core 读取缓存配置并传给 `cache.init()`。模板在未指定后端时采用 `memory`，并填写 `keyPrefix: 'hai:'`。生成的 `.env.prod` 将后端设为 Redis。用环境变量覆盖时使用 `HAI_CACHE_` 前缀，例如 `HAI_CACHE_TYPE` 或 `HAI_CACHE_KEYPREFIX`。见[配置来源和覆盖顺序](runtime.md#配置从哪里来)。

`type: memory` 把缓存放在当前进程，服务重启后数据消失。多台服务需要共用登录会话、任务锁或限流计数时，给它们配置同一套 Redis 和相同的业务键前缀。

正文回放通过 `cache.createRedisReplay()` 复用这些 Redis 连接字段，包括拓扑、认证和 `keyPrefix`。回放使用专用连接，期限和条数上限在工厂参数中指定。[回放接入](../function/cache.md#redis-replay)

<a id="configuration-fields"></a>

## 配置清单

`type: memory` 只读取 `type`。其余字段只在 `type: redis` 时生效。按非空 `url`、非空 `cluster`、`sentinel`、`host` 和 `port` 的顺序选择一种连接方式。切换时检查环境覆盖，特别是残留的 `HAI_CACHE_URL`。

| 配置项 | 类型与约束 | 必填或默认值 | 用途 |
| --- | --- | --- | --- |
| `type` | `memory` 或 `redis` | 必填 | 进程内缓存或 Redis。 |
| `url` | 字符串 | 可省略 | `redis://` 或 `rediss://` 完整地址，凭据和库编号从 URL 读取。 |
| `host` | 字符串 | `localhost` | 单机主机名。 |
| `port` | 整数 1–65535 | `6379` | 单机端口。 |
| `password` | 字符串 | 可省略 | 单机、Cluster 或 Sentinel 发现的数据节点密码。 |
| `db` | 整数 0–15 | `0` | 单机和 Sentinel 的逻辑库。Cluster 固定使用 0。 |
| `cluster` | 节点数组 | 可省略 | 非空时启用 Cluster。 |
| `cluster[].host` | 字符串 | 每个节点必填 | 启动节点地址。 |
| `cluster[].port` | 整数 1–65535 | 每个节点必填 | 启动节点端口。 |
| `sentinel` | 对象 | 可省略 | 经哨兵发现主节点。 |
| `sentinel.name` | 字符串 | 哨兵模式必填 | 受监控的主节点名称。 |
| `sentinel.sentinels` | 至少一个节点 | 哨兵模式必填 | 哨兵地址列表。 |
| `sentinel.sentinels[].host` | 字符串 | 每个节点必填 | 哨兵地址。 |
| `sentinel.sentinels[].port` | 整数 1–65535 | 每个节点必填 | 哨兵端口。 |
| `connectTimeout` | 非负整数，毫秒 | `10000` | 建连超时。 |
| `commandTimeout` | 非负整数，毫秒 | `5000` | 普通命令超时。`blpop`、`brpop` 的服务端等待由调用时的 `timeout` 控制。 |
| `keyPrefix` | 字符串 | 可省略 | 加在业务键前，模板选用 `hai:`。 |
| `tls` | 布尔值 | `false` | 开启 TLS。 |
| `maxRetries` | 非负整数 | `3` | 单请求重试预算及 Cluster 初次连接上限。已建立连接在断开后持续重试。 |
| `retryDelay` | 非负整数，毫秒 | `50` | 退避基数最小为 50 毫秒，指数退避加抖动，最多 5 秒。 |
| `readOnly` | 布尔值 | `false` | 单机或 Sentinel 数据连接发送 `READONLY`。Cluster 按角色管理，默认读主节点。写权限由 Redis ACL 决定。 |

<a id="configuration-examples"></a>

## 配置示例

以下每段 YAML 都可单独作为 `config/_cache.yml`。按应用使用的部署方式选择一段。

### 本机开发使用 Memory

单进程开发或测试可以将数据保存在应用进程内，启动时无需先启动 Redis。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: memory
```

### 通过 URL 连接托管 Redis

托管服务提供完整连接地址时，将地址填入 `url`。这里的 `rediss://` 启用 TLS，路径 `/2` 选择 2 号库。需要认证时，通过服务端私有环境注入 `HAI_CACHE_URL`，并使用包含服务凭据的完整 URL。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
url: 'rediss://redis.example.com:6380/2'
```

### 连接单机 Redis 并区分业务键

使用 `host` 和 `port` 连接单机 Redis。此例从服务端环境取密码，`keyPrefix` 让应用传入的 `total` 在 Redis 中存为 `orders:total`。

```yaml schema=@h-ai/cache:CacheConfigSchema
type: redis
host: redis.internal
port: 6379
password: '${HAI_CACHE_PASSWORD}'
keyPrefix: 'orders:'
```

预发布环境使用不同地址时，可以在该环境覆盖连接参数。`HAI_CACHE_PASSWORD` 由环境的密钥配置提供。

```dotenv
HAI_CACHE_HOST=redis.staging.internal
HAI_CACHE_PORT=6380
```

### 连接 Redis Cluster

在 `cluster` 中填写现有集群的启动节点。客户端通过这些地址发现各分片，数据存放在 0 号库。此例使用启用了数据节点认证的集群。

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

### 通过 Sentinel 发现主节点

`sentinel.name` 填写 Sentinel 监控的主节点名称。应用联系 `sentinels` 里的地址取得当前主节点，再用 `password` 认证到数据节点的连接。此例选择 1 号库。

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

### 生效与核对

Redis 连接地址的优先级为非空 `url` → 非空 `cluster` → `sentinel` → `host`/`port`。URL 模式使用 URL 自带的认证与库编号。Sentinel 模式的 `password` 用来连接发现的数据节点。修改地址或前缀后重新初始化模块，并使用读写或共享状态场景核对实际目标。
