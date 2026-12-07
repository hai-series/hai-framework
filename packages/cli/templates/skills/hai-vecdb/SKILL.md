---
name: hai-vecdb
description: "使用 @h-ai/vecdb 在 LanceDB、pgvector、Qdrant 或 Chroma 管理向量集合、写入与检索。"
---

# hai-vecdb

在服务端按 [后端配置](reference.md#使用步骤) 初始化后使用。先核对已有集合的维度和度量，再提交相同维度向量。部署多节点时选择合适的共享后端。初始化或数据端点权限失败应停止业务使用。

从 [集合及向量 API](reference.md#核心-api) 查看各 Provider 的写入、度量、元数据筛选和原子边界。跨后端的租户过滤优先用经过服务端授权的顶层字符串等值条件，写入、删除和扫描另行授权。

用 `vecdb.vector.scan(collection, { cursor, limit })` 分页核对 ID。首页省略 cursor，存在 `nextCursor` 就继续，即使该页没有 items。并发更新用多轮扫描收敛。测试当前后端的维度错误、空结果、连接失败及 [关闭和恢复](reference.md#关闭与失败恢复)。
