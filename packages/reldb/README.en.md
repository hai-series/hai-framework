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

`findAll({ orderBy, offset })` skips the specified number of rows and returns the rest. You can omit `limit` in SQLite, PostgreSQL, and MySQL.

[Browse the API list](../../docs/usage/function/reldb.en.md#api-reference) for entry points, inputs, results and examples.

MySQL and PostgreSQL discard connections with an uncertain transaction state. If the commit outcome is unclear, check the business record before retrying.

`reldb.tx.wrapResult` commits or rolls back according to the callback's business result and preserves the original business error after a successful rollback.

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/reldb.en.md) for connection pools, application tables, DDL conventions and transaction state.

## Development and Testing

Built-in Rust/WASM handles identifiers, DDL, CRUD, pagination, transaction state, SQLite WAL waits and diagnostic redaction. Node keeps the existing drivers. Native Rust supports SQLite, PostgreSQL and MySQL. Use `reldb.crud.table(config)?` to execute repository methods and `tx.crud()` inside a transaction. Application imports, configuration and build commands stay the same. See [Rust APIs and builds](../../rust/README.en.md).

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/reldb test
```

> MySQL/PostgreSQL tests require Docker.

Source JSDoc follows the [shared conventions](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证): public examples use published entry points, and internal examples are checked in their module scope. After building, run `pnpm check:jsdoc --package reldb`; compiling examples does not replace backend behavior tests.

## License

Apache-2.0
