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

[Browse the API list](../../docs/usage/function/cache.en.md#api-reference) for entry points, inputs, results and examples.

Open a separate connection for [short-lived Redis Streams replay](../../docs/usage/function/cache.en.md#redis-replay).

## Data Structures

See the [data reference](../../docs/usage/data/cache.en.md) for Redis and memory value types, keys, TTL and lock ownership.

## Development and Testing

Built-in Rust/WASM handles memory storage, expiry, lock leases, Redis scan cursors and reconnect delays. Native Rust supports standalone Redis with `redis`, and Cluster and Sentinel with `topology`. Both runtimes share the CAS, lock and replay scripts. Application imports, configuration and build commands stay the same. See [Rust APIs and builds](../../rust/README.en.md).

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/cache test
```

> Redis integration tests require a Docker API, provided by Docker or Podman with its Docker-compatible API enabled.

Public contracts and internal structures include typechecked examples; see the [JSDoc conventions (Chinese)](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## License

Apache-2.0
