# @h-ai/scheduler

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Use `scheduler` for scheduled or manual jobs. Register an HTTP or trusted JavaScript handler, or supply the application's `hooks.onTaskExecute` at startup. The shared database stores definitions, execution receipts, and attempt logs.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/reldb](../reldb/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/scheduler
```

[Dependencies and setup order](../../docs/usage/function/scheduler.en.md#module-dependencies) · [Trigger an end-of-day job and read its result](../../docs/usage/function/scheduler.en.md#quick-start)

## Configuration Reference

Generated projects define how often to check for work and how long a worker owns a task in `config/_scheduler.yml`. At startup, the application reads the file and passes the settings object to `scheduler.init(config)`.

See the [configuration reference](../../docs/usage/configuration/scheduler.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

A rejected concurrent manual run returns `TASK_ALREADY_RUNNING`. A completed request with the same key returns the original receipt.

| Task                  | Entry point                     | Guide                                                               |
| --------------------- | ------------------------------- | ------------------------------------------------------------------- |
| Register a daily job  | `scheduler.register`            | [Usage](../../docs/usage/function/scheduler.en.md#task-definitions) |
| Trigger a run         | `scheduler.trigger`             | [Usage](../../docs/usage/function/scheduler.en.md#execution)        |
| Restore a missing log | `scheduler.execution.repairLog` | [Usage](../../docs/usage/function/scheduler.en.md#recovery)         |

[All APIs, parameters and examples](../../docs/usage/function/scheduler.en.md#api-reference)

## Data Structures

See the [data reference](../../docs/usage/data/scheduler.en.md) for tasks, execution logs, distributed leases and recovery state.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/scheduler test
```

Declaration JSDoc examples import real public entries. Internal repositories, the runner, compiler and cron helpers are marked as internal module context and are not root exports. Examples distinguish HaiResult, explicit cancellation rejection, and close returning Promise<void>; business status and log persistence remain separate, and log repair never reruns business work. Maintainers can run `node scripts/check-module-jsdoc.mjs --package scheduler` to check declaration coverage and real types. Compiling examples does not replace shared-database and independent-process validation.

## License

Apache-2.0
