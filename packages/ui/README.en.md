# @h-ai/ui

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A cross-platform component library for Svelte 5, using Tailwind CSS v4, DaisyUI v5, and Bits UI v2. The language selector offers the built-in Chinese, English, and Japanese messages by default. Themes include curated DaisyUI presets, high contrast, square business, eye care, and Liquid Glass.

HTTP/UI boundaries expose business messages only for explicit valid 4xx statuses. Missing or invalid `httpStatus` is treated as 500 with a safe message. Custom business errors must carry a complete error definition or an explicit status.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md)

[UI components](https://framework.hai-infra.com/ui/en/) · [Layouts](https://framework.hai-infra.com/ui/en/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/en/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/en/page-layout/)

Set `handlePosition` to move the split handle and `resizable={false}` to disable manual resizing. In split mode, `AuthShell` hides the handle by default. `SplitPane`, `MasterDetail` and `SettingsLayout` center it.

`FormField.name` supplies the default field name. Read confirmed tags with `FormData.getAll()`. File selection and upload results use callbacks. A failed `onupload` does not trigger another transfer. `UserProfile` passes the file and optional upload URL to the app through `onavatarchange`.

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/ui
```

Use an existing Svelte 5 project. The setup example covers styles.

[Dependencies and setup order](../../docs/usage/function/ui.en.md#module-dependencies) · [Vite client builds](../../docs/usage/function/ui.en.md#vite-client) · [Use components and themes in a Svelte 5 page](../../docs/usage/function/ui.en.md#quick-start)

## Configuration Reference

This module has no standalone runtime configuration file. See [file ownership](../../docs/usage/configuration/ui.en.md); arguments or response structures are in the [reference](../../docs/usage/function/ui.en.md#call-options).

## Features

`ui.notifyError` and `ToastContainer` preserve the server's 32-character lowercase hexadecimal `traceId`. Users can reveal and copy it to look up the trace.

[CrudPage](../../docs/usage/function/ui.en.md#crud-filters) lets you choose the heading and actions. Use `filterControl` for individual filters, `errorDisplay="inline"` for field errors and `Drawer.footer` for fixed actions. [GuideHost](../../docs/usage/function/ui.en.md#guide) supports account progress hooks.

`CrudPage` submits changed writable fields on edit and all writable fields on create. `UserProfile` submits only changed visible profile fields. Both preserve deliberate clears and skip unchanged submissions.

On edit, built-in format checks run only on changed fields. Custom CRUD validators can still check related fields. `UserProfile` trims surrounding whitespace when comparing drafts and submitting values.

[Design guidelines](../../docs/usage/design/README.en.md) · [Layout examples](../../docs/usage/design/layouts.en.md) · [Interaction examples](../../docs/usage/design/interactions.en.md)

Use `WorkspaceSidebar`, `WorkspaceNavigation` and `WorkspaceLink` for [workspace navigation](../../docs/usage/function/ui.en.md#workspace-navigation). In [responsive lists](../../docs/usage/function/ui.en.md#responsive-records), enable `responsiveCards` to generate cards from list fields and use `quickFilter` to share applied filters. Supply `card` for a custom layout. For long records, [choose card fields with `cardFields`](../../docs/usage/design/layouts.en.md#cards) and keep all table and detail fields.

[Field rules and timestamps](../../docs/usage/function/ui.en.md#crud-field-rules) · [CrudEditPanel](../../docs/usage/examples/ui.en.md#component-crudeditpanel)

[Edit and preview prototypes](../../docs/usage/function/ui.en.md#prototype) with `ui.validatePrototype`, `ui.patchPrototype` for edits by ID, and `PrototypePreview` for read-only rendering.

| Task | Entry point | Guide |
| --- | --- | --- |
| Bind a field | `Input` | [Usage](../../docs/usage/function/ui.en.md#forms) |
| Show themed status and removable labels | `Badge`, `Tag` | [Usage](../../docs/usage/function/ui.en.md#status-labels) |
| Independent async paging, page-wide expansion, density and totals | `DataTable` | [Usage](../../docs/usage/function/ui.en.md#table-details) |
| Restore the first query’s sort and reset it independently | `ui.readTableSort`, `ui.clearTableSort` | [Usage](../../docs/usage/function/ui.en.md#table-sort-storage) |
| Choose an external provider and link an account | `AuthPanel` | [Usage](../../docs/usage/function/ui.en.md#external-login) |
| Combine dashboards, role details and audit logs | `MetricCard`, `TreeView`, `LogViewer` | [Usage](../../docs/usage/function/ui.en.md#admin-workflows) |
| Select across pages and load filtered totals | `DataTable` | [Usage](../../docs/usage/function/ui.en.md#table-selection) |
| List and detail | `MasterDetail` | [Usage](https://framework.hai-infra.com/ui/en/master-detail/) |
| Set icons for tree nodes | `TreeView` | [Usage](https://framework.hai-infra.com/ui/en/tree-view/) |
| Structured logs | `LogViewer` | [Usage](https://framework.hai-infra.com/ui/en/log-viewer/) |
| Size toolbars, menus, tables and the minimap together. Use Markdown shortcuts and slash commands to insert images and other blocks. | `MarkdownRenderer`, `AiDocumentEditor` | [Usage](../../docs/usage/function/ui.en.md#editor-commands) |
| Use code menus and switch between Markdown source and document views | `CodeWorkspace` | [Usage](../../docs/usage/function/ui.en.md#code-menus) |
| Browse component examples | `Button` | [Usage](../../docs/usage/function/ui.en.md#component-catalog) |

[All APIs, parameters and examples](../../docs/usage/function/ui.en.md#api-reference)

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/ui.en.md) for where themes, language settings, table preferences, and onboarding progress are stored in the browser.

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
