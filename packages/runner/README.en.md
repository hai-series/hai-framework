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

`eventStorage.mode` defaults to `internal`. Inject `eventSink` on API and Worker nodes for external events. [Delivery and recovery](../../docs/usage/function/runner.en.md#event-delivery)

`maxEventBytes` (512 KiB) UTF-8 JSON bytes per event. On `EVENT_LIMIT`, send a summary and reference.

## Features

Absolute timestamps in execution receipts, events, external deliveries, heartbeats and statistics use `YYYY-MM-DDTHH:mm:ss.SSSZ`. PostgreSQL and SQLite store UTC text. MySQL columns retain milliseconds. Initialization rejects incompatible tables and never converts existing data.

Independent root submissions use 16 subject-based partitions. Capacity boundaries, child tasks, reuse and external events retain shared coordination. Match queue limits and drain old writers before upgrading.

On PostgreSQL, background renewals, event writes and settlement for a single execution commit in order. Different executions can settle in parallel with ordinary root job claims. Expiry checks skip locked rows, retain their slots and check database time again after the lock is available.

| Task                               | Entry point               | Guide                                                          |
| ---------------------------------- | ------------------------- | -------------------------------------------------------------- |
| Submit a report                    | `runner.submit`           | [Usage](../../docs/usage/function/runner.en.md#tasks)          |
| Resume events                      | `runner.eventsPage`       | [Usage](../../docs/usage/function/runner.en.md#tasks)          |
| Remove manually retained records   | `runner.purge`            | [Usage](../../docs/usage/function/runner.en.md#stored-inputs)  |
| Check drain progress by generation | `runner.nodes`            | [Usage](../../docs/usage/function/runner.en.md#drain)          |
| Reconcile an unknown job           | `runner.reconcileUnknown` | [Usage](../../docs/usage/function/runner.en.md#reconciliation) |

Use `runner.getWithInput` on a trusted server for original inputs. Before upgrading, see [Drain a node](../../docs/usage/operations/nodes.en.md) · [Podman](../../docs/usage/development/ai-acp.en.md#nested-rootless-podman)

[All APIs, parameters and examples](../../docs/usage/function/runner.en.md#api-reference) · [Check for committed writes after a failed job](../../docs/usage/data/runner.en.md#event-write-failure)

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
