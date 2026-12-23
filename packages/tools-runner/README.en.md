# @h-ai/tools-runner

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tools Runner is the adapter between tools and Runner: it uses `@h-ai/tools` to define, validate, and authorize tools, and `@h-ai/runner` for the durable queue and pinned containers. It serves ACP/agent workbenches, HTTP routes, and AI built-in orchestration with resumable call receipts. Jobs, events, and results use Runner tables; artifact bytes live in host file access.

[Framework home](../../README.en.md) · [Tools](../tools/README.en.md) · [Runner](../runner/README.en.md) · [AI agents](../ai/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
```

[Dependencies and setup order](../../docs/usage/function/tools-runner.en.md#module-dependencies) · [Submit a tool job, look it up by receipt, and cancel it](../../docs/usage/function/tools-runner.en.md#quick-start)

## Configuration Reference

Settings come in two layers: the service ID, tool set, enabled range, and authorization policy are `createService` arguments; container environments, nodes, capacity, and retention come from the injected Runner. [Tools Runner configuration](../../docs/usage/configuration/tools-runner.en.md) · [Runner configuration](../../docs/usage/configuration/runner.en.md)

## Features

[Browser sessions](../../docs/usage/function/tools-runner.en.md#browser-session) use `toolsRunner.createBrowserSessionTools` with an isolated browser supplied by the host.

With an explicit idempotency key, cancelling a wait leaves the shared job active. Use the receipt to inspect or cancel it.

| Task                        | Entry point                 | Guide                                                          |
| --------------------------- | --------------------------- | -------------------------------------------------------------- |
| Create a tool service       | `toolsRunner.createService` | [Usage](../../docs/usage/function/tools-runner.en.md#services) |
| Submit and keep the receipt | `service.submit`            | [Usage](../../docs/usage/function/tools-runner.en.md#services) |
| Resume from the receipt     | `service.inspect`           | [Usage](../../docs/usage/function/tools-runner.en.md#services) |
| Request cancellation        | `service.cancel`            | [Usage](../../docs/usage/function/tools-runner.en.md#services) |

[All APIs, parameters and examples](../../docs/usage/function/tools-runner.en.md#api-reference)

## Data Structures

No new tables: tool jobs reuse Runner executions, events, idempotency records, and the coordination row; receipts and `ToolRun` are runtime projections, and artifact bytes live in host storage. [Tool receipts and data boundaries](../../docs/usage/data/tools-runner.en.md) · [Runner persistence](../runner/README.en.md)

## Development and Testing

Run from the repository root (use `pnpm.cmd` in PowerShell). Unit tests cover the service, idempotency, and container jobs; real container jobs need Podman or Docker and built job images.

```sh
pnpm --filter @h-ai/tools-runner typecheck
pnpm --filter @h-ai/tools-runner lint
pnpm --filter @h-ai/tools-runner build
pnpm --filter @h-ai/tools-runner test
```

## License

Apache-2.0
