# @h-ai/storage

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

An object storage module with a unified `storage` entry point for S3-compatible storage and local filesystems.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/storage
```

[Dependencies and setup order](../../docs/usage/function/storage.en.md#module-dependencies) · [Write to a temporary directory and read the same object back](../../docs/usage/function/storage.en.md#quick-start)

## Configuration Reference

Generated projects define the local directory or the connection settings for S3-compatible storage in `config/_storage.yml`. At startup, the application reads the file and passes the settings object to `storage.init(config)`.

See the [configuration reference](../../docs/usage/configuration/storage.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

Each S3 attempt allows 5 seconds to connect and 60 seconds of socket inactivity. Active transfers and SDK retries can take longer overall. For operations that accept `signal`, pass an `AbortSignal` to cancel sooner. Check the object state before retrying a timed-out write.

## Features

If prefix deletion fails, `error.ext.deletePrefix` reports completed pages and confirmed deletions.

| Task                        | Entry point              | Guide                                                        |
| --------------------------- | ------------------------ | ------------------------------------------------------------ |
| Write by key                | `storage.file.put`       | [Usage](../../docs/usage/function/storage.en.md#files)       |
| List objects                | `storage.dir.list`       | [Usage](../../docs/usage/function/storage.en.md#directories) |
| Inspect metadata            | `storage.file.head`      | [Usage](../../docs/usage/function/storage.en.md#files)       |
| Sign a temporary upload URL | `storage.presign.putUrl` | [Usage](../../docs/usage/function/storage.en.md#signed-urls) |

[All APIs, parameters and examples](../../docs/usage/function/storage.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/storage.en.md) for local files and S3 objects, keys, metadata and retention.

Local `file.put()` and `file.copy()` capture the supplied `contentType` and `metadata` at invocation. Later changes to the options do not affect the write or its receipt. Omitted copy options inherit the values from the source version being copied.

Version 1.0.0-rc.4 changes local metadata filenames on Windows. Follow the [migration steps](../../docs/usage/data/storage.en.md#windows-metadata) to export existing objects with the old version before upgrading.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/storage test
```

S3 integration tests require Docker or a compatible runtime. The same initialization, file, directory, presigning, and real HTTP upload/download cases run against both MinIO and RustFS; container startup failures are not skipped.

- MinIO: [`ghcr.io/coollabsio/minio:RELEASE.2025-10-15T17-29-55Z`](https://github.com/coollabsio/minio), a community image built from upstream source.
- RustFS: [`ghcr.io/rustfs/rustfs:1.0.1`](https://github.com/rustfs/rustfs), the official image.

Containers use temporary test credentials. Buckets are created through the S3 API after service readiness; containers and anonymous volumes are removed when the final lease is released.

Source JSDoc follows the [shared conventions](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证): public examples use published entry points, and internal examples are checked in their module scope. After building, run `pnpm check:jsdoc --package storage`; compiling examples does not replace backend behavior tests.

For the real Chrome regression gate, install Chrome, set `HAI_STORAGE_RUN_BROWSER_GATES=1`, then run `pnpm --filter @h-ai/storage exec vitest run tests/storage-client-browser.test.ts`. It sends actual HTTP PUT requests and checks native cancellation and listener cleanup; a missing browser fails the gate.

## License

Apache-2.0
