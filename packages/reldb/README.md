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

查询和事务失败优先使用当前链路的 `traceId`。用该编号关联脱敏日志和错误响应，`requestId` 单独标识 HTTP 请求。

PostgreSQL 即使省略 `pool` 也限制排队数量与等待时间。默认连接获取和锁等待各 10 秒，单条语句 60 秒，排队上限 1,000。MySQL 新连接使用可信 CA 和主机名校验。

<a id="事务"></a>

| 任务                   | 调用入口                | 专节                                                    |
| ---------------------- | ----------------------- | ------------------------------------------------------- |
| 定义订单表             | `reldb.ddl.createTable` | [用法](../../docs/usage/function/reldb.md#schema)       |
| 分页读取               | `reldb.sql.queryPage`   | [用法](../../docs/usage/function/reldb.md#sql)          |
| 根据业务结果提交或回滚 | `reldb.tx.wrapResult`   | [用法](../../docs/usage/function/reldb.md#transactions) |
| 合并 JSON 对象         | `reldb.json.merge`      | [用法](../../docs/usage/function/reldb.md#json-fields)  |

[全部接口、参数与示例](../../docs/usage/function/reldb.md#api-reference)

## 数据结构

短键用 `TEXT`，长正文用 `LONGTEXT`，Unix 毫秒用 `BIGINT`。已有表需要显式变更列类型。

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/reldb.md)，了解连接池、应用表、DDL 约定与事务状态。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/reldb typecheck
pnpm --filter @h-ai/reldb lint
pnpm --filter @h-ai/reldb build
pnpm --filter @h-ai/reldb test
```

> MySQL/PostgreSQL 测试需要 Docker。

源码 JSDoc 遵循[统一规范](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)：公开示例使用实际发布入口，内部示例在原模块作用域检查。构建后执行 `pnpm check:jsdoc --package reldb`；示例编译不代替真实后端行为验证。

## 许可证

Apache-2.0
