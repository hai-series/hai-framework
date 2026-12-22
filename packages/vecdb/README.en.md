# @h-ai/vecdb

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A vector database module with a unified `vecdb` object for LanceDB, pgvector, Qdrant, and Chroma.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/vecdb
```

[Dependencies and setup order](../../docs/usage/function/vecdb.en.md#module-dependencies) · [Store and search a record in a local vector database](../../docs/usage/function/vecdb.en.md#quick-start)

## Configuration Reference

Generated projects define the vector database type and its connection settings in `config/_vecdb.yml`. At startup, the application reads the file and passes the settings object to `vecdb.init(config)`.

See the [configuration reference](../../docs/usage/configuration/vecdb.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

| Task                          | Entry point               | Guide                                                      |
| ----------------------------- | ------------------------- | ---------------------------------------------------------- |
| Choose dimensions and metric  | `vecdb.collection.create` | [Usage](../../docs/usage/function/vecdb.en.md#collections) |
| Upsert a vector with metadata | `vecdb.vector.upsert`     | [Usage](../../docs/usage/function/vecdb.en.md#vectors)     |
| Retrieve document IDs         | `vecdb.vector.search`     | [Usage](../../docs/usage/function/vecdb.en.md#vectors)     |

[All APIs, parameters and examples](../../docs/usage/function/vecdb.en.md#api-reference)

## Data Structures

See the [data reference](../../docs/usage/data/vecdb.en.md) for collections, vectors, metadata, filters and provider storage layouts.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/vecdb test
```

> pgvector / Qdrant tests require Docker.

Source JSDoc follows the [shared conventions](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证): public examples use published entry points, and internal examples are checked in their module scope. After building, run `pnpm check:jsdoc --package vecdb`; compiling examples does not replace backend behavior tests.

## License

Apache-2.0
