# @h-ai/datapipe

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A data processing pipeline module for text cleaning (`clean`), chunking (`chunk`), and composable pipelines (`pipeline`). Pure functions; no initialization required.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/datapipe
```

[Dependencies and setup order](../../docs/usage/function/datapipe.en.md#module-dependencies) · [Clean a long text and split it into searchable chunks](../../docs/usage/function/datapipe.en.md#quick-start)

## Configuration Reference

This module has no standalone runtime configuration file. See [file ownership](../../docs/usage/configuration/datapipe.en.md); arguments or response structures are in the [reference](../../docs/usage/function/datapipe.en.md#call-options).

## Features

| Task                   | Entry point         | Guide                                                       |
| ---------------------- | ------------------- | ----------------------------------------------------------- |
| Clean HTML             | `datapipe.clean`    | [Usage](../../docs/usage/function/datapipe.en.md#cleaning)  |
| Split text into chunks | `datapipe.chunk`    | [Usage](../../docs/usage/function/datapipe.en.md#chunking)  |
| Chain transforms       | `datapipe.pipeline` | [Usage](../../docs/usage/function/datapipe.en.md#pipelines) |

[All APIs, parameters and examples](../../docs/usage/function/datapipe.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/datapipe.en.md) for cleaning results, text chunks and application-owned storage.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/datapipe test
```

Source examples distinguish pure functions, synchronous HaiResult and asynchronous pipelines; see the [JSDoc conventions (Chinese)](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## License

Apache-2.0
