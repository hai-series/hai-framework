# @h-ai/api-client

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A typed HTTP client for browsers, Node.js, and mobile apps. It calls endpoints using a shared oRPC/OpenAPI contract and supports credential storage, automatic refresh, application-layer encryption, and request observation. Supply Fetch through the runtime or inject a compatible implementation.

[Framework home](../../README.en.md) · [@h-ai/api-contract](../api-contract/README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/crypto](../crypto/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/api-client
```

Add `@h-ai/api-contract` as a direct dependency if the app imports its contract utilities.

[Dependencies and setup order](../../docs/usage/function/api-client.en.md#module-dependencies) · [Sign in, read your profile, and sign out](../../docs/usage/function/api-client.en.md#quick-start)

## Configuration Reference

The application reads runtime settings and passes the API address and options to `apiClient.init(config)` or an independent instance's `client.init(config)`. See [configuration sources](../../docs/usage/configuration/api-client.en.md) and [call options](../../docs/usage/function/api-client.en.md#call-options).

## Features

Outgoing requests carry a child span's `traceparent`. Use `tracing.propagateHeaders` to allow specific correlation headers. `ApiRequestRecord` records `requestId` and `traceId` separately. Each token refresh, retry, and SSE reconnection has its own request ID and span. After a retry, the record’s `requestId` identifies the last attempt.

Caller cancellation returns `CANCELLED`. A request deadline returns `TIMEOUT`. Observers can distinguish them by `errorCode`.

| Task                                    | Entry point                   | Guide                                                                |
| --------------------------------------- | ----------------------------- | -------------------------------------------------------------------- |
| Bind the shared contract                | `apiClient.create`            | [Usage](../../docs/usage/function/api-client.en.md#client-lifecycle) |
| Sign in and store tokens via a form     | `apiClient.createAuthActions` | [Usage](../../docs/usage/function/api-client.en.md#auth-actions)     |
| Manage credentials after direct sign-in | `apiClient.iam.auth.login`    | [Usage](../../docs/usage/function/api-client.en.md#password-sign-in) |

[All APIs, parameters and examples](../../docs/usage/function/api-client.en.md#api-reference)

## Data Structures

The application chooses token storage. The server stores sessions and business data. Callers decide whether to retain responses and observation records. See [data structures](../../docs/usage/data/api-client.en.md).

## Development and Testing

Run these commands from the repository root after installing workspace dependencies.

```bash
pnpm --filter @h-ai/api-client typecheck
pnpm --filter @h-ai/api-client test
```

## License

Apache-2.0
