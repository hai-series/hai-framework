# @h-ai/crypto

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A cryptography module for asymmetric encryption, hashing, symmetric encryption, and password hashing.

[Framework home](../../README.en.md) · [@h-ai/cache](../cache/README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/crypto
```

[Dependencies and setup order](../../docs/usage/function/crypto.en.md#module-dependencies) · [Initialize Crypto and check an encryption round trip](../../docs/usage/function/crypto.en.md#quick-start)

## Configuration Reference

This module has no standalone runtime configuration file. See [file ownership](../../docs/usage/configuration/crypto.en.md); arguments or response structures are in the [reference](../../docs/usage/function/crypto.en.md#call-options).

## Features

Transport clock errors retain the server trace in `TransportTimeError.traceId`, a nonzero 32-character lowercase hexadecimal string.

| Task                       | Entry point                     | Guide                                                     |
| -------------------------- | ------------------------------- | --------------------------------------------------------- |
| Prepare the runtime        | `crypto.init`                   | [Usage](../../docs/usage/function/crypto.en.md#lifecycle) |
| Verify a password          | `crypto.password.verify`        | [Usage](../../docs/usage/function/crypto.en.md#passwords) |
| Configure client transport | `crypto.transport.createClient` | [Usage](../../docs/usage/function/crypto.en.md#transport) |

[All APIs, parameters and examples](../../docs/usage/function/crypto.en.md#api-reference)

## Data Structures

Transport state uses `@h-ai/cache` for expiring public keys, atomic replay protection and shared minute quotas; production uses Redis. Crypto creates no database tables.

[Transport state](../../docs/usage/data/crypto.en.md#transport-state)

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/crypto test
```

## License

Apache-2.0
