# @h-ai/cache

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A unified cache module. The `cache` object provides KV / Hash / List / Set / ZSet / distributed lock operations with Memory and Redis backends.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/cache
```

[Dependencies and setup order](../../docs/usage/function/cache.en.md#module-dependencies) · [Store and read a display name in the memory cache](../../docs/usage/function/cache.en.md#quick-start)

## Configuration Reference

Generated projects define the backend type and Redis connection settings in `config/_cache.yml`. At startup, the application reads the file and passes the settings object to `cache.init(config)`.

See the [configuration reference](../../docs/usage/configuration/cache.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

Redis diagnostics use the active span's `traceId` when available. `requestId` identifies a single request.

Redis reconnects with backoff. Offline requests fail promptly. Commands with unknown outcomes are never automatically replayed. Reconcile writes before retrying.

| Task                    | Entry point               | Guide                                                       |
| ----------------------- | ------------------------- | ----------------------------------------------------------- |
| Set a value and its TTL | `cache.kv.set`            | [Usage](../../docs/usage/function/cache.en.md#values)       |
| Detect a miss           | `cache.kv.get`            | [Usage](../../docs/usage/function/cache.en.md#values)       |
| Coordinate writers      | `cache.lock.acquire`      | [Usage](../../docs/usage/function/cache.en.md#locks)        |
| Resume from Redis       | `cache.createRedisReplay` | [Usage](../../docs/usage/function/cache.en.md#redis-replay) |

The Redis connection sets `keyPrefix`. Pass `ex` in seconds on each write. A conditional write can return `success: true` and `data: false`.

[All APIs, parameters and examples](../../docs/usage/function/cache.en.md#api-reference)

## Data Structures

See the [data reference](../../docs/usage/data/cache.en.md) for Redis and memory value types, keys, TTL and lock ownership.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/cache test
```

> Redis integration tests require a Docker API, provided by Docker or Podman with its Docker-compatible API enabled.

Public contracts and internal structures include typechecked examples; see the [JSDoc conventions (Chinese)](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## License

Apache-2.0
