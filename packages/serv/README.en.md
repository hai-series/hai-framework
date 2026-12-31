# @h-ai/serv

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

hai-framework's API service runtime: a stable public HTTP App abstraction that mounts `@h-ai/api-contract` contracts as cross-platform HTTP APIs. Hono is an internal implementation detail.

Import `serv` from `@h-ai/serv`. Use `serv.createApp()` to create the HTTP app and `serv.listen()` to start the listener. If you write your own wrapper, import its `ServFunctions` type from the same entry.

[Framework home](../../README.en.md) · [@h-ai/ai](../ai/README.en.md) · [@h-ai/api-contract](../api-contract/README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/crypto](../crypto/README.en.md) · [@h-ai/iam](../iam/README.en.md) · [@h-ai/storage](../storage/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/serv @h-ai/api-contract
```

[Dependencies and setup order](../../docs/usage/function/serv.en.md#module-dependencies) · [Assemble an HTTP app and check its health response](../../docs/usage/function/serv.en.md#quick-start)

## Configuration Reference

Generated projects set HTTP options, the listening address, and the port in `config/_serv.yml`. At startup, pass the HTTP options, contract, and handlers to `serv.createApp(options)`. Pass the returned application, address, and port to `serv.listen()`.

Use `http.access` and `http.trustedProxies` for access rules and trusted proxies. With transport encryption enabled, `transport.keyExchangePath` is an origin-root absolute pathname and defaults to `/api/v1/_hai/key-exchange`.

See the [configuration reference](../../docs/usage/configuration/serv.en.md) for listener, HTTP, CORS and transport settings and deployment examples. For a SvelteKit site, see the [Kit configuration reference](../../docs/usage/configuration/kit.en.md).

Set request access, trusted proxies, and rate limiting under `http`. Supply a counter store when enabling `http.rateLimit`. [Rate-limit and reset example](../../docs/usage/function/serv.en.md#rate-limit-example)

## Features

`serv.createApp({ tracing, … })` starts a server span per request. `X-Request-Id` identifies the request. `X-Trace-Id` matches the trace in logs, errors and audit records.

Pass `readiness(signal)` to `serv.createApp`. `/health` reports liveness. `/ready` combines dependency and rate limit store probes, returns 503 on failure and recovers after two successes.

Both feedback list procedures use the same filter contract. `FeedbackListInputSchema` accepts `search` and optional Unix millisecond bounds `startTime` and `endTime`. When supplied together, the start must precede the end.

| Task                  | Entry point                  | Guide                                                               |
| --------------------- | ---------------------------- | ------------------------------------------------------------------- |
| Assemble the HTTP app | `serv.createApp`             | [Usage](../../docs/usage/function/serv.en.md#http-app)              |
| Mount the contract    | `serv.createContractHandler` | [Usage](../../docs/usage/function/serv.en.md#serv-contract-handler) |
| Listen on a port      | `serv.listen`                | [Usage](../../docs/usage/function/serv.en.md#listen-api)            |
| Connect a Fetch host  | `serv.toFetch`               | [Usage](../../docs/usage/function/serv.en.md#fetch-api)             |

[All APIs, parameters and examples](../../docs/usage/function/serv.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/serv.en.md) for where session cookies, static files and request data are stored.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/serv test
pnpm --filter @h-ai/serv typecheck
pnpm --filter @h-ai/serv lint
```

Public API JSDoc examples import from `@h-ai/serv`. Internal Hono, guard, router and transport examples are marked as internal module context and are not root APIs. Examples distinguish startup configuration exceptions, domain HaiResult, HTTP middleware statuses, and listener shutdown returning Promise<void>; default AI completion still returns non-streaming JSON only. Maintainers can run `node scripts/check-module-jsdoc.mjs --package serv` against actual declarations and internal lexical bindings. Compilation does not replace real HTTP, authorization or distributed replay-protection validation.

## License

Apache-2.0
