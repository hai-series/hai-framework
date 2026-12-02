# @h-ai/tools-runner

[简体中文](./README.md) | [English](./README.en.md) | [日本語](./README.ja.md)

[Framework home](../../README.en.md) · [Tools](../tools/README.en.md) · [Runner](../runner/README.en.md) · [AI agents](../ai/README.en.md)

Tools Runner is the adapter between tools and Runner: it uses `@h-ai/tools` to define, validate, and authorize tools, and `@h-ai/runner` for the durable queue and pinned containers. It serves ACP/agent workbenches, HTTP routes, and AI built-in orchestration with resumable call receipts. Jobs, events, and results use Runner tables; artifact bytes live in host file access.

```text
ACP/agent workbench, HTTP routes, AI built-in orchestration
        │  catalog / submit / inspect / cancel / invoke
Tools Runner (service, catalog, two-phase authorization, receipt projection)
        │  tools.define / registry, runner.submit / get / events
@h-ai/tools  +  @h-ai/runner (RelDB, containers, capacity)
```

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
```

[Dependencies and setup order](../../docs/usage/function/tools-runner.en.md#module-dependencies) · [Submit a tool job, look it up by receipt, and cancel it](../../docs/usage/function/tools-runner.en.md#quick-start)

## Configuration Reference

Settings come in two layers: the service ID, tool set, enabled range, and authorization policy are `createService` arguments; container environments, nodes, capacity, and retention come from the injected Runner. [Tools Runner configuration](../../docs/usage/configuration/tools-runner.en.md) · [Runner configuration](../../docs/usage/configuration/runner.en.md)

## Features

[API reference](../../docs/usage/function/tools-runner.en.md#api-reference)

- `toolsRunner.createService(options)` turns a tool set into a service you can submit to, query, resume, and cancel. Catalog and authorization are separate, and both submit and execute check authorization. [Tool service](../../docs/usage/function/tools-runner.en.md#services)
- `toolsRunner.createJobTools(options)` assembles document, Office, OCR, browser, web, preview, and video container tools. The deployment prepares images and environment capabilities must match. [Container job tools](../../docs/usage/function/tools-runner.en.md#job-tools)
- `toolsRunner.runDocumentJob(input)` runs a fixed offline document job inside an existing Runner handler and returns text or an artifact once the container has closed. [Container job tools](../../docs/usage/function/tools-runner.en.md#job-tools)
- Nested orchestration: one outer tool can `invoke` several container jobs, for example `website_video` combining `web_capture` and `video_render`. [Video orchestration](../../docs/usage/function/tools-runner.en.md#website-video)
- Real integration: the agent application projects the service into workbench HTTP and MCP entry points, and agents inside ACP sessions call the same tools through an MCP broker. [Workbench integration](../../docs/usage/function/tools-runner.en.md#agent-workbench)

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
