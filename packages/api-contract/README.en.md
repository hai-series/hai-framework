# @h-ai/api-contract

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Public HTTP API contracts for hai-framework, with oRPC contract + Zod as the single source of truth.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/api-contract zod@^4
```

[Dependencies and setup order](../../docs/usage/function/api-contract.en.md#module-dependencies) · [Define the path and types for a report status endpoint](../../docs/usage/function/api-contract.en.md#quick-start)

## Configuration Reference

The application declares its contracts in code. The host reads the HTTP prefix and transport settings. See the [configuration reference](../../docs/usage/configuration/api-contract.en.md).

## Features

Serv and Kit provide `traceId` and `requestId` in `HttpContractContext`. When present, a public error’s `traceId` must contain 32 lowercase hexadecimal digits with at least one nonzero digit. Use `requestId` to identify a single HTTP request.

Send only changed fields to `PUT /auth/me`. Omit `email` to keep the current address or send an empty string to clear it. Profile updates by users and administrators merge `metadata` by key. Send `{ metadata: { theme: 'dark' } }` to keep other preferences or `{ metadata: { theme: null } }` to remove the theme. Profile updates reject `avatar` and `avatarUrl`. Use the dedicated upload endpoint for avatars.

`FeedbackListInputSchema` accepts `search` and optional Unix millisecond bounds `startTime` and `endTime`. When supplied together, the start must precede the end.

| Task                          | Entry point                        | Guide                                                                 |
| ----------------------------- | ---------------------------------- | --------------------------------------------------------------------- |
| Define requests and responses | `apiContract.route`                | [Usage](../../docs/usage/function/api-contract.en.md#declare-routes)  |
| Compose routes                | `apiContract.create`               | [Usage](../../docs/usage/function/api-contract.en.md#compose-domains) |
| Size feedback requests        | `apiContract.feedbackRequestBytes` | [Usage](../../docs/usage/function/api-contract.en.md#feedback-budget) |

[All APIs, parameters and examples](../../docs/usage/function/api-contract.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/api-contract.en.md) for public HTTP payloads and persistence ownership.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/api-contract test
pnpm --filter @h-ai/api-contract typecheck
```

Schemas, inferred types and composition helpers include typechecked examples; see the [JSDoc conventions (Chinese)](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证). Schema samples use validated local data and do not prove provider execution.

## License

Apache-2.0
