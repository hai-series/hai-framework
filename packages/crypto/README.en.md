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

Use `crypto.password.hashAsync()` and `verifyAsync()` in Node.js request handlers to calculate the existing SM3 password records on background threads. A full queue returns `PASSWORD_BUSY`.

Use `crypto.asymmetric/hash/symmetric/password` for algorithms and `crypto.transport` for transport factories, cache registration, key-ring parsing and HTTP helpers. Public-key validation accepts unknown input without initialization. Types and error classes remain named exports.

For clock skew errors, Kit and Serv include the valid trace ID from the request context in the encrypted response. The client exposes it as `TransportTimeError.traceId`. Kit authentication actions and API Client preserve it in `error.traceId`. The notification shows the server time and clock advice. Open diagnostics to view or copy the ID.

See the [transport protocol](../../docs/usage/function/crypto.en.md#transport-protocol) and [input compatibility](../../docs/usage/function/crypto.en.md#primitive-validation).

[Browse the API list](../../docs/usage/function/crypto.en.md#api-reference) for entry points, inputs, results and examples.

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
