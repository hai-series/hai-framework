# 数据、事务与附件

订单状态和库存写入 RelDB，短暂的统计查询结果可以放 Cache，凭证内容放 Storage。把数据库中的订单和附件记录作为权限及状态的依据。列表缓存和下载地址都由这些记录派生。

<a id="order-transaction"></a>

## 创建订单时同时扣减库存

在已初始化 RelDB 的服务端使用下例。它假设数据库迁移已创建 `orders(id, status)` 和 `stock(sku, available)`，两个编号是各自表的主键。`orderId` 由应用创建，`sku` 先由业务输入校验。SQL 使用 `?`，适用于 SQLite 和 MySQL。PostgreSQL 的原生参数标记见 RelDB 参考。该片段为单品单件订单，实际订单明细和应用审计若要求一起提交，也走同一个事务。

```ts
import { reldb } from '@h-ai/reldb'

export function createOrder(orderId: string, sku: string) {
  return reldb.tx.wrap(async (tx) => {
    // 先用参数化 SQL 写订单。数据库错误会退出回调，触发回滚。
    const saved = await tx.execute(
      'INSERT INTO orders (id, status) VALUES (?, ?)',
      [orderId, 'pending'],
    )
    if (!saved.success)
      throw new Error(saved.error.message, { cause: saved.error })

    // 只有库存大于 0 才能扣减，零行受影响也要中止事务。
    const reserved = await tx.execute(
      'UPDATE stock SET available = available - 1 WHERE sku = ? AND available > 0',
      [sku],
    )
    if (!reserved.success)
      throw new Error(reserved.error.message, { cause: reserved.error })
    if (reserved.data.changes !== 1)
      throw new Error('Stock unavailable')

    return { orderId }
  })
}
```

调用方检查事务返回的 `success`。先用库存为 1 的商品创建订单，应读到一条待处理订单和剩余库存 0。再用一个新订单编号请求同一商品，事务应失败，订单表仍只有第一条记录。若回调只是正常返回失败对象，`wrap` 仍会尝试提交。应用需要保留特定业务错误时，可显式开启事务并检查回滚结果。 [SQL 参数和事务](../function/reldb.md)

## 缓存显示数据

可以用 `cache.kv.set('orders:summary:day', summary, { ex: 60 })` 缓存整个站点都可查看的示例汇总，`summary` 是应用已查得的可序列化统计结果。按用户或租户授权的统计，缓存键也包含对应的授权范围。读取时先检查 `success`，成功且 `data === null` 表示未命中，回源数据库。启用 `nx` 时还需处理 `data === false`，这个结果表示原值保留。写订单后按实际一致性要求使相关缓存失效。 [Cache 读写和条件写入](../function/cache.md)

已初始化 Cache 后，可以把下例用于同一租户的订单汇总预热。如果两个请求同时试着填充缓存，只有成功写入的请求收到 `success: true, data: true`。

```ts
import { cache } from '@h-ai/cache'

export function cacheDailySummary(
  tenantId: string,
  summary: { pending: number, shipped: number },
) {
  // 租户 ID 来自可信会话，示例汇总租户内可见的订单。
  const key = `orders:tenant:${tenantId}:daily-summary`
  // 保存 60 秒。nx 让已存在的汇总保留到过期或主动失效。
  return cache.kv.set(key, summary, { ex: 60, nx: true })
}
```

<a id="private-attachments"></a>

## 只给有权的用户发下载链接

为每个附件保存应用生成的对象键，并在数据库记录所属订单。下例用于已配置私有对象存储的服务端。宿主从可信会话取得 `userId`，实现 `findAuthorizedKey` 的订单和附件查询后再调用。Local 后端可用应用已授权的下载路由提供文件。 [Storage 配置](../configuration/storage.md)

```ts
import { core, HaiCommonError } from '@h-ai/core'
import { storage } from '@h-ai/storage'

export async function createReceiptLink(
  userId: string,
  orderId: string,
  findAuthorizedKey: (userId: string, orderId: string) => Promise<string | null>,
) {
  // 用服务端已认证的用户查订单凭证，由数据库返回键。
  const key = await findAuthorizedKey(userId, orderId)
  if (!key)
    return core.err(HaiCommonError.NOT_FOUND)

  // 成功返回五分钟的临时下载地址，签名失败返回原错误。
  return storage.presign.getUrl(key, { expiresIn: 300 })
}
```

测试附件存在且可下载、其他账号得不到链接、已过期的链接不能使用。短期链接在有效期内可由持有者使用，签发后应避免进入日志。批量删除时检查每个对象的回执，结果不明时先核对存储状态。 [签名下载与逐项结果](../function/storage.md)

## 从本机换到共享后端

本机可用 SQLite、内存 Cache 和本地文件。多节点要给订单、会话和附件配置共享后端，并从两台应用实例交叉验证写后读、会话撤销和对象授权。迁移前验证备份能恢复，容器回退与数据恢复分别演练。要把凭证或政策文档用于检索，可先用 Datapipe 清洗、分块并保留原文出处，再接 [AI 检索](ai.md#policy-retrieval)。 [数据配置](../configuration/data.md) · [Datapipe 文本导入](../function/datapipe.md#text-import-guide)
