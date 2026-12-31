# @h-ai/audit

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Record, query, clean up and aggregate audit events in a Node.js service. Audit uses `@h-ai/reldb` for persistence and supports optional private archives and alerts.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/reldb](../reldb/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/audit @h-ai/reldb
```

[Dependencies and setup order](../../docs/usage/function/audit.en.md#module-dependencies) · [Record an order creation event and query it back](../../docs/usage/function/audit.en.md#quick-start)

## Configuration Reference

Generated projects define capture, retention, backup and alert settings in `config/_audit.yml`. The application passes those settings to `audit.init(config)` at startup. Use the same retention settings on all instances that share a database and coordinate restarts after changes.

See the [configuration reference](../../docs/usage/configuration/audit.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

In HTTP audit records, `requestId` identifies one request. Use `traceId` from the active OpenTelemetry span for cross-service queries.

`audit.list({ search })` and `audit.countByOutcome({ search })` search resource names, actions and outcome codes in the database. Scope, time and exact filters still apply.

| Task                  | Entry point           | Guide                                                  |
| --------------------- | --------------------- | ------------------------------------------------------ |
| Record an order event | `audit.log`           | [Usage](../../docs/usage/function/audit.en.md#events)  |
| Filter the event log  | `audit.list`          | [Usage](../../docs/usage/function/audit.en.md#queries) |
| Verify an archive     | `audit.backup.verify` | [Usage](../../docs/usage/function/audit.en.md#backups) |
| Evaluate alerts       | `audit.checkAlerts`   | [Usage](../../docs/usage/function/audit.en.md#alerts)  |

[All APIs, parameters and examples](../../docs/usage/function/audit.en.md#api-reference)

## Data Structures

RelDB stores events and alert claims. Private Storage keeps archives. Database triggers enforce the configured minimum retention period. The database stores event times as Unix milliseconds and the API returns `Date`. See the [data reference](../../docs/usage/data/audit.en.md).

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/audit test
```

Source examples initialize RelDB first, check audit results, and check cleanup in reverse dependency order; see the [JSDoc conventions (Chinese)](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## License

Apache-2.0
