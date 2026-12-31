# @h-ai/feedback

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Submit feedback and discuss it with authorized staff in the same report. The first post can save a screenshot, recent logs, operation replay, and a recording. Replies and requests take text, images, and files. Staff can update the handling status.

[Framework home](../../README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/feedback @h-ai/reldb
```

[Dependencies and setup order](../../docs/usage/function/feedback.en.md#module-dependencies) · [Submit feedback with in-memory SQLite and verify permission denial](../../docs/usage/function/feedback.en.md#quick-start)

## Configuration Reference

Connect RelDB, then initialize Feedback from `config/_feedback.yml` with the application ID, submission and capture limits, and retention. [Configuration](../../docs/usage/configuration/feedback.en.md)

## Features

Server log excerpts include `traceId` and `spanId` when a span is active. `requestId` excludes the current feedback request.

Use `search` in `feedback.list` and `feedback.listMine` to match the original report body. Pass `startTime` (inclusive) and `endTime` (exclusive) as Unix milliseconds for the submission time. Pages and counts use the same filters within the caller’s access scope.

Retry the same request with its original UUID. Use a new UUID after edits. Retention starts at the last activity recorded by the database.

| Task                        | Entry point           | Guide                                                     |
| --------------------------- | --------------------- | --------------------------------------------------------- |
| Submit and keep the ID      | `feedback.submit`     | [Usage](../../docs/usage/function/feedback.en.md#reports) |
| Add details and attachments | `feedback.addMessage` | [Usage](../../docs/usage/function/feedback.en.md#reports) |
| Update the case status      | `feedback.setStatus`  | [Usage](../../docs/usage/function/feedback.en.md#reports) |

[All APIs, parameters and examples](../../docs/usage/function/feedback.en.md#api-reference)

## Data Structures

The relational database stores reports, messages, and attachments. A single transaction saves text, files, and related status changes. [Data structures](../../docs/usage/data/feedback.en.md)

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/feedback typecheck
pnpm --filter @h-ai/feedback lint
pnpm --filter @h-ai/feedback build
pnpm --filter @h-ai/feedback test
```

## License

Apache-2.0
