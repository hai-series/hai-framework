# @h-ai/ui

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A cross-platform component library for Svelte 5, using Tailwind CSS v4, DaisyUI v5, and Bits UI v2. The language selector offers the built-in Chinese, English, and Japanese messages by default. Themes include curated DaisyUI presets, high contrast, square business, eye care, and Liquid Glass.

HTTP/UI boundaries expose business messages only for explicit valid 4xx statuses. Missing or invalid `httpStatus` is treated as 500 with a safe message. Custom business errors must carry a complete error definition or an explicit status.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/ui
```

Use an existing Svelte 5 project. The setup example covers styles.

[Dependencies and setup order](../../docs/usage/function/ui.en.md#module-dependencies) · [Use components and themes in a Svelte 5 page](../../docs/usage/function/ui.en.md#quick-start)

## Configuration Reference

This module has no standalone runtime configuration file. See [file ownership](../../docs/usage/configuration/ui.en.md); arguments or response structures are in the [reference](../../docs/usage/function/ui.en.md#call-options).

## Features

| Task | Entry point | Guide |
| --- | --- | --- |
| Bind a field | `Input` | [Usage](../../docs/usage/function/ui.en.md#forms) |
| Show a paged table | `DataTable` | [Usage](../../docs/usage/function/ui.en.md#tables) |
| Render Markdown | `MarkdownRenderer` | [Usage](../../docs/usage/function/ui.en.md#documents) |
| Browse component examples | `Button` | [Usage](../../docs/usage/function/ui.en.md#component-catalog) |

[All APIs, parameters and examples](../../docs/usage/function/ui.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/ui.en.md) for where themes, language settings, and onboarding progress are stored in the browser.

## Development and Testing

Run these commands from the repository root.

```sh
pnpm --filter @h-ai/ui typecheck
pnpm --filter @h-ai/ui check
pnpm --filter @h-ai/ui lint
pnpm --filter @h-ai/ui build
pnpm --filter @h-ai/ui test
```

## License

Apache-2.0
