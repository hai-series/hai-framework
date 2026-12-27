# @h-ai/reach

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A notification module supporting multiple providers (email, SMS, API callbacks) at once. Templates bind to providers for scenario-based routing. Includes do-not-disturb (DND) policies and configuration-defined templates.

[Framework home](../../README.en.md) · [@h-ai/cache](../cache/README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/reldb](../reldb/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/reach
```

[Dependencies and setup order](../../docs/usage/function/reach.en.md#module-dependencies) · [Send a test notification through the console provider](../../docs/usage/function/reach.en.md#quick-start)

## Configuration Reference

Generated projects define delivery channels, templates, quiet hours, and retry rules in `config/_reach.yml`. At startup, the application reads the file and passes the settings object to `reach.init(config)`.

See the [configuration reference](../../docs/usage/configuration/reach.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

`queue.concurrency` bounds delayed deliveries per node. A shared lock coordinates expiry maintenance. Workers claim individual rows. Budget for all replicas and reconcile uncertain deliveries before retrying.

If a provider fails to close, `reach.close()` rejects. Call it again to retry only outstanding providers.

| Task                            | Entry point                  | Guide                                                   |
| ------------------------------- | ---------------------------- | ------------------------------------------------------- |
| Send a notification             | `reach.send`                 | [Usage](../../docs/usage/function/reach.en.md#sending)  |
| Inspect delivery attempts       | `reach.queue.get`            | [Usage](../../docs/usage/function/reach.en.md#queue)    |
| Reconcile an uncertain delivery | `reach.queue.resolveUnknown` | [Usage](../../docs/usage/function/reach.en.md#recovery) |

[All APIs, parameters and examples](../../docs/usage/function/reach.en.md#api-reference)

## Data Structures

Message and template bodies, `vars_json` and `extra_json` use `LONGTEXT`. [Check existing column widths before upgrading](../../docs/usage/getting-started/build.en.md#stored-text-and-time).

See the [data reference](../../docs/usage/data/reach.en.md) for notification jobs, results, dead letters, idempotency records and shared locks.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/reach typecheck
pnpm --filter @h-ai/reach lint
pnpm --filter @h-ai/reach build
pnpm --filter @h-ai/reach test
```

`tests/reach-repository-send-log-databases.test.ts` starts isolated PostgreSQL 16.15 / MySQL 8.4.11 containers through Testcontainers and removes them afterward. A reachable Docker API is required. For Podman, point `DOCKER_HOST` at its compatible socket; rootless environments can set `TESTCONTAINERS_RYUK_DISABLED=true` as required by Testcontainers.

## License

Apache-2.0
