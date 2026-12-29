# @h-ai/ui Data Structures

[简体中文](ui.md) · [English](ui.en.md) · [日本語](ui.ja.md) · [README](../../../packages/ui/README.en.md)

[Quick start](../function/ui.en.md#quick-start) · [API reference](../function/ui.en.md#api-reference) · [Configuration](../configuration/ui.en.md)

[Components and examples](../function/ui.en.md#component-catalog)

When a user returns to a page, the browser can restore the theme, language, guide progress, drawer width and table preferences. UI creates no database tables, Redis keys or business files. The host application owns search, upload, authorization and business records.

## Browser storage

| Key | Location and value | Reader, writer and lifetime |
| --- | --- | --- |
| `theme` | Theme ID string in localStorage, for example `dark` | `ui.applyTheme(id)` writes by default. `ui.getSavedTheme(fallback)` reads it and defaults to `light`. The value has no automatic expiry. |
| Host-defined `storageKey` | JSON object in localStorage containing `themeId`, with optional color and a host-named locale field | The HTML shell script from `ui.createThemeBootstrapScript(options)` loads and normalizes the values. The host synchronizes changes made within the page. The value has no automatic expiry. |
| `hai-locale` | Locale code in localStorage. Override the key with `createLocaleStore({ persistKey })`. | The browser reads it on initialization and writes it when the store's `set(locale)` runs. The SSR store does not access it. The value has no automatic expiry. |
| `<persistKey>:<scope>:<id>` | JSON guide progress. Defaults to a cookie. localStorage and controller memory are also available. | The default prefix is `hai-guide`, the default scope is `anonymous`, and `id` identifies the tour. The default cookie expires after one year. Use `guide.reset(id)` to clear progress in the current scope. |
| `<persistKey>-pending` | Pending guide as JSON in sessionStorage | Written before cross-route navigation and consumed on resume. It starts the tour only within five minutes and if scope and destination match. |
| `Drawer.widthStorageKey` or `hai-ui:crud:<resource.name>:drawer-width` | Pixel width as a decimal string in localStorage | Read when side or detail drawer resizing is enabled and written after drag and keyboard resizing. CrudPage shares a key between the edit and detail drawers for the same resource. The value has no automatic expiry. |
| `hai-ui:table:<preferencesKey>` | JSON object in localStorage with optional `order: string[]`, `hidden: string[]` and `sort: { key, dir }` | `DataTable` reads on mount and key changes, and writes on user changes. `CrudPage` defaults to `crud:<resource.name>` unless overridden by `tablePreferencesKey`. No automatic expiry. |

Set `loadProgress({ scope, tourId, version, signal })` on `ui.createGuide` to load account progress before the first invitation. Return a `GuideProgress` or `null`. Persist completion, dismissal and deferral with `onProgressChange({ scope, tourId, progress })`. Reset sends `null`. `GuideHost` cancels pending requests on account changes. Read failures use local progress. The host handles write retries. Call `await guide.startIfNeeded(id)` for manual checks.

When the browser blocks storage, theme, drawer and table changes can still apply to the current page. The guide controller keeps progress in memory. For SSR, create request-local or layout-local locale and guide state. Restore browser preferences on the client.

<a id="example-data"></a>

### Remember the selected theme

`ui.applyTheme('dark')` writes the plain string `dark` to `theme`. The layout can read it on the next visit. Include the dark theme CSS in the build.

For JSON preferences in the HTML shell, choose a separate key such as `orders-display`. This example includes a custom color and a locale field named `language`.

```json
{ "themeId": "dark", "themeColor": "#5765f0", "language": "en-US" }
```

Use different keys for the JSON bootstrap and the theme ID string helpers. `ui.getThemeInitScript()` stores JSON at `theme`. When using that script, use the same JSON format in the layout. A layout using `ui.getSavedTheme` and `ui.applyTheme` can generate a bootstrap with a separate key or follow the same string format in its HTML shell.

### Remember the selected language

`localeStore.set('ja-JP')` saves the string `ja-JP` to `hai-locale` or to the configured key. The next load uses it before inspecting browser preferences when the locale is still supported. The app manages its own translations, including Paraglide messages.

### Remember a completed tour

The key `hai-guide:orders:intro` identifies the `intro` tour for the `orders` scope. The record shows that version 1 is complete.

```json
{ "version": 1, "status": "completed", "updatedAt": 1794873600000 }
```

`status` is `completed`, `dismissed` or `deferred`. Completion and dismissal suppress invitations for that version. Deferral suppresses them for 24 hours. Increment `version` to offer a new version. `updatedAt` is in Unix milliseconds.

### Resume a tour after navigation

`hai-guide-pending` holds this start request. When the app reaches `/orders` in the matching scope, the controller uses `createdAt` in Unix milliseconds to check the five-minute window.

```json
{ "id": "intro", "scope": "orders", "route": "/orders", "createdAt": 1794873600000 }
```

### Remember the drawer width

After the order edit drawer is set to 480 pixels, `hai-ui:crud:orders:drawer-width` contains the string `480`. The component constrains the width to the drawer's range and the viewport. Remove the browser key to restore the host's initial width.

<a id="table-preferences"></a>

### Remember table sorting and column layout

The page owns `selectedKeys`. Table preferences never store row selections.

Set `preferencesKey="orders"` on an orders table. The user sorts customers in descending order, hides the order ID and moves Status before Customer. The next visit restores these choices from `hai-ui:table:orders`.

```json
{
  "order": ["id", "status", "customer"],
  "hidden": ["id"],
  "sort": { "key": "customer", "dir": "desc" }
}
```

`order` lists all column keys, including hidden columns. `hidden` lists the hidden keys. By default the table shows all columns in declaration order. The optional `sort` records the chosen column and direction (`asc` or `desc`). Only column keys and the direction are stored. The host supplies row data. Pages with the same origin and key in the same browser share preferences. Include a non-sensitive account identifier in the key to separate accounts. Remove the key and reopen the page to restore the initial settings.

Before the first query, call [`ui.readTableSort`](../function/ui.en.md#table-sort-storage) with the allowed fields. `ui.clearTableSort` removes only `sort`, keeping `order` and `hidden`. Web, App and Desktop use separate browser or WebView storage.

<a id="runtime-data"></a>

## Data exchanged with components

| Public type | Producer and consumer | Lifetime |
| --- | --- | --- |
| `CrudData<T>` | The host query or `ui.createCrudController()` provides `CrudPage` with items, total, page, page size and submitted filters. | Component or controller lifetime. The host owns the server records and authorization. Changing the view affects the current `CrudPage` instance only. `responsiveCards` adds no browser storage keys. |
| `ArtifactDocument` and `ArtifactSaveRequest` | The host supplies a version and content, and the UI sends `id`, `baseVersion` and the draft back to save. | Drafts and conflict indicators live in the workspace. The host persists content and history and detects version conflicts. |
| `ToolRun` | The host returns the run receipt and answers status requests. The UI displays progress, results and artifacts. | The current receipt, timer and cancellation signal belong to the workspace. The execution service owns persistent jobs, authorization and retry. |
| `FeedbackViewActions` | The host provides list, conversation, and file actions. | The view holds the currently displayed data, and the service persists reports and messages. |

For example, `{ "id": "report-42", "baseVersion": 3, "content": "# Updated report" }` asks to save a draft on version 3. If the server already has version 4, the host returns a conflict and the workspace keeps the draft. A receipt of `{ "id": "run-42", "status": "running", "progress": 0.5 }` describes a run halfway complete. The progress fraction ranges from 0 to 1. Omit it for an indeterminate indicator. [Tool and artifact workspaces](../function/ui.en.md#tool-workspaces)

### Edit by ID and preview a read-only prototype

The host stores drafts. `UiPrototypeRevision` keeps the positive safe integer `revision` separate from `document`. The document uses `version: 'ui/prototype/v1'` and `catalog: 'hai-basic-1'`. For revision 7, `UiPrototypePatch` carries `baseRevision: 7`, the catalog ID and `operations`. A successful batch produces one snapshot at revision 8. The host checks the stored revision when saving. See [prototype edits](../function/ui.en.md#prototype).

### Query results and acceptance receipts

The host supplies the order list data. This sample shows one record on page 2, the total number of matching records and the applied filter. The controller starts at page 1 and uses 10 rows per page when the resource has no page size configured.

```json
{
  "items": [{
    "id": "order-42",
    "status": "packed"
  }],
  "total": 11,
  "page": 2,
  "pageSize": 10,
  "filters": { "status": "packed" }
}
```
