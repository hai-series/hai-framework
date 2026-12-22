# @h-ai/reldb

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

关系型数据库访问模块，通过统一的 `reldb` 对象访问 SQLite、PostgreSQL、MySQL。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/reldb
```

[依赖与接入顺序](../../docs/usage/function/reldb.md#module-dependencies) · [用内存 SQLite 建表、写入并分页查询](../../docs/usage/function/reldb.md#quick-start)

## 配置清单

生成的项目在 `config/_db.yml` 中设置数据库类型、地址和连接选项。应用启动代码读取该文件，把配置对象传给 `reldb.init(config)`。

在[模块配置清单](../../docs/usage/configuration/reldb.md)中查阅配置入口、默认值、取值限制和生效条件。

PostgreSQL `schema` — 预建的业务 schema，未指定时沿用连接默认搜索路径。

## 功能说明

`findAll({ orderBy, offset })` 会跳过指定条数并返回剩余记录，在 SQLite、PostgreSQL 和 MySQL 中均可省略 `limit`。

[查 API 清单](../../docs/usage/function/reldb.md#api-reference)，包含调用入口、输入、返回值和用法。

<a id="事务"></a>

[事务用法](../../docs/usage/function/reldb.md#事务)

MySQL 和 PostgreSQL 会淘汰事务状态不明的连接。提交结果未知时，先核对业务记录再决定是否重试。

`reldb.tx.wrapResult` 根据回调返回的业务结果提交或回滚，并在成功回滚后保留原业务错误。

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/reldb.md)，了解连接池、应用表、DDL 约定与事务状态。

## 开发测试

内置 Rust/WASM 处理标识符、DDL、CRUD、分页、事务状态、SQLite WAL 等待和诊断脱敏。Node 沿用现有数据库驱动。原生 Rust 支持 SQLite、PostgreSQL 和 MySQL，使用 `reldb.crud.table(config)?` 取得可执行仓储，事务内使用 `tx.crud()`。应用导入、配置和构建命令不变。详见 [Rust 接口与构建](../../rust/README.md)。

在仓库根目录执行。

```bash
pnpm --filter @h-ai/reldb test
```

> MySQL/PostgreSQL 测试需要 Docker。

源码 JSDoc 遵循[统一规范](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)：公开示例使用实际发布入口，内部示例在原模块作用域检查。构建后执行 `pnpm check:jsdoc --package reldb`；示例编译不代替真实后端行为验证。

## 许可证

Apache-2.0
