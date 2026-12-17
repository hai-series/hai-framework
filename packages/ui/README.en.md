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

Import all 11 controls from `@h-ai/ui/acp` or the existing AI scene path. Optional features include masked input, host-controlled navigation, lazy loading, read-only permission summaries and plan actions.

[Browse the API list](../../docs/usage/function/ui.en.md#api-reference) for entry points, inputs, results and examples.

Open the [component gallery](../../docs/usage/function/ui.en.md#component-catalog) for the purpose, Svelte usage and screenshot of every public component.

[Switch themes](../../docs/usage/function/ui.en.md#theme) to apply the light Liquid Glass theme (`liquid-glass`) through the existing selector and save that preference. Set `ThemeSelector`’s `themeIds` prop to limit the built-in choices.

[Tool and artifact workspaces](../../docs/usage/function/ui.en.md#tool-workspaces) provide parameter forms, examples, task progress, document editing, version conflicts, and media previews. Applications connect authorized read, write, and execution callbacks.

[ACP controls](../../docs/usage/function/ui.en.md#acp-controls) use the AI scene entry point to show agent thoughts, tool status, diffs, terminal output, plans, permission requests, and elicitation. The controls also let users select sessions, commands, and configuration options or stop a task. The host supplies current data, handles callbacks, and enforces permissions.

[Markdown code blocks](../../docs/usage/function/ui.en.md#markdown-parse-options) wrap long lines and indent single-line JSON for display and copying. Code execution uses the original source.

The [mind map editor](../../docs/usage/function/ui.en.md#component-aimindmapeditor) supports bulk tagging, moving and copying branches. Existing maps remain readable. Save the entire `mind/v1` snapshot to retain tags.

Use the [image policy and Markdown source range](../../docs/usage/function/ui.en.md#private-document-media) to control image requests and map a selection to the source document.


[Schedule input](../../docs/usage/function/ui.en.md#schedule-input) combines the date picker and hour/minute dropdowns (00–23 / 00–59) with IANA time zones, minute precision, and five-field cron.

[Preview authorized files](../../docs/usage/function/ui.en.md#file-preview)

Import AG-UI’s `AssistantMessage`, `ActivityMessage`, and `ActivitySnapshotEventSchema` from `@h-ai/ui/ag-ui`. The entry works on the server and in the browser. Use it to add structured charts to an existing reply stream. [AG-UI](../../docs/usage/function/ui.en.md#ag-ui-messages)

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
