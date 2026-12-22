# @h-ai/cache 数据结构

[简体中文](cache.md) · [English](cache.en.md) · [日本語](cache.ja.md) · [README](../../../packages/cache/README.md)

[最小接入](../function/cache.md#quick-start) · [接口参考](../function/cache.md#api-reference) · [配置](../configuration/cache.md)

<a id="cache-数据结构"></a>

应用可以用 Cache 保存订单总数、资料快照或等待处理的编号。例如同一任务的多个处理者可用锁凭据协调谁先执行，是否跨进程共享取决于后端。

模块不创建 SQL 表。使用 Redis 时，连接配置决定写到哪个 Redis 数据库。使用内存模式时，键和值只保存在本次运行的进程里，进程重启后清空。

<a id="cache"></a>

## 缓存

下表列出 Cache 的六类通用键和用于正文回放的 Redis Stream。业务决定普通键名和值。下面的普通业务键都以应用使用 `orders:` 前缀为例。

| 键或类别 | 用途 | 默认有效期与清理 |
| --- | --- | --- |
| [`kv`](#cache-cache-kv) | 临时保存一个值或更新计数。 | 默认无期限，可用 `ex`（秒）或 `px`（毫秒）写入，按旧值更新可使用 `keepTtl`。 |
| [`hash`](#cache-cache-hash) | 只读写资料所需的字段。 | 默认无期限。可给整键设过期时间。 |
| [`list`](#cache-cache-list) | 按顺序保存待处理项目。 | 默认无期限。可给整个列表设过期时间。 |
| [`set_`](#cache-cache-set) | 保存不重复的成员。 | 默认无期限。可给整个集合设过期时间。 |
| [`zset`](#cache-cache-zset) | 让成员可以按分数排序。 | 默认无期限。可给整个有序集合设过期时间。 |
| [`__lock:<key>`](#cache-cache-lock) | 短时间内让一个处理者持有业务锁。 | 默认 30 秒。用同一 `owner` 续期与释放。最终释放或过期时整键删除。 |
| [正文回放流](#redis-replay-stream) | 暂存按序号写入的文本片段，供断线续读。 | 按实例指定的 `ttlMs` 和 `maxLength` 过期、裁剪。 |

<a id="cache-cache-kv"></a>

### `kv`

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| 整个值 | JSON | — | 保存整份业务资料。键不存在时读到 `null`。 | `orders:profile:42` → `{"id":"user-42"}` |
| 计数 | `number` | — | 计数操作原子更新数值。 | `orders:total` → `3` |

<a id="example-data"></a>

#### 示例 · 临时保存一个数

用于暂存业务计数，减少反复计算；需要并发加减时使用 Cache 的原子计数操作。

```json
3
```

total 是业务自己取的名字，值 3 表示该业务计数为三；它不是 Cache 的全局键数量。

<a id="临时保存一份资料"></a>

#### 示例 · 临时保存一份资料

用于让后续请求复用已查询的用户资料，资料变化时由业务更新或删除。

```json
{
  "id": "user-42",
  "name": "Example"
}
```

这是 `user-42` 的示例资料。写入时设置 `ex: 60`，资料在写入 60 秒后到期。省略期限时，由应用按需更新或删除资料。

<a id="cache-cache-hash"></a>

### `hash`

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| fields | `string` → JSON | — | 字段名由应用指定，每项独立读写。 | `orders:profile-fields:42` → `{"status":"active"}` |

<a id="按字段修改资料"></a>

#### 示例 · 按字段修改资料

Hash 适合只更新资料中的某一项，而不重写整份对象。

```json
{
  "name": "Example",
  "status": "active"
}
```

name 和 status 是两个独立字段；期限作用于整条 Hash，不能只让 status 过期。

<a id="cache-cache-list"></a>

### `list`

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| elements | JSON array | — | 按序保存，允许重复值。 | `orders:queue` → `["order-41","order-42"]` |

<a id="按顺序保存待处理编号"></a>

#### 示例 · 按顺序保存待处理编号

List 用于按先后顺序放入、取出编号，允许相同值重复出现。

```json
[
  "order-42",
  "order-43"
]
```

order-42 排在 order-43 前面。仅有列表不保证任务只执行一次，可靠任务使用 Runner 等业务服务。

<a id="cache-cache-set"></a>

### `set_`

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| members | set of strings | — | 每个业务成员只保存一份，不保证顺序。 | `orders:tags` → `["paid","priority"]` |

<a id="保存不重复的成员"></a>

#### 示例 · 保存不重复的成员

Set 用于判断某个标签或成员是否存在，相同成员加入两次仍只保留一份。

```json
[
  "new",
  "paid"
]
```

示例集合含 new、paid；数组只是查看成员的方式，集合本身不保证顺序。

<a id="cache-cache-zset"></a>

### `zset`

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| member | `string` | — | 集合内唯一的成员标识。 | `order-42` |
| score | `number` | — | 成员的排序分数。键示例为 `orders:scores`。 | `99` |

<a id="按分数排列成员"></a>

#### 示例 · 按分数排列成员

ZSet 用于排行榜或按数值排序的集合，每个成员对应一个分数。

```json
[
  {
    "member": "user-42",
    "score": 8
  }
]
```

user-42 的分数为 8；score 是排序依据，不是成员出现次数。

<a id="cache-cache-lock"></a>

### `__lock:<key>`

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| owner | `string` | — | 首次取得锁时保存的凭据。业务键 `invoice-42` 对应 `__lock:invoice-42`。 | `<lock-token:redacted>` |
| depth | `integer` | `1` | 同一所有者持有次数超过一层时，记录在同一个字符串里。 | `<lock-token:redacted>\|2` |

移除 Hash、List、Set 或 ZSet 的最后一项时，整键及其有效期一并删除。以同名键新建集合时，默认没有过期时间。

读写时传入原始键名。例如配置 `keyPrefix: "orders:"` 后，`cache.kv.set("total", 3)` 的 Redis 键是 `orders:total`，扫描结果仍叫 `total`。删除、过期和检查是否存在都以整键为单位。Redis 集群只有把多个键放在同一哈希槽，才允许一次原子操作修改它们，可以用 `{order42}:items` 和 `{order42}:count` 这样的共同标签。批量清理前请确认匹配哪些键，避免碰到其他业务的数据。

<a id="短时间内由一个处理者持锁"></a>

#### 示例 · 短时间内由一个处理者持锁

逻辑键为 `__lock:invoice-42`。Redis 配置 `keyPrefix: 'orders:'` 时，存储键为 `orders:__lock:invoice-42`。Redis 与 Memory 都用一个字符串保存这把锁的所有者和持有层数。

首次获取 `invoice-42` 后，键值为返回的持锁凭据。下方用脱敏值展示所保存的字符串。默认租期从首次获取起算，为 30 秒。

```json
"<lock-token:redacted>"
```

持锁者用 `cache.lock.acquire('invoice-42', { owner })` 再次获取时，返回同一个 `owner` 并将层数加一，保留原到期时间。第二次获取后，键值如下。

```json
"<lock-token:redacted>|2"
```

第一次 `release` 的成功结果为 `data: true`，层数降为一，值恢复为单独的凭据，其他处理者仍需等待。再释放一次时，整键删除。续期需要同一 `owner`。到期时也会删除整键，和持有层数无关。业务最终写入仍需检查版本或唯一约束。

<a id="redis-replay-stream"></a>

### Redis Streams 正文回放

逻辑键由应用为每次执行生成，例如 `response:run-42`。配置 `keyPrefix: orders:` 后，实际键为 `orders:response:run-42`。同一 Redis 数据库中，各实例可用这个逻辑键续读。

| 值字段 | 类型 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- |
| Stream ID | `<sequence>-0` | 无 | 第一段序号为 `1`，后续依次递增 | `2-0` |
| `text` | `string` | 无 | 当前条目的正文片段 | `shipped` |

`replay.read(key, 1, 2)` 将这条记录映射为 `[{"sequence":2,"text":"shipped"}]`。成功追加新片段时重置 TTL，并保留最近 `maxLength` 条。重复序号保留原片段和当前到期时间。Replay 关闭时释放连接，Redis 中的键继续按 TTL 到期。[回放接口与完整示例](../function/cache.md#redis-replay)
