# @h-ai/ai

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

The unified `ai` service provides LLM chat, image generation, tools, MCP, embeddings, memory, retrieval/RAG, knowledge bases, context management, file parsing, reranking, audio (ASR/TTS), A2A, and ACP. Initialize it with `ai.init()` on Node.js. Browsers access it through application APIs and clients.

[Tools](../tools/README.en.md) owns shared definitions and execution. `ai.tools.adapt` handles model protocols; `createBuiltinTools` wraps images, audio, document rewriting and an optional full website-video workflow. `createMcpTools/createBroker` reuse MCP. Factories do not call models immediately; the host configures enabled tools, resource permissions and Runner. See the [AI tools guide](../cli/templates/skills/hai-ai/tools.md) (Chinese).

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

Resume with `scoped.tasks.eventsPage()`. Node affinity requires `acpPolicy.allowNode`. Identical approvals and form replies return the original receipt for 24 hours. `session.steer` distinguishes a queued follow-up, pending acknowledgement and confirmed delivery.

[Browse the API list](../../docs/usage/function/ai.en.md#api-reference) for entry points, inputs, results and examples.
[Local parsing](../../docs/usage/function/ai.en.md#bounded-local-files) extracts private files in Node. Structured output supports a selected-field preview, and [browser recording](../../docs/usage/function/ai.en.md#browser-recording) shares microphone control and bounded WAV conversion.

- Publish chat streaming, memory edits, image generation, and speech through shared HTTP contracts. [Optional HTTP contracts](../../docs/usage/function/ai.en.md#http-contract-extensions)
- Use `await ai.audio.getCapabilities(...)` to check capabilities for speech models in the current catalog. [Node audio setup](../../docs/usage/function/ai.en.md#audio)
- Register an executor and publish A2A through Serv or Kit. The order assistant reads the partner’s identity and permissions through `ai.a2a.getCallerIdentity(context)` before querying orders for that caller. [Publish and call the order assistant](../../docs/usage/function/ai.en.md#a2a-http-example)
- Connect an agent through ACP and manage its workspaces and sessions. [ACP setup](../../docs/usage/function/ai.en.md#acp)
- Managed ACP sessions provide the workbench with tool activity, plans and interactive requests. [Events and interactions](../../docs/usage/development/ai-acp.md#managed-acp-interactions) · [Agent compatibility](../../docs/usage/development/ai-acp.en.md#agent-compatibility)

- Trusted hosts can use `ACPPlatformPolicy.openToolDisplay` to publish ordered display events during an authorized isolated text turn. [ACP](../../docs/usage/development/ai-acp.md#managed-tool-display)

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
