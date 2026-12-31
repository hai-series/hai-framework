# @h-ai/reldb

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A relational database module with a unified `reldb` object for SQLite, PostgreSQL, and MySQL.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/reldb
```

[Dependencies and setup order](../../docs/usage/function/reldb.en.md#module-dependencies) · [Create a table, insert rows, and query a page in SQLite](../../docs/usage/function/reldb.en.md#quick-start)

## Configuration Reference

Generated projects define the database type, address, and connection options in `config/_db.yml`. At startup, the application reads the file and passes the settings object to `reldb.init(config)`.

See the [configuration reference](../../docs/usage/configuration/reldb.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

PostgreSQL `schema` — A provisioned schema. Omit to keep the connection default.

## Features

Query and transaction errors use the current trace ID when available. Use `traceId` to match sanitized logs with error responses and `requestId` for individual HTTP requests.

PostgreSQL defaults apply when `pool` is omitted. Acquisition and lock waits default to 10 seconds, statements to 60 seconds and the queue to 1,000 waiters. Use verified TLS for MySQL.

| Task                          | Entry point             | Guide                                                       |
| ----------------------------- | ----------------------- | ----------------------------------------------------------- |
| Create an orders table        | `reldb.ddl.createTable` | [Usage](../../docs/usage/function/reldb.en.md#schema)       |
| Read a page of rows           | `reldb.sql.queryPage`   | [Usage](../../docs/usage/function/reldb.en.md#sql)          |
| Commit or roll back by result | `reldb.tx.wrapResult`   | [Usage](../../docs/usage/function/reldb.en.md#transactions) |
| Merge a JSON object           | `reldb.json.merge`      | [Usage](../../docs/usage/function/reldb.en.md#json-fields)  |

[All APIs, parameters and examples](../../docs/usage/function/reldb.en.md#api-reference)

## Data Structures

Use `TEXT` for short keys, `LONGTEXT` for message bodies and `BIGINT` for epoch milliseconds. Change existing column types explicitly.

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/reldb.en.md) for connection pools, application tables, DDL conventions and transaction state.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/reldb typecheck
pnpm --filter @h-ai/reldb lint
pnpm --filter @h-ai/reldb build
pnpm --filter @h-ai/reldb test
```

> MySQL/PostgreSQL tests require Docker.

Source JSDoc follows the [shared conventions](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证): public examples use published entry points, and internal examples are checked in their module scope. After building, run `pnpm check:jsdoc --package reldb`; compiling examples does not replace backend behavior tests.

## License

Apache-2.0
