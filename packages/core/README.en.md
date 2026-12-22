# @h-ai/core

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

`@h-ai/core` is the shared foundation of Hai Framework. It gives applications and framework modules consistent configuration, errors, logging, and internationalization. Utilities work directly; call `core.init()` when a Node application needs file configuration.

[Framework home](../../README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/core
```

[Dependencies and setup order](../../docs/usage/function/core.en.md#module-dependencies) · [Load configuration and set up logging in a Node app](../../docs/usage/function/core.en.md#quick-start)

## Configuration Reference

Call `core.init({ configDir: './config' })` at Node startup to read application metadata and logging settings from `config/_core.yml`. [Serv](../../docs/usage/configuration/serv.en.md) or [Kit](../../docs/usage/configuration/kit.en.md) reads its request policy when it creates the HTTP service.

See the [configuration reference](../../docs/usage/configuration/core.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

[Configuration API](../../docs/usage/function/core.en.md#config-api) · [All Core APIs](../../docs/usage/function/core.en.md#api-reference)

The logger masks labeled session IDs, access keys and S3 signing credentials. Supply unlabeled secrets explicitly when sanitizing text.

Valid JSON object/array strings in log context are expanded and redacted before output and log observation. See [logging](../../docs/usage/function/core.en.md#logging-api) for usage and limits.

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/core.en.md) for ownership of application configuration, locale, logging and request context.

[Worker threads](../../docs/usage/function/core.en.md#worker-api)

## Development and Testing

Node and browser entries use Rust/WASM for IDs, text, collections, date formatting, permissions, redaction rules, public errors, validation messages and task scheduling. Node also delegates access policies, rate limits and configuration merging to Rust. Native callers can use utilities directly or load YAML and watch files with `core.init(CoreOptions)`. Use `core.worker.start` for a dedicated native thread or `core.worker.createPool` for a pool. Application imports, configuration and build commands stay the same. See [Rust APIs and builds](../../rust/README.en.md).

Run from the repository root (use `pnpm.cmd` in PowerShell):

```bash
pnpm --filter @h-ai/core typecheck
pnpm --filter @h-ai/core lint
pnpm --filter @h-ai/core build
pnpm --filter @h-ai/core test
```

See the [module JSDoc conventions](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) for declaration and example checks.

## License

Apache-2.0
