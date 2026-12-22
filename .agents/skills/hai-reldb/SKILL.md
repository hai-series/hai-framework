---
name: hai-reldb
description: "使用 @h-ai/reldb 访问 SQLite、PostgreSQL 或 MySQL，编写 SQL、CRUD、DDL、事务和分页。"
---

# hai-reldb

按 [RelDB 使用路径](../../../packages/cli/templates/skills/hai-reldb/SKILL.md) 选择数据库操作。仓库内修改 SQL、表结构和三库行为时另按 [数据库规范](../../instructions/reldb-conventions.md) 验证实际 Provider、迁移和调用方。

Rust 使用 [RelDB 试点](../../../rust/README.md) 的同步接口。按特性选择 SQLite、PostgreSQL 或 MySQL，后两者由调用方配置驱动连接。`reldb.crud.table(config)?` 返回可执行仓储。手动事务 `reldb.tx.begin()?` 消费句柄提交或回滚，`wrapResult` 按返回值决定提交或回滚。事务内只用 `tx`、`tx.crud()` 或 `tx.ddl()`。Node 的数据库连接、Promise 和回调通过原有驱动桥接。变更后核对三种方言、分页绑定和事务失败清理。
