# @h-ai/ai

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Call models from Node.js to cite documents, recall preferences and use authorized tools. Browsers use your application API. Run longer tasks in managed ACP sessions.

[Framework home](../../README.en.md) · [@h-ai/api-contract](../api-contract/README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/datapipe](../datapipe/README.en.md) · [@h-ai/reldb](../reldb/README.en.md) · [@h-ai/vecdb](../vecdb/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/ai
```

The example needs test credentials for Chat Completions.

[Dependencies and setup order](../../docs/usage/function/ai.en.md#module-dependencies) · [Send a message to a test model](../../docs/usage/function/ai.en.md#quick-start)

## Configuration Reference

Generated projects define model names, endpoints, and other model settings in `config/_ai.yml`. At startup, the application reads the file and passes the settings object to `ai.init(config, options)`.

See the [configuration reference](../../docs/usage/configuration/ai.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

Use `ai.prepareSchema()` to provision PostgreSQL or SQLite tables. `ai.init(config, { schemaMode: 'validate' })` checks the schema without DDL. Managed ACP uses UTC strings for approval and elicitation deadlines (`deadline`), receipt times (`acceptedAt`), and grant expiration times (`expiresAt`).

In browsers, `ai.resolveModelEntry`, `ai.resolveAudioModel` and `ai.resolveImageModel` use only the supplied configuration and arguments. Only the server falls back to environment variables.

Use `latestOnly` to fence older native database memory extractions per subject. PostgreSQL ranks text matches and network databases batch access counters. When a PostgreSQL worker is claiming a vector scan, other workers check again on the next poll. A2A commits snapshots and new events atomically and reads legacy inline journals.

[Private forms](../../docs/usage/function/ai.en.md#acp-replies) use `elicitations.respond` for one-time delivery to the original process. Receipts omit the input.

Shutdown stops new work first. If cleanup fails, `ai.close()` rejects. Call it again to resume at the failed step.

| Task                        | Entry point             | Guide                                                   |
| --------------------------- | ----------------------- | ------------------------------------------------------- |
| Read a model reply          | `ai.llm.chat`           | [Usage](../../docs/usage/function/ai.en.md#chat)        |
| Stream the reply            | `ai.llm.chatStream`     | [Usage](../../docs/usage/function/ai.en.md#streams)     |
| Retrieve published material | `ai.knowledge.retrieve` | [Usage](../../docs/usage/function/ai.en.md#knowledge)   |
| Expose registered tools     | `ai.tools.adapt`        | [Usage](../../docs/usage/function/ai.en.md#model-tools) |
| Resume a scoped session     | `ai.acp.scoped`         | [Usage](../../docs/usage/function/ai.en.md#acp)         |

[Managed ACP event delivery and replay](../../docs/usage/function/ai.en.md#acp-event-storage)

[MCP](../../docs/usage/function/ai.en.md#mcp) · [A2A](../../docs/usage/function/ai.en.md#a2a) · [ACP](../../docs/usage/function/ai.en.md#acp-resume) · [Audio](../../docs/usage/function/ai.en.md#audio) · [Image](../../docs/usage/function/ai.en.md#images)

[All APIs, parameters and examples](../../docs/usage/function/ai.en.md#api-reference)

## Data Structures

See the [data reference](../../docs/usage/data/ai.en.md) for the built-in DB Store, vector collections and native memory namespaces.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/ai typecheck
pnpm --filter @h-ai/ai lint
pnpm --filter @h-ai/ai test
pnpm --filter @h-ai/ai build
```

Public JSDoc examples import actual package entrypoints; internal factory examples are marked with their module context and compiled against real local declarations. Run `pnpm check:jsdoc --package ai` from the repository root to verify coverage and example types. Ordinary business calls check HaiResult; streams and the browser AudioClient retain their explicit throwing contracts.

## License

Apache-2.0
