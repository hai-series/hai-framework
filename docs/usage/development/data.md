# 数据写读、事务与文件操作指南

[使用指南](../README.md) · [数据配置手册](../configuration/data.md)

以保存并读取一条订单为起点：RelDB保存权威数据，Cache承担缓存及部分共享状态，Storage保存文件，Datapipe处理文本。先区分缓存未命中/对象不存在与依赖故障，再决定重试或恢复。

## 本地开发的最小组合

按[数据配置](../configuration/data.md)为开发选择SQLite、`memory`和local，逐项校验并初始化；生产按共享状态要求使用网络后端。类型、默认值和TLS不在本页重复维护。

条件写缓存时另外检查 `data` 的布尔值。锁的持有者 ID 用于释放和续期；使用本地文件后端时，可以通过已授权的应用路由下载。

## 两次写入必须一起成功时

创建订单和扣减库存适合放在同一个事务中。一个事务只允许一次结束操作。`commit()` 或 `rollback()` 开始后，新查询和并发结束操作返回 `TRANSACTION_FAILED`。等待第一次结束的结果，再处理失败。

在 Node 项目中安装 RelDB，把下面的代码保存为 `rollback.mts`，运行 `node rollback.mts`。示例先插入一条订单，再用同一主键插入第二条。第二次写入失败，回调抛错后回滚第一条写入。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/reldb
```

```ts
import { reldb } from '@h-ai/reldb'
import process from 'node:process'

const ready = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!ready.success)
  throw new Error(ready.error.message)

try {
  const table = await reldb.sql.execute('CREATE TABLE example_orders (id TEXT PRIMARY KEY, title TEXT NOT NULL)')
  if (!table.success)
    throw new Error(table.error.message)

  // 先尝试插入 order-1，再用相同主键制造约束失败。
  const result = await reldb.tx.wrap(async (tx) => {
    const sql = 'INSERT INTO example_orders (id, title) VALUES (?, ?)'
    const saved = await tx.execute(sql, ['order-1', 'First order'])
    if (!saved.success)
      throw new Error(saved.error.message, { cause: saved.error })
    const duplicate = await tx.execute(sql, ['order-1', 'Duplicate order'])
    if (!duplicate.success)
      throw new Error(duplicate.error.message, { cause: duplicate.error })
  })
  if (result.success)
    throw new Error('Expected a duplicate-key failure')

  // 检查事务外的查询。回滚后，表中应有 0 行。
  const rows = await reldb.sql.query<{ id: string }>('SELECT id FROM example_orders')
  if (!rows.success)
    throw new Error(rows.error.message)
  if (rows.data.length !== 0)
    throw new Error('Expected the first insert to be rolled back')
  process.stdout.write(`Rows after rollback: ${rows.data.length}\n`)
}
finally {
  const closed = await reldb.close()
  if (!closed.success)
    throw new Error(closed.error.message)
}
```

终端应输出 `Rows after rollback: 0`。`reldb.tx.wrap()` 的回调正常返回时会提交，返回一个失败的 `HaiResult` 也属于正常返回。若要原样返回第二步的业务错误，用显式事务并检查 `rollback()` 或 `commit()` 的结果。 [RelDB 事务](../function/reldb.md#事务)

## PostgreSQL / MySQL 与 TLS

按[网络数据库和连接池](../configuration/data.md#数据库类型与地址)创建最小权限账号、隔离测试库和可信证书。注入Secret→校验→init→只读健康查询→再接业务。错误证书和超时应明确失败；池获取期限与SQL执行期限分开。

SQLite通过不能证明网络库/TLS通过。迁移前备份，MySQL DDL可隐式提交，步骤要可重入。DB结构和已写数据的恢复独立于容器回退。

## Redis 与 S3

Memory 的 KV、Hash、List、Set、ZSet 共用 key 命名空间。`exists/expire/expireAt/ttl/persist/keys/scan/del/type` 覆盖全部结构，期限到达后结构操作也立即视为不存在；del 按实际删除的逻辑 key 计数，错误类型的结构操作返回失败。

按[Redis](../configuration/data.md#缓存与共享状态)与[私有文件](../configuration/data.md#文件存储与临时签名)准备真实依赖，测试TTL、条件拒绝、并发锁、写读删、无权签名和过期下载。Cluster多键需同slot，单实例通过不代表集群行为。

批量删除即使HTTP200也可能部分失败，检查逐项回执；unknown先查对象真实状态再补偿。`publicUrl`不是访问控制；服务端先检查私有文件的访问权限，再提供短期签名。

开发/测试的 Local 文件与代际元数据一起备份；`.hai-storage-meta/` 是保留目录，不能作为业务 key。缺少有效元数据的读取会失败。写入先准备元数据再发布内容，具体提交和清理边界见 [Storage](../function/storage.md#api-概览)。

## 清洗和分块

按[文本参数](../function/datapipe.md#text-import-guide)选择清洗和边界，保留来源与顺序。分块失败不能继续`embedding`，原始材料保留用于追溯。

例如按字符切分 `abcdefghij`，`maxSize: 4`、`overlap: 0` 得到 `abcd`、`efgh`、`ij`；`overlap: 1` 得到 `abcd`、`defg`、`ghij`。重叠能保留相邻片段的上下文，也会增加嵌入和存储开销。
