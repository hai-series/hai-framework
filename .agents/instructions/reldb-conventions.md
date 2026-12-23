# @h-ai/reldb 模块规范

> 适用于 reldb 实现或使用方式的修改。

## 核心 API

- `reldb.ddl.*`：Schema 管理（createTable, dropTable, addColumn, createIndex, raw）
- `reldb.sql.*`：原生 SQL（query, get, execute, batch, queryPage）
- `reldb.crud.table()`：轻量级 CRUD
- `reldb.tx.wrapResult()`：按回调返回的 HaiResult 提交或回滚；`reldb.tx.wrap()` 只在回调抛错时回滚，`reldb.tx.begin()` 用于手动控制。
- `reldb.json.*`：JSON 路径操作（extract, set, insert, remove, merge）

## 错误码段位

`HaiReldbError` 定义见 `packages/reldb/src/reldb-types.ts`，code 为 `hai:reldb:<三位码>`。

## SQL 安全

- SQL 动态值必须参数化（`?`）；动态表/列/排序仅使用白名单或可信代码，不能把用户输入直接拼入 SQL
- 使用 `reldb.sql.query(sql, params)` 而非内联参数

## Repository 模式

- 业务仓库继承 `BaseReldbCrudRepository`
- 类名：`{Module}{Entity}Repository`
- 构造配置使用 `fields` 的 fieldName/columnName 映射、`def` 列定义与 select/create/update 标记；不要臆造 fieldMapping/toEntity/fromEntity 扩展方法
- 跨仓库事务：多个 Repository 共享同一 `tx` 句柄
- 表名规则以 module-conventions 为准：`hai_<module>_<feature>`、就近定义、不可配置
- 短检索键可用 `TEXT`，MySQL 映射为 `VARCHAR(255)`。长正文和序列化文本用 `LONGTEXT`，SQLite/PostgreSQL 映射为 `TEXT`。核对旧表列宽与显式升级步骤。
- Unix 毫秒列使用 `BIGINT`，不能依赖 SQLite 宽整数掩盖 PostgreSQL/MySQL 的普通 INTEGER 溢出；`TIMESTAMP` 经基类读取为 `Date`，类型声明须一致。
- 原始 BIGINT 返回类型依赖 driver；业务需要 number 时在仓库边界校验安全整数，拒绝精度丢失，并用真实 PostgreSQL/MySQL 验证时间比较。

## 缓存 key 约定（涉及 cache 时）

- 缓存 key 规则以 module-conventions 为准：`hai:<module>:<feature>`、就近定义、不可配置

## 详细 API 文档

完整用法见 `packages/reldb/README.md` 和 skill `hai-reldb`。
