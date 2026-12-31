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

`core.tracing` propagates W3C context. On Node, `core.telemetry.init()` reads OTLP settings from `_core.yml`. Call `core.telemetry.close()` on shutdown.

| Task                       | Entry point        | Guide                                                          |
| -------------------------- | ------------------ | -------------------------------------------------------------- |
| Load and validate settings | `core.config.load` | [Usage](../../docs/usage/function/core.en.md#config-api)       |
| Log a business event       | `core.logger.info` | [Usage](../../docs/usage/function/core.en.md#logging-api)      |
| Return successful data     | `core.ok`          | [Usage](../../docs/usage/function/core.en.md#business-results) |

[All APIs, parameters and examples](../../docs/usage/function/core.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/core.en.md) for ownership of application configuration, locale, logging and request context.

[Worker threads](../../docs/usage/function/core.en.md#worker-api)

## Development and Testing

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
