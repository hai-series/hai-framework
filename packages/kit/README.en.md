# @h-ai/kit

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Use `@h-ai/kit` for server requests and sessions in a same-origin SvelteKit app. Use `@h-ai/kit/client` in the browser and `@h-ai/kit/adapter` at build time. For a standalone server, see [Serv](../serv/README.en.md).

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/crypto](../crypto/README.en.md) · [@h-ai/iam](../iam/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/kit
```

Install Kit in an existing SvelteKit project.

[Dependencies and setup order](../../docs/usage/function/kit.en.md#module-dependencies) · [Add the hook to SvelteKit and return a readiness response](../../docs/usage/function/kit.en.md#quick-start)

The app starts and closes its dependencies. Verify identity with `iam.auth.verifyToken`. A nonempty token can be invalid.

## Configuration Reference

The Node server in a generated project reads its listening address and port from `HOST` and `PORT`. Pass the `http` and `transport` settings from `config/_kit.yml` to `kit.createHandle({ http, transport })`. For enabled transport, inject initialized Crypto, the server key ring, and the shared registration store. Set trusted proxies and access rules under `http`, and use an origin-root absolute pathname for `transport.keyExchangePath`.

See the [configuration reference](../../docs/usage/configuration/kit.en.md) for listener, trusted proxy, access control and transport settings and deployment examples. For a standalone HTTP service, see the [Serv configuration reference](../../docs/usage/configuration/serv.en.md).

Set request access, trusted proxies, and rate limiting under `http`. Supply a counter store when enabling `http.rateLimit`. [Rate-limit and reset example](../../docs/usage/function/kit.en.md#rate-limit-example)

With transport enabled, Kit encrypts the mounted contract API by default. When using a custom prefix, pass the same full path to the browser installer. [Reporting example under a subdirectory](../../docs/usage/function/kit.en.md#kit-custom-contract-transport)

## Features

`kit.createHandle` stores separate `requestId` and `traceId` values in `event.locals`. `kit.client.create` injects the child span's `traceparent` on same-origin requests. Both accept `tracing`.

Set `filterable: true, filterMultiple: true` on a `kit.crud.define` field for multiple selections. Read repeated keys with `URLSearchParams.getAll()` on the server.

Use `hint` to explain the expected format and `validation.message` to describe a failed constraint. For cross-field checks, `validation.validate(value, values)` reads the draft and returns a message or `undefined`. [Field rules and timestamps](../../docs/usage/function/ui.en.md#crud-field-rules)

Request bodies support asynchronous validation. Read field names and messages from `error.cause` in HTTP 400 validation responses.

| Task                                | Entry point                 | Guide                                                    |
| ----------------------------------- | --------------------------- | -------------------------------------------------------- |
| Resolve the session in server hooks | `kit.createHandle`          | [Usage](../../docs/usage/function/kit.en.md#hooks)       |
| Choose which actions to display     | `kit.guard.matchPermission` | [Usage](../../docs/usage/function/kit.en.md#kit-guard)   |
| Enforce server permissions          | `kit.guard.require`         | [Usage](../../docs/usage/function/kit.en.md#kit-guard)   |
| Handle endpoint failures            | `kit.handler`               | [Usage](../../docs/usage/function/kit.en.md#kit-handler) |

[All APIs, parameters and examples](../../docs/usage/function/kit.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/kit.en.md) for request context, cookies and application-owned persistence.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/kit test
```

## License

Apache-2.0
