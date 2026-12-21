# @h-ai/runner

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Runner executes managed agent workers and tool jobs on Node.js. API nodes submit work, read status, and request cancellation. Executor nodes claim work and own its containers. A relational database shares tasks, leases, events, and execution results.

[Framework home](../../README.en.md) · [Relational database](../reldb/README.en.md) · [AI agents](../ai/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/runner @h-ai/reldb
```

[Dependencies and setup order](../../docs/usage/function/runner.en.md#module-dependencies) · [Submit a monthly report job and read its progress and result](../../docs/usage/function/runner.en.md#quick-start)

## Configuration Reference

At startup, use `runner.init(options)` to decide whether this node executes tasks, which container environments it may use, and how long to keep completed tasks. Disable execution on nodes that only submit and query tasks.

See the [configuration reference](../../docs/usage/configuration/runner.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

`maxEventBytes` (512 KiB) UTF-8 JSON bytes per event. On `EVENT_LIMIT`, send a summary and reference.

## Features

On a trusted server, read submitted input with the receipt using `runner.getWithInput` or page through every state with `runner.listInputs`. Jobs expire automatically by default. With `retentionMode: 'manual'`, the application calls `runner.purge` with the saved execution token. [Read inputs and remove jobs](../../docs/usage/function/runner.en.md#stored-inputs)

Use a fresh Runner database for this release. Initialization does not migrate older tables to add `execution_token` and `manual_retention`. All API and execution nodes sharing a database must use the same schema. Keep older nodes on a separate database.

Use `runner.eventsPage()` to resume with an execution token. Reset local progress on `cursorExpired`. Before shutdown call `runner.drain()` and wait until `runner.nodes()` reports zero active tasks for that generation. Query `runner.stats()` for queue and retention metrics.

[Browse the API list](../../docs/usage/function/runner.en.md#api-reference) for entry points, inputs, results and examples.

- Submit, query, resume, and cancel: jobs live in a shared database. After a disconnect, continue from the execution ID or idempotency key.
- Separate deployment: API nodes only submit; executors claim jobs and write results back. After a restart, an executor reconciles unsettled jobs by `nodeId`.
- Isolation: run a command in a fixed image with resource limits, then read an `/output` artifact or capture a workspace snapshot.
- Tool jobs and warm pools: reserve separate concurrency and resources for frequent tools and start containers in advance. Reconcile a lost job on its original node to release capacity.
- An authorized single-turn Codex task gets a private, rootless Podman test engine and a bounded filesystem. [Setup and acceptance](../../docs/usage/development/ai-acp.md#nested-rootless-podman)

## Data Structures

See the [data reference](../../docs/usage/data/runner.en.md) for persistent tasks, execution leases, events, workspaces and artifacts.

## Development and Testing

Run from the repository root (use `pnpm.cmd` in PowerShell). SQLite covers task flow, PostgreSQL and MySQL cover shared ownership, and Podman/Docker cover actual container limits, cancellation, and artifacts. Set `HAI_TEST_CONTAINER_ENGINE` to choose the container engine. Database tests also need a Docker-compatible Testcontainers endpoint. Set `HAI_TEST_RUNNER_ARTIFACT_IMAGE` to a prebuilt tool test image to enable artifact and cross-node warm-pool tests.

```sh
pnpm --filter @h-ai/runner typecheck
pnpm --filter @h-ai/runner lint
pnpm --filter @h-ai/runner build
pnpm --filter @h-ai/runner test
```

## License

Apache-2.0
