# @h-ai/ui API Reference

[简体中文](ui.md) · [English](ui.en.md) · [日本語](ui.ja.md) · [README](../../../packages/ui/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/ui.en.md) · [Data structures](../data/ui.en.md)

[Forms and events](#forms) · [UI components](#component-catalog) · [Options](#call-options) · [Design checks](#design-checks)

[UI components](https://framework.hai-infra.com/ui/en/) · [Layouts](https://framework.hai-infra.com/ui/en/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/en/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/en/page-layout/) · [Configuration entry](../configuration/ui.en.md#configuration-fields) · [Browser storage](../data/ui.en.md#browser-storage)

`ui.notifyError` and `ToastContainer` preserve the server's 32-character lowercase hexadecimal `traceId`. Users can reveal and copy it to look up the trace. [Trace requests across services with OpenTelemetry](../operations/tracing.en.md)

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| `svelte` | Compile and render Svelte 5 components | Required for UI components | Import the components in a Svelte 5 project. Svelte mounts them |
| `tailwindcss` 4, `daisyui` 5 | Generate component styles and themes | When using the supplied styles | Configure the CSS entry and component scanning before building. See the [styles example](#styles) |
| `@tailwindcss/vite` | Process Tailwind CSS in a Vite build | When using Tailwind's Vite integration | Register the plugin in the Vite configuration before building |
| `@h-ai/core` | Supply built-in messages and result types | Installed with UI | Import the components directly |

## Quick start

### Example

Install UI in an existing Svelte 5 project. Set up the [stylesheet entry](#styles), then place the code in a SvelteKit `+page.svelte` file or mount it as a regular Svelte component.

```sh
pnpm add @h-ai/ui
```

```svelte
<script lang='ts'>
  import { Button, Card, Input } from '@h-ai/ui'

  let name = $state('')
  let submittedName = $state('')
</script>

<!-- Render a titled card containing the name controls and their preview. -->
<Card title='Preview a greeting'>
  <label for='greeting-name'>Name</label>
  <!-- Bind the text input to name and pair it with the matching label. Typing updates name. -->
  <Input id='greeting-name' bind:value={name} />
  <!-- Disable preview for blank names. Clicking when enabled trims name and shows the greeting. -->
  <Button variant='primary' disabled={!name.trim()} onclick={() => { submittedName = name.trim() }}>
    Preview
  </Button>
  <p role='status'>
    {#if submittedName}Hello, {submittedName}.{/if}
  </p>
</Card>
```

`bind:value` writes the text input to `name`. Type `Ada` and select **Preview** to see “Hello, Ada.”. This example updates only the page state.

With the auto-import plugin configured, a component used in a template can be imported automatically:

```svelte
<!-- The configured preprocessor supplies Button. This renders the primary Preview action. -->
<Button variant='primary'>Preview</Button>
```

> Import `Range` explicitly because its name matches a DOM constructor. Use `import type` for types. For notifications, import `ui` from `@h-ai/ui/toast` and use `ui.toast` or `ui.notifyError`.

```ts
import { Card } from '@h-ai/ui/components/compounds/index'
import { Button } from '@h-ai/ui/components/primitives/index'
import { THEMES, ui } from '@h-ai/ui/theme'
```

<a id="features"></a>

## API Reference

UI has no init/close lifecycle. Svelte owns component mounting. Each task lists interfaces and example inputs/results; callbacks, authorization and persistence belong to the host.

<a id="styles"></a>

### Integrate styles and imports: `ui.autoImport`

Load styles during the app build; the preprocessor imports actual template components.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.autoImport()` | Add imports for components used in Svelte templates | No arguments. Register the returned preprocessor with Svelte to handle markup and file names. | `PreprocessorGroup; synchronous { code }` | `ui.autoImport()` |

#### Scenario: Configure styles and component imports

Enable component imports in the Svelte build and load shared styles in application CSS. The preprocessor adds imports during compilation. Follow the [style and theme setup](../configuration/ui.en.md#style-configuration) for the CSS entry and package scan path.

```js
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import { ui } from '@h-ai/ui/auto-import'

export default {
  preprocess: [vitePreprocess(), ui.autoImport()],
}
```

<a id="vite-client"></a>

#### Configure the Vite client build

Merge these settings into `vite.config.ts` and keep your existing plugins. Vite prebundles common dependencies during development and splits client code by feature in production. SvelteKit keeps its server adapter settings. Run `vitePreprocess()` before `ui.autoImport()` so the latter reads the transformed template.

```ts
import { haiClientBuild, haiOptimizeExclude, haiPrebundledDeps } from '@h-ai/ui/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  environments: {
    client: { build: haiClientBuild },
  },
  optimizeDeps: { exclude: [...haiOptimizeExclude], include: [...haiPrebundledDeps] },
})
```

#### Scenario: Import the theme and add a mobile viewport when needed

```css

@import 'tailwindcss';
@import '@h-ai/ui/styles/global.css';
@import '@h-ai/ui/styles/theme.css';

@import '@h-ai/ui/styles/mobile.css';

@source '../node_modules/@h-ai/ui/dist';

@plugin "daisyui" {
  themes:
    light --default,
    dark --prefersdark,
    cupcake,
    emerald,
    corporate,
    nord,
    dracula,
    night;
}
```

<a id="interaction-defaults"></a>

#### Theme and interaction defaults

`theme.css` includes `design-tokens.css`. Add `mobile.css` for mobile apps. Point `@source` at the installed `@h-ai/ui/dist`.

- On touchscreens, tap the label to change a `Checkbox`, `Radio` or `Switch`. The default touch target is at least 44 × 44 CSS pixels. When customizing these controls, enlarge the associated `label` to preserve the shape of the control.
- Buttons and inputs use `--radius-field`. Card uses `--hai-radius-lg`, `--hai-font-size-md` and `--hai-shadow-sm`. Set bordered to add a border or `shadow={false}` to remove the shadow. Modal uses the container radius unless you pass radius.
- ActionSheet and InfiniteScroll use the current UI locale by default. Explicit labels take precedence. Tab stays inside the sheet. Escape closes it and restores focus. SwipeCell actions can be opened with the keyboard and close on focus departure. Use Load more when the list fits in the viewport and Retry after a failed request.
- CrudPage sorts and pages using submitted filters and preserves the draft search. Clear filters to recover from an empty search. After synchronous `nav.navigate`, the component calls refresh. A host returning a Promise handles loading or cancellation.


```svelte
<div class='hai-mobile-viewport'>
  <div class='hai-mobile-shell max-w-lg'>

    <AppBar title='Home' fixed={false} safeArea />
    <main class='hai-mobile-main'>...</main>

    <BottomNav items={items} active='home' centered maxWidth='lg' safeArea />
  </div>
</div>
```

#### Scenario: Add Tabler icons to the Tailwind build

```bash
pnpm add -D @iconify/tailwind4 @iconify-json/tabler
```

```css

@plugin "@iconify/tailwind4" {
  prefixes: tabler;
}
```

<a id="detailed-workflow"></a>

<a id="forms"></a>

### Enter and submit data: form components

Use `errorDisplay="inline"` or the default `"toast"` on `Form`, `FormLayout` or `FormField`. Field settings take precedence. CRUD accepts `form={{ errorDisplay: "inline" }}`. Inline errors appear below the control and remain associated with it for screen readers. Correcting input restores its hint. Set `<ToastContainer position="top-right" />` in the root layout to keep save buttons clear. Individual toast positions override it.

Keep field values in page state and update them through bindings. The application handles validated submissions.

#### Interface list

[Button](https://framework.hai-infra.com/ui/en/button/) · [IconButton](https://framework.hai-infra.com/ui/en/icon-button/) · [BareButton](https://framework.hai-infra.com/ui/en/bare-button/) · [Input](https://framework.hai-infra.com/ui/en/input/) · [BareInput](https://framework.hai-infra.com/ui/en/bare-input/) · [Textarea](https://framework.hai-infra.com/ui/en/textarea/) · [Select](https://framework.hai-infra.com/ui/en/select/) · [Checkbox](https://framework.hai-infra.com/ui/en/checkbox/) · [Switch](https://framework.hai-infra.com/ui/en/switch/) · [Radio](https://framework.hai-infra.com/ui/en/radio/) · [ToggleCheckbox](https://framework.hai-infra.com/ui/en/toggle-checkbox/) · [ToggleInput](https://framework.hai-infra.com/ui/en/toggle-input/) · [ToggleRadio](https://framework.hai-infra.com/ui/en/toggle-radio/) · [Range](https://framework.hai-infra.com/ui/en/range/) · [Rating](https://framework.hai-infra.com/ui/en/rating/) · [Badge](https://framework.hai-infra.com/ui/en/badge/) · [Avatar](https://framework.hai-infra.com/ui/en/avatar/) · [Tag](https://framework.hai-infra.com/ui/en/tag/) · [Spinner](https://framework.hai-infra.com/ui/en/spinner/) · [Progress](https://framework.hai-infra.com/ui/en/progress/) · [Form](https://framework.hai-infra.com/ui/en/form/) · [FormField](https://framework.hai-infra.com/ui/en/form-field/) · [FormLayout](https://framework.hai-infra.com/ui/en/form-layout/) · [TagInput](https://framework.hai-infra.com/ui/en/tag-input/) · [Combobox](https://framework.hai-infra.com/ui/en/combobox/) · [Calendar](https://framework.hai-infra.com/ui/en/calendar/) · [DatePicker](https://framework.hai-infra.com/ui/en/date-picker/) · [ScheduleInput](https://framework.hai-infra.com/ui/en/schedule-input/) · [CronExpressionBuilder](https://framework.hai-infra.com/ui/en/cron-expression-builder/)

<a id="status-labels"></a>

Use `<Badge size="sm" variant="success">Enabled</Badge>` for a row status and `Tag` with `closable` for a removable filter. With `@h-ai/ui/styles/theme.css` loaded, labels use a tinted background and readable text in the current theme’s semantic colors. Use `outline` to keep the border without a fill. When setting a custom background, pair it with a text color and check both light and dark themes.

Without an image, `Avatar` shows `placeholder` or falls back to initials. Use `ring` to outline the avatar and `separator="/"` to replace the default arrow in `Breadcrumb`.

`<Progress value={67} step={10} striped showLabel />` displays 60% and reaches 100% at completion. `animated` moves the stripes unless the system requests reduced motion.

`<FormField name="email"><Input /></FormField>` submits under `email`. A nested UI control can override this with its own `name`. Set `name` directly on native elements.

`Radio` and `Rating` submit the selected value. Choosing `xs` and three stars gives `"xs"` and `"3"` under their respective field names. A disabled `CronExpressionBuilder` omits its field. Wrap `TagInput` in `<FormField name="tags">` and use `new FormData(form).getAll('tags')` to read confirmed tags. Draft text is excluded and reaching the tag limit preserves all values.

Set `Range.step` to a finite positive number. Invalid steps fall back to 1 and hide the ticks. Above 101 ticks, the slider hides the ticks while keeping the requested step.

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.normalizeScheduleInputConfig(value)` | Recognize schedule schema metadata | `value` is the `x-hai-input` value. It needs `kind: 'schedule'`, a valid IANA `timezone`, and `precision: 'minute'`. `allowCron` is optional. | Normalized `ScheduleInputConfig` or `undefined` for invalid input | `ui.normalizeScheduleInputConfig(rawMetadata)` |
| `ui.createDefaultCronBuilderState()` | Create the default editor state | No arguments. | `CronBuilderState` for 10:00 daily | `ui.createDefaultCronBuilderState()` |
| `ui.cronExpressionToBuilderState(expression)` | Parse an expression into editor state | `expression` supplies the cron string. | `CronBuilderState`, retaining complex or invalid entries in manual mode | `ui.cronExpressionToBuilderState('0 10 * * *')` |
| `ui.cronBuilderStateToExpression(state)` | Serialize the editor state | `state` supplies the current `CronBuilderState`. | Five cron fields in visual mode, entered text in manual mode | `ui.cronBuilderStateToExpression(state)` |
| `ui.isCronExpressionValid(expression)` | Check cron syntax | `expression` supplies the string to validate. The host can also require five fields. | `boolean` | `ui.isCronExpressionValid('0 10 * * *')` |
| `CRON_BUILDER_WEEKDAY_ORDER` | Read the editor weekday order | No arguments. | Numeric strings in Monday-to-Sunday order, with `'0'` for Sunday | `[...CRON_BUILDER_WEEKDAY_ORDER]` |

#### Scenario: Show batch progress

Open the [Progress demo](https://framework.hai-infra.com/ui/en/progress/), preview re-encryption and confirm. The demo runs locally with 230 versions in batches of 100, 100 and 30. After the first batch, `value` is 100 and `max` is 230, so `showLabel` displays 43%. You can stop, preview again or reset the demo.

In the [credentials console](credential.en.md#console-keys), set `max` to the confirmed version count. Add `processed` from each successful batch to `value`. Query the remaining count again after an interrupted request.

<a id="choice-options"></a>

#### Choice fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `value` | `T` | Required | Value written to the binding when this choice is selected. |
| `label` | `string` | Required | Choice label displayed to the user. |
| `disabled` | `boolean` | Unset (selectable) | Set `true` to prevent selection. |

```svelte
<script lang="ts">
  import { Select } from '@h-ai/ui'

  let status = $state('draft')
  const options = [
    { value: 'draft', label: 'Draft' },
    { value: 'done', label: 'Done' },
    { value: 'archived', label: 'Archived', disabled: true },
  ]
</script>

<Select {options} bind:value={status} />
<output>{status}</output>
```

Selecting Done displays `done`. Archived is disabled and leaves `status` unchanged.

#### Scenario: Select the same date in two controls

```svelte
<script lang='ts'>
  import { Calendar, DatePicker } from '@h-ai/ui'
  import { CalendarDate } from '@internationalized/date'
  let date = $state(new CalendarDate(2026, 11, 17))
</script>
<!-- Display the initial November 17 date in the calendar. Selection updates the shared bound date. -->
<Calendar bind:value={date} />
<!-- Bind the picker to the same date. Picking a day updates both controls. -->
<DatePicker bind:value={date} />
```

<a id="schedule-input"></a>

#### Scenario: Choose a time or edit cron

Focus the field to pick a preset or frequency, or enter a Cron expression. Selecting weekdays at 09:00 updates `schedule` immediately. Escape closes the panel and returns focus to the field.

Read the `x-hai-input` metadata from the host schema and normalize it before passing it to the control. The default component uses Beijing time and minute precision. Omitted `allowCron` becomes `false`. Choose hours (00–23) and minutes (00–59) from the dropdowns. This example enables date-time and five-field cron in Los Angeles time.

```svelte
<script lang='ts'>
  import { Form, FormField, ScheduleInput, ui } from '@h-ai/ui'

  let schedule = $state('')
  let result = $state('')
  const rawMetadata = {
    kind: 'schedule', timezone: 'America/Los_Angeles', precision: 'minute', allowCron: true,
  }
  // Parse the schema metadata. Invalid zones or precision return undefined.
  const config = ui.normalizeScheduleInputConfig(rawMetadata)
</script>
{#if config}
  <!-- Use the named form field to receive the selected schedule string. -->
  <Form onsubmit={fields => { result = String(fields.scheduled_at) }}>
    <!-- Associate the label with the mode's visible input. -->
    <FormField label='Scheduled time' for='when' required>
      <!-- A valid date-time includes an offset. Cron mode writes a five-field expression. -->
      <ScheduleInput id='when' name='scheduled_at' {config} bind:value={schedule} required />
    </FormField>
    <button type='submit'>Save</button>
  </Form>
  <output>{result}</output>
{/if}
```

Choosing July 22, 2030 at 10:05 submits `2030-07-22T10:05:00-07:00`. A minute skipped during the spring clock change needs a different time. A repeated minute defaults to the earlier occurrence, and a valid offset from a stored value is preserved. Submitting an expired time returns focus to the visible control. The host determines how cron expressions run.

Node consumers can import the normalizer and type from `@h-ai/ui/components/compounds/schedule-input`. This entry does not load Svelte.

#### Scenario: Validate the form and test a failed save at 390 px

```svelte
<script lang='ts'>
  import { Button, Form, FormField, Input, Textarea } from '@h-ai/ui'
  let name = $state('')
  let notes = $state('')
  let submitted = $state<Record<string, unknown>>({})
  const m = { name: () => 'Name', notes: () => 'Notes', save: () => 'Review' }
  const save = (data: Record<string, unknown>) => { submitted = data }
</script>

<Form columns={2} labelPosition='left' labelWidth='6rem' onsubmit={save}>

  <FormField label={() => m.name()} required>

    <Input name='name' bind:value={name} required />
  </FormField>

  <FormField label={() => m.notes()}>

    <Textarea name='notes' bind:value={notes} />
  </FormField>

  <Button type='submit'>{m.save()}</Button>
</Form>
<p role='status'>{JSON.stringify(submitted)}</p>
```

```svelte
<script lang='ts'>
  import { FormField, FormLayout, Input } from '@h-ai/ui'
  let name = $state('')
  const m = { userName: () => 'Name' }
</script>

<FormLayout columns={2} labelPosition="left" labelWidth="6rem">

  <FormField label={() => m.userName()} for="name">

    <Input id="name" bind:value={name} required />
  </FormField>
</FormLayout>
```

<a id="overlays"></a>

### Open dialogs and menus: overlay components

Control dialogs, drawers and confirmation with open state; attach menus and hints to page controls.

#### Interface list

[Modal](https://framework.hai-infra.com/ui/en/modal/) · [Drawer](https://framework.hai-infra.com/ui/en/drawer/) · [Confirm](https://framework.hai-infra.com/ui/en/confirm/) · [Popover](https://framework.hai-infra.com/ui/en/popover/) · [Dropdown](https://framework.hai-infra.com/ui/en/dropdown/) · [Tooltip](https://framework.hai-infra.com/ui/en/tooltip/)

`Drawer` scrolls `children` independently and keeps the `footer` snippet visible. Use the submit button’s `form` attribute to link it to the form ID in the body. `safeArea` defaults to true. Set it to false when an outer layout already handles insets.

#### Scenario: Open and close order details

```svelte
<script lang='ts'>
  import { Button, Modal } from '@h-ai/ui'
  let open = $state(false)
</script>
<!-- Open the details dialog when the button is clicked. -->
<Button onclick={() => open = true}>Details</Button>
<!-- Display Order 42 when open is true. Dismissing the dialog updates the bound state. -->
<Modal bind:open title='Details'>Order 42</Modal>
```

If the focused control in a Modal/Drawer becomes disabled, hidden, or removed during submission, focus moves to an available control or stays on the panel when none remain. Tab and Shift+Tab stay within the dialog, and restored controls become keyboard accessible again. Only the topmost nested dialog repairs focus; F8 can still move to a Toast and back.

#### Scenario: Use the application toast position

Mount one active Toast container per app. Keep the default bottom right or configure the root once. Pass translated text as message.

```ts
import { ui } from '@h-ai/ui/toast'

export function showSaved(message: string) {
  return ui.toast.add({ message, variant: 'success' })
}

export function showNotice(message: string) {
  return ui.toast.add({ message })
}
```

#### Scenario: Mount global confirmations and an error page

```svelte
<script lang='ts'>
  import { Button, MessageBoxContainer, ui } from '@h-ai/ui'

  let accepted = $state<boolean | undefined>(undefined)

  async function ask() {
    accepted = await ui.messageBox.confirm({ message: 'Save these details?' })
  }
</script>

<MessageBoxContainer />
<Button onclick={ask}>Save</Button>
{#if accepted !== undefined}
  <p>{accepted ? 'Confirmed' : 'Cancelled'}</p>
{/if}
```

```ts
import { ui } from '@h-ai/ui'

const preset = ui.resolveErrorPreset(503)
const fallback = ui.resolveErrorPreset(undefined)
```

<a id="tables"></a>

### Display records and navigation: data components

Pass loaded records and column definitions. Application callbacks load data when the user changes pages, sort order or tabs.

#### Interface list

[Card](https://framework.hai-infra.com/ui/en/card/) · [JsonViewer](https://framework.hai-infra.com/ui/en/json-viewer/) · [DataTable](https://framework.hai-infra.com/ui/en/data-table/) · [Accordion](https://framework.hai-infra.com/ui/en/accordion/) · [MasterDetail](https://framework.hai-infra.com/ui/en/master-detail/) · [TreeView](https://framework.hai-infra.com/ui/en/tree-view/) · [LogViewer](https://framework.hai-infra.com/ui/en/log-viewer/) · [Timeline](https://framework.hai-infra.com/ui/en/timeline/) · [Tabs](https://framework.hai-infra.com/ui/en/tabs/) · [Pagination](https://framework.hai-infra.com/ui/en/pagination/) · [Breadcrumb](https://framework.hai-infra.com/ui/en/breadcrumb/) · [Steps](https://framework.hai-infra.com/ui/en/steps/) · [Skeleton](https://framework.hai-infra.com/ui/en/skeleton/) · [Empty](https://framework.hai-infra.com/ui/en/empty/) · [Result](https://framework.hai-infra.com/ui/en/result/) · [PageHeader](https://framework.hai-infra.com/ui/en/page-header/)

<a id="datatable-options"></a>

#### Data table columns and sorting

Numeric fields with a camel-case `At` or snake-case `_at` suffix are shown as millisecond timestamps. Other numeric values are shown as received. Use the column's `render` callback for custom formatting.

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `columns[].key` | `keyof T` / `string` | Required | Selects the field used for display and sorting. |
| `columns[].label` | `string` | Required | Text displayed in the column heading. |
| `columns[].width` | `string` | Automatic | Sets a CSS width such as `8rem`. |
| `columns[].align` | `left` / `center` / `right` | Inherited table styles | Sets horizontal cell alignment. |
| `columns[].sortable` | `boolean` | Off | Enables sorting via the column heading. Without `onsort`, only the current `data` is sorted. |
| `columns[].render` | `(item: T) => string` | Field value | Receives the row and formats cell text. A `cell` snippet takes over rendering when supplied. |
| `columns[].onclick` | `(item: T) => void` | Unset | Receives the corresponding row when its cell in this column is clicked. |
| `selection` | `single` / `multiple` | Off | Add a single or multiple selection column on the left. The header toggles eligible rows on this page and shows partial selection. |
| `selectedKeys` | `(string \| number)[]` | `[]` | Bind with `bind:selectedKeys` to keep keys from other pages. Use a stable, unique string or number for `keyField`. Selections stay out of table preferences. |
| `isRowSelectable` | `(row: T) => boolean` | All eligible | Return `false` to disable a row and exclude it from select all. |
| `onselectionchange` | `(keys) => void` | Optional | Receives all selected keys after each change. Checking a row does not call `onrowclick`. |
| `preferencesKey` | `string` | Off when omitted or empty | Give each table a stable key to enable Column settings and remember sorting, column order and visibility in the browser. [Storage example](../data/ui.en.md#table-preferences) |
| `sortKey / sortDir` | `string` / `asc` / `desc` / `null` | Unsorted | Control the active sorting when `onsort` is supplied. |
| `onsort` | `(key, dir) => void` | Table sorts the current data | When supplied, the host receives sort requests and passes in the updated rows. The table leaves their order intact. |

The table restores preferences on the client when it mounts or its key changes. Each column needs a unique string representation of its `key`. The table ignores removed columns and appends new ones in declaration order. If the browser blocks storage, changes still apply to the current component.

In controlled mode, the host’s `sortKey` and `sortDir` take priority. If the host omits `sortKey` and the saved column still supports sorting, the table calls `onsort(key, dir)` once to restore it. This can trigger an extra query.

<a id="table-sort-storage"></a>

#### Restore the sort before the first request

For a server-paginated user list, read the saved sort on the client before loading the first page. Give explicit sort options priority. Use the same field and direction for the request and the table’s `sortKey` and `sortDir`. Pass the same `preferencesKey` to `DataTable`.

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.readTableSort` | Read a saved sort | Table key and array of allowed fields, both required | Returns `{ key, dir }` or `undefined` if the sort is missing, invalid, disallowed or inaccessible | `ui.readTableSort('users', ['username', 'createdAt'])` |
| `ui.clearTableSort` | Clear only the sort | Table key, required | Returns `true` on a successful write and `false` for a blank key or a failed write | `ui.clearTableSort('users')` |

```ts
import { ui } from '@h-ai/ui'

const preferencesKey = 'users'
const sortableKeys = ['username', 'createdAt'] as const
const defaults = { key: 'createdAt', dir: 'desc' } as const
type UserSort = { key: typeof sortableKeys[number], dir: 'asc' | 'desc' }

export function initialQuery(explicit?: UserSort) {
  const sort = explicit ?? ui.readTableSort(preferencesKey, sortableKeys) ?? defaults
  return { page: 1, sortBy: sort.key, sortDirection: sort.dir }
}

export function resetQuery() {
  ui.clearTableSort(preferencesKey)
  return initialQuery(defaults)
}
```

On reset, reload page one with the returned parameters and update the controlled header. The current query can still use the default sort if storage is unavailable. Clearing the sort keeps column order and visibility. Resetting columns keeps the sort. See [stored table preferences](../data/ui.en.md#table-preferences).

<a id="table-details"></a>

#### Row details and column summaries

Choose `data` or `loadPage` independently on each table. With `pagination`, a static array is sorted before slicing. When supplied, `loadPage({ page, pageSize, sortKey, sortDir, signal })` takes precedence and returns `Promise<{ items, total }>`. Count all matching rows in `total`. Keep the loader stable, pass the signal to the request and validate access and sort fields on the server. Expanding mounts the child and collapsing aborts its request. Each table offers retry and ignores stale responses.

The built-in pager is on by default for loaders. `bind:page` starts at 1 and `bind:pageSize` defaults to 10. Sorting or changing the page size resets the page to 1. The `pagination` object accepts `showTotal`, `showPageInfo`, `showFirstLast`, `showJumper`, `showSizeChanger`, `pageSizeOptions` and `labels`. Use `pagination={false}` for an external pager. Children inherit `density` unless overridden. Compact, normal and comfortable map to `xs`, `sm` and `md` for navigation, text, size selector and jump field. Density preserves the row count.

`defaultExpanded` and `showExpandAll` both default to `false`. The former opens eligible rows when first seen. Explicit `expandedKeys`, including an empty array, take priority. The double chevron in the header toggles eligible rows on this page only, respecting `isRowExpandable`. Manual collapses survive sorting and page changes in the same table instance. Bind a child's page and sort by parent key to persist them across unmounts.

```svelte
<script lang="ts">
  import { DataTable } from '@h-ai/ui'

  type Row = { id: string, name: string }
  type Query = { page: number, pageSize: number, sortKey?: string, sortDir?: 'asc' | 'desc' | null, signal: AbortSignal }
  type Page = { items: Row[], total: number }
  let { loadOrders, loadLines }: {
    loadOrders: (query: Query) => Promise<Page>
    loadLines: (id: string, query: Query) => Promise<Page>
  } = $props()
  const columns = [{ key: 'name', label: 'Name', sortable: true }]
</script>

<DataTable keyField="id" {columns} loadPage={loadOrders} pageSize={10} showDensity
  showExpandAll pagination={{ showJumper: true, showSizeChanger: true }}>
  {#snippet rowDetail(order)}
    <DataTable keyField="id" {columns} loadPage={query => loadLines(order.id, query)} pageSize={5} />
  {/snippet}
</DataTable>
```

Place a child table and a pager in `rowDetail(row)`. Give each parent a unique number or string key. Store page, sort and loading state by parent key so each child table works independently. Use `bind:expandedKeys` to control expansion, `isRowExpandable` to skip empty details, and `onexpandedchange` to receive the complete list of expanded keys. You can load newly expanded rows in this callback.

```svelte
<script lang='ts'>
  import { Button, DataTable, Pagination } from '@h-ai/ui'
  const { onview }: { onview: (sku: string) => void } = $props()
  const orders = [
    { id: 'ORD-42', items: [{ sku: 'A', qty: 2 }, { sku: 'B', qty: 4 }, { sku: 'C', qty: 1 }] },
    { id: 'ORD-43', items: [{ sku: 'D', qty: 3 }] },
  ]
  let pages = $state<Record<string, number>>({})
  let expandedKeys = $state<(string | number)[]>(['ORD-42'])
</script>

<DataTable keyField="id" data={orders} bind:expandedKeys striped
  columns={[{ key: 'id', label: 'Order', aggregate: 'count' }]}
  isRowExpandable={order => order.items.length > 0}>
  {#snippet rowDetail(order)}
    {const page = $derived(pages[order.id] ?? 1)}
    <DataTable keyField="sku" data={order.items.slice((page - 1) * 2, page * 2)}
      columns={[{ key: 'sku', label: 'Product' },
        { key: 'qty', label: 'Quantity', sortable: true, aggregate: ['sum', 'avg'] }]}>
      {#snippet actions(item)}
        <Button onclick={() => onview(item.sku)}>View</Button>
      {/snippet}
    </DataTable>
    <Pagination {page} pageSize={2} total={order.items.length}
      onchange={next => pages[order.id] = next} />
  {/snippet}
</DataTable>
```

Stripes are on by default. Only parent records determine the alternating backgrounds. Detail rows, child tables and footers do not affect the sequence. Use `striped={false}` to turn stripes off.

Set `columns[].aggregate` to one method or an array. In `page` scope, summaries follow visible columns and read raw values from `data`. `count` skips nulls, undefined values, blank strings and nonfinite numbers. Zero and booleans count. `sum`, `avg`, `min` and `max` use finite numbers only and show “—” if none exist.

![Page statistics for hours and points](../images/ui-table-aggregates.en.png)

For long tables, set `maxHeight="23rem"` to keep the header and totals visible during scrolling. Enable `showDensity` for the header menu and use `bind:density` to read `compact`, `normal` or `comfortable`. Use `Pagination` to control page and page size. Return to page one when the size changes. Pass only the current page to `data`.

![25 rows per page from 10,000 records](../images/ui-table-large.en.png)

<a id="table-selection"></a>

#### Select rows across pages

The header selects or deselects the current page by default. Pass all eligible keys in the filtered results as `allSelectableKeys`. After selecting one page, choose “Select all 6 results”. The header menu also offers page, all and clear actions. Deselecting one page keeps the other page checked. Clearing selection removes only keys in the filtered results.

For server pagination, replace `data` on page changes and keep `selectedKeys`. Update the list of eligible keys when filters or permissions change. Exclude disabled records on other pages. `isRowSelectable` checks the supplied rows. Use page scope if only a total is available. All-page selection requires the full list of keys. The host supplies batch actions and checks permissions.

![Six selected records across two pages](../images/ui-component-table-selection.en.png)

The header and footer share `bind:selectionScope`. Switching in the footer keeps checked rows. Summaries cover the current page (`page`) or all filtered results (`all`) regardless of individual checkboxes. You can use `loadAggregates` without enabling selection.

In `all` scope, `loadAggregates({ columns, signal })` receives visible summary columns such as `[{ key: "hours", methods: ["sum", "avg"] }]`. Forward the filters, columns and cancellation signal to the application endpoint. Use the same access rules and filters as the list, omit pagination and return a result such as `{ hours: { sum: 84, avg: 14 } }`. Change `aggregateKey` when filters, account or data change and keep it stable across pages. Refreshing or returning to the page cancels stale requests. Failed requests can be retried. An absent loader displays a notice and missing values appear as “—”. Six local records simulate the async service below.

```svelte
<script lang='ts'>
  import { DataTable, Pagination } from '@h-ai/ui'
  const rows = [4, 6, 8, 12, 24, 30].map((hours, id) => ({ id, hours }))
  let page = $state(1)
  let selectedKeys = $state<(number | string)[]>([])
  let selectionScope = $state<'page' | 'all'>('page')
</script>

<DataTable data={rows.slice((page - 1) * 3, page * 3)} keyField="id"
  columns={[{ key: 'id', label: 'ID' }, { key: 'hours', label: 'Hours', align: 'right', aggregate: ['sum', 'avg'] }]}
  selection="multiple" bind:selectedKeys bind:selectionScope
  allSelectableKeys={rows.map(row => row.id)} aggregateKey="team-week"
  loadAggregates={async ({ signal }) => {
    signal.throwIfAborted()
    const sum = rows.reduce((value, row) => value + row.hours, 0)
    return { hours: { sum, avg: sum / rows.length } }
  }} />
<Pagination bind:page total={rows.length} pageSize={3} />
```

<a id="admin-workflows"></a>

#### Combine components in an admin workspace

Set `TreeNode.icon` to an icon class or a Svelte snippet that receives the selected and expanded states. Click the icon or label to select, and the chevron to expand. Navigate with arrows, then press Enter or Space. Search covers names and descriptions. Clearing it restores expansion. Use unique IDs and customize row content with `item`.

- **Dashboard and permission counts** Dashboard cards use `MetricCard` and link to lists when access is granted. On the permissions page, distinguish total matches from page counts. Use `Popover` for the breakdown by resource and action on this page.
- **Roles and permissions** In a role’s details, search the permission directory with `TreeView`. `MasterDetail` lists the permissions in the current group. Switching groups leaves access grants unchanged.
- **Users and audit records** Use `filterSummary` for the applied filters and their source, and `resultCount` for the number of matches. Remove one filter while keeping edits to other fields for the next search.
- **Read events** Select rows on the current page with `DataTable`. Use `LogViewer` in a `Drawer` to read them oldest first. Clear the selection when results change. Omit raw details, query strings and fragments from the summary.

![Permission groups and role details in the Chinese admin console](../images/ui-admin-roles.png)

<a id="pagination-options"></a>

#### Pagination control fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `page / total` | `number` | Supplied by the caller | Current page and total matching rows. Page numbers start at 1. |
| `pageSize` | `number` | `10` | Used to calculate the number of pages. |
| `showTotal / showPageInfo / showFirstLast` | `boolean` | `true` | Show the total row count, page information, and first/last buttons respectively. |
| `showJumper / showSizeChanger` | `boolean` | `false` | Show the page jump input and the page size selector respectively. |
| `pageSizeOptions` | `number[]` | `[10, 20, 50, 100]` | Supplies choices only when the page size selector is displayed. |
| `labels` | `PaginationProps["labels"]` | Current component translations | Overrides pager text. The `total` label uses `{count}`, `pageSize` uses `{size}`, and `pageInfo` uses `{page}` and `{total}`. |

```svelte
<script lang="ts">
  import { DataTable, Pagination } from '@h-ai/ui'

  let page = $state(1)
  const data = [{ id: 'b2', name: 'Bex' }, { id: 'a1', name: 'Ada' }]
  const columns = [{ key: 'name', label: 'Name', sortable: true }]
</script>

<DataTable {data} {columns} keyField="id" />
<Pagination bind:page total={42} pageSize={10} showJumper />
<output>{page}</output>
```

The table starts with Bex, Ada. Clicking Name once reorders it to Ada, Bex. There are five pages and jumping to page 3 displays `3`.

#### Scenario: Display records and handle pagination

```svelte
<script lang='ts'>
  import { Button, Input, Modal } from '@h-ai/ui'
  let username = $state('')
  let open = $state(false)
</script>
<!-- Forward the supplied test and analytics attributes. Clicking Save opens the bound dialog. -->
<Button data-testid='save-button' data-analytics-id='settings.save' onclick={() => { open = true }}>保存</Button>
<!-- Render the identified input and sync edits to username. -->
<Input data-testid='username-input' bind:value={username} />
<!-- Use the bound open state to show confirmation for the entered username, with the given test ID. -->
<Modal data-testid='confirm-modal' bind:open>确认保存 {username}？</Modal>
```

ACP controls and feedback components also accept `data-*` attributes. `AcpStopButton` forwards them to the button, `FeedbackForm` to the form, and `FeedbackModal` to the `dialog` element.

<a id="mobile"></a>

### Handle mobile interaction: mobile components

Use mobile components to connect navigation, action sheets, refresh gestures and paginated lists to the application.

#### Interface list

[ActionSheet](https://framework.hai-infra.com/ui/en/action-sheet/) · [AppBar](https://framework.hai-infra.com/ui/en/app-bar/) · [BottomNav](https://framework.hai-infra.com/ui/en/bottom-nav/) · [InfiniteScroll](https://framework.hai-infra.com/ui/en/infinite-scroll/) · [PullRefresh](https://framework.hai-infra.com/ui/en/pull-refresh/) · [SafeArea](https://framework.hai-infra.com/ui/en/safe-area/) · [SwipeCell](https://framework.hai-infra.com/ui/en/swipe-cell/)

#### Scenario: Handle mobile navigation, refresh and loading

The application supplies entries for navigation, action sheets and swipe actions. Its `loadMore` callback appends the next page and sets `hasMore` to `false` after the last page. Its `refresh` callback reloads the first page. Loading can be triggered by scrolling either the page or a self-contained list.

<a id="workspace"></a>

### Organize workspaces and settings: layouts

Arrange headings, actions and content in a workspace while retaining query fields in page state.

#### Interface list

[SettingsModal](https://framework.hai-infra.com/ui/en/settings-modal/) · [SettingsLayout](https://framework.hai-infra.com/ui/en/settings-layout/) · [WorkspaceLayout](https://framework.hai-infra.com/ui/en/workspace-layout/) · [FilterBar](https://framework.hai-infra.com/ui/en/filter-bar/) · [TableToolbar](https://framework.hai-infra.com/ui/en/table-toolbar/) · [WorkspaceSidebar](https://framework.hai-infra.com/ui/en/workspace-sidebar/) · [WorkspaceLink](https://framework.hai-infra.com/ui/en/workspace-link/) · [WorkspaceNavigation](https://framework.hai-infra.com/ui/en/workspace-navigation/)

<a id="workspace-navigation"></a>

#### Add workspace navigation to a business app

Use `header`, `children` and `footer` in `WorkspaceSidebar` for the brand, links and fixed actions. Place links directly inside `nav`. Set `aria-current="page"` on the current page or `aria-current="true"` on its group. The app controls width and collapse with `SplitPane`. Reuse the menu in a `Drawer` on narrow screens.

Wrap the content in `WorkspaceNavigation` and pass the argument of `children(navigation)` to `WorkspaceLayout`. Filter by permission and resolve URLs in the application. The primary link opens the first authorized page. Existing custom headers may still use `WorkspaceLayout.navigation` directly. `WorkspaceLink` accepts `href`, `label`, optional `description`, `icon` and `layout="tile"`.

| Input | Usage |
| --- | --- |
| `items: readonly WorkspaceNavigationItem[]` | Pages use `{ label, href }`. Groups use `{ label, children }`. URLs must be unique, as must sibling group labels. Empty groups disappear. |
| `label: string`, `current?: string` | Section name and exact active href, including any relevant query or fragment. No match leaves all links unmarked. |
| `mode?` | `auto` uses visible pages, nesting and measured space. `horizontal` includes group paths, `vertical` lists pages, `tree` adds disclosure and search. [Choose a layout](../design/README.en.md#navigation) |
| `children?`, `footer?` | With content, the side pane can collapse and resize. A drawer replaces it below 640 CSS px of container width. Without content only the menu appears. Use `vertical` or `tree` inside an existing mobile drawer. `footer` sits below the side menu. |
| `onselect?: (href: string) => void` | Close an external drawer on selection. The anchor still handles navigation. `class` styles the wrapper, `data-*` goes to the navigation and page attributes go to links. |

This example shows the orders page. In an app, derive `current` from the route and localize the labels.

```svelte
<script lang="ts">
  import { WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'

  const items = [
    { label: 'Orders', href: '/orders' },
    { label: 'Returns', href: '/returns' },
  ]
</script>

<WorkspaceNavigation label="Sales" {items} current="/orders" mode="auto">
  {#snippet children(navigation)}
    <WorkspaceLayout title="Orders" {navigation}>Orders</WorkspaceLayout>
  {/snippet}
</WorkspaceNavigation>
```

#### Scenario: Combine filters and records in a workspace

```svelte
<script lang='ts'>
  import { Button, FilterBar, Input, Select, WorkspaceLayout } from '@h-ai/ui'

  let search = $state('')
  let status = $state('')
</script>

<div class='flex h-dvh min-h-0'>
  <!-- Render the translated workspace title and its filter toolbar. -->
  <WorkspaceLayout title={m.page_title()}>
    <!-- Show the active status count and call the app's clearFilters when reset is requested. -->
    <FilterBar activeCount={status ? 1 : 0} onreset={clearFilters}>
      <!-- Put the small search input in the leading slot and update search as the user types. -->
      {#snippet leading()}<Input size='sm' bind:value={search} placeholder={m.search()} />{/snippet}
      <!-- Put the small search button in the actions slot and invoke loadRows on click. -->
      {#snippet actions()}<Button size='sm' onclick={loadRows}>{m.search()}</Button>{/snippet}
      <!-- Offer the app's status choices and write the selected value to status. -->
      <div class='w-40'><Select size='sm' bind:value={status} options={statusOptions} /></div>
    </FilterBar>
  </WorkspaceLayout>
</div>
```

<a id="notifications"></a>

### Report operation results: `toast`, `messageBox`

Send results, errors and confirmation to shared hosts; use returned IDs to remove individual notifications.

#### Interface list

[Alert](https://framework.hai-infra.com/ui/en/alert/) · [ToastContainer](https://framework.hai-infra.com/ui/en/toast-container/) · [ErrorPage](https://framework.hai-infra.com/ui/en/error-page/)

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.useToastFeedback(message, variant?)` | Show a reactive error or status in the shared toast host | `message` provides a localized message or no value. Optional `variant` defaults to `error`. | `void; source-owned toast lifecycle` | `ui.useToastFeedback(() => ui.errorMessage(error))` |
| `ui.notifySuccess(message, duration?)` | Report a successful operation | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `toast ID string` | `ui.notifySuccess(m.saved())` |
| `ui.notifyInfo(message, duration?)` | Show an informational result | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `toast ID string` | `ui.notifyInfo(m.loading())` |
| `ui.notifyWarning(message, duration?)` | Show a warning the user can act on | `message` is the localized warning. `duration` is the time before dismissal in milliseconds. It defaults to 5000. Use 0 to keep it visible. | `toast ID string` | `ui.notifyWarning(m.warning())` |
| `ui.notifyError(error, fallback?, duration?)` | Show a safe error message | `error` supplies the failure from which to extract a safe message and trace ID. `fallback` is localized text for failures without a displayable message. `duration` defaults to 5000 ms. Use 0 to keep it visible. | `toast ID string; internal exception text hidden` | `ui.notifyError(error, m.retry())` |
| `ui.errorMessage(error, fallback?)` | Extract a message safe to show to the user | `error` is the failure to read for a safe display message. `fallback` is localized text to use when no displayable message is available. | `safe localized string` | `ui.errorMessage(error, m.retry())` |
| `ui.toast.add(props)` | Add a notification | `props` sets the text, style, duration, position and dismiss controls. See [notification fields](#toast-options). | `string item ID` | `ui.toast.add({ message: m.saved(), variant: "success" })` |
| `ui.toast.success(message, duration?)` | Report success | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.toast.success(m.result())` |
| `ui.toast.info(message, duration?)` | Show information | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.toast.info(m.result())` |
| `ui.toast.warning(message, duration?)` | Show a warning | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.toast.warning(m.result())` |
| `ui.toast.error(message, duration?)` | Show a safe error | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.toast.error(m.result())` |
| `ui.toast.remove(id)` | Remove one notification by ID | `id` is the identifier returned when the notification was created. It selects the notification to act on. | `void` | `ui.toast.remove(id)` |
| `ui.toast.clear()` | Clear all notifications | No arguments. | `void` | `ui.toast.clear()` |
| `ui.message.add(options)` | Add a notification | `options` is localized text or an object specifying text, style, duration and dismiss controls. See [message fields](#message-options). | `string item ID` | `ui.message.add({ message: m.saved(), type: "success" })` |
| `ui.message.success(message, duration?)` | Report success | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.message.success(m.result())` |
| `ui.message.info(message, duration?)` | Show information | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.message.info(m.result())` |
| `ui.message.warning(message, duration?)` | Show a warning | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.message.warning(m.result())` |
| `ui.message.error(message, duration?)` | Show a safe error | `message` is the localized text to display. `duration` is the time before automatic dismissal in milliseconds. It defaults to 3000. Use 0 to keep it visible. | `string item ID` | `ui.message.error(m.result())` |
| `ui.message.remove(id)` | Remove one notification by ID | `id` is the identifier returned when the notification was created. It selects the notification to act on. | `void` | `ui.message.remove(id)` |
| `ui.message.clear()` | Clear all notifications | No arguments. | `void` | `ui.message.clear()` |
| `ui.toast.pause(id)` | Pause automatic dismissal | `id` is the identifier returned when the notification was created. It selects the notification to act on. | `void` | `ui.toast.pause(id)` |
| `ui.toast.resume(id)` | Resume automatic dismissal | `id` is the identifier returned when the notification was created. It selects the notification to act on. | `void` | `ui.toast.resume(id)` |
| `ui.messageBox.confirm(options)` | Wait for confirmation or cancellation | `options` is localized text or an object configuring the title, buttons and closing behavior. See [dialog fields](#message-box-options). | `Promise<boolean>; host handles confirmation/cancellation` | `ui.messageBox.confirm({ message: m.confirm() })` |
| `ui.messageBox.alert(options)` | Wait for acknowledgement | `options` is localized text or an object configuring the title, buttons and closing behavior. See [dialog fields](#message-box-options). | `Promise<boolean>; host handles confirmation/cancellation` | `ui.messageBox.alert({ message: m.confirm() })` |

<a id="toast-options"></a>

##### Toast fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `message` | `string` | Required | Localized text displayed in the toast. |
| `variant` | `Variant` | `info` | Sets the toast’s visual style. |
| `duration` | `number` | `3000` ms | Starts when the toast becomes visible. Zero disables automatic dismissal. |
| `position` | `top-right` / `top-center` / `top-left` / `bottom-right` / `bottom-center` / `bottom-left` | `bottom-right` | Chooses one of six placements. All placements share a queue. |
| `dismissible` | `boolean` | `true` | Controls the manual dismiss button. |
| `traceId` | `string` | Unset | A valid public trace ID enables the disclosure that shows it on demand. |

<a id="message-options"></a>

##### Message fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `message` | `string` | Required | Localized message to display. A direct string supplies this field. |
| `type` | `info` / `success` / `warning` / `error` | `info` | Sets this message’s appearance in the shared queue. |
| `duration` | `number` | `3000` ms | Time before automatic dismissal in milliseconds. Use 0 to disable automatic dismissal. |
| `closable` | `boolean` | `true` | Shows or hides the manual dismiss button. |

<a id="message-box-options"></a>

##### Message box fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `message` | `string` | Required | Dialog body. A direct string supplies this field. HTML markup is displayed literally. |
| `title` | `string` | Localized title | Overrides the title. |
| `type` | `confirm` / `alert` | Set by the method | Overrides the mode selected by the method. `showCancel` controls whether the cancel button is visible. |
| `iconType` | `info` / `success` / `warning` / `error` | `warning` for confirm, `info` for alert | Overrides the icon next to the message. |
| `confirmText` | `string` | Localized confirm label | Overrides the confirm label. |
| `cancelText` | `string` | Localized cancel label | Applies when the cancel button is visible. |
| `confirmVariant` | `default` / `primary` / `warning` / `error` | `primary` | Styles the confirm button. |
| `showCancel` | `boolean` | `true` for confirm, `false` for alert | Toggles the cancel button. |
| `closeOnClickModal` | `boolean` | `true` | Allows clicking the backdrop to initiate closing. |
| `showClose` | `boolean` | `true` | Shows the close button in the top corner. |
| `beforeClose` | `MessageBoxOptions["beforeClose"]` | Unset | Receives the action and an instance that can set loading state. Returning or resolving to `false` keeps the dialog open. |

#### Scenario: Show results and manage notification lifetime

```svelte
<script>
  import { ToastContainer, ui } from '@h-ai/ui'

  function notify() {
    // Queue the supplied message as a success toast.
    ui.toast.success('操作成功')
    // Queue the supplied message using the error style.
    ui.toast.error('操作失败')
    // Queue the supplied caution message as a warning.
    ui.toast.warning('请注意')
    // Queue the info message with a 5,000 ms lifetime.
    ui.toast.info('提示信息', 5000) // 自定义持续时间
  }
</script>

<button onclick={notify}>通知</button>
<!-- Mount the view that renders the four notifications queued by notify. -->
<ToastContainer />
```

#### Scenario: Keep a warning visible until it is dismissed

```ts
import { ui } from '@h-ai/ui/toast'

export function warn(message: string) {
  return ui.toast.add({ message, variant: 'warning', duration: 0 })
}
```

The warning uses the app position and stays visible until dismissed.

#### Scenario: Show a brief message after saving

```ts
import { ui } from '@h-ai/ui'

const id = ui.message.add({ message: 'Saved 2 records', type: 'success', duration: 2000 })
```

The call returns a notification ID. The success message disappears after two seconds.

#### Scenario: Ask the user to confirm

Mount `MessageBoxContainer` in the root layout before running this example.

```ts
import { ui } from '@h-ai/ui'

const accepted = await ui.messageBox.confirm({
  message: 'Submit 2 drafts?',
  closeOnClickModal: false,
})
```

Clicking the backdrop leaves the dialog open. Confirm resolves `accepted` to `true`; Cancel resolves it to `false`.

<a id="auth"></a>

### Connect sign-in and permission UI: auth components

Forms collect credentials and call host authentication actions. Public policy controls available choices; the server verifies access.

#### Interface list

[AuthPanel](https://framework.hai-infra.com/ui/en/auth-panel/) · [AuthShell](https://framework.hai-infra.com/ui/en/auth-shell/) · [LoginForm](https://framework.hai-infra.com/ui/en/login-form/) · [RegisterForm](https://framework.hai-infra.com/ui/en/register-form/) · [ForgotPasswordForm](https://framework.hai-infra.com/ui/en/forgot-password-form/) · [ResetPasswordForm](https://framework.hai-infra.com/ui/en/reset-password-form/) · [ChangePasswordForm](https://framework.hai-infra.com/ui/en/change-password-form/) · [PasswordInput](https://framework.hai-infra.com/ui/en/password-input/) · [ReauthenticationDialog](https://framework.hai-infra.com/ui/en/reauthentication-dialog/) · [PermGuard](https://framework.hai-infra.com/ui/en/perm-guard/) · [UserProfile](https://framework.hai-infra.com/ui/en/user-profile/) · [SessionRecoveryDialog](https://framework.hai-infra.com/ui/en/session-recovery-dialog/) · [SensitiveOperationsForm](https://framework.hai-infra.com/ui/en/sensitive-operations-form/)

Use `ui.authErrorMessage(error)` from `@h-ai/ui/i18n` for localized sign-in errors. Missing users, invalid credentials and disabled accounts share the message “Username or password is incorrect, or the account is unavailable.”

On registration, `AuthPanel` uses `error.ext.field` from a `USER_ALREADY_EXISTS` response (HTTP 409) to show a localized message and trace ID on the username, email or phone field. A missing or hidden field falls back to a general message.

`UserProfile.onsubmit` receives `UserProfileSubmitData` with all fields optional. It includes only changed visible fields. An empty string clears a value. The callback is skipped when nothing changes. Return `true` to confirm a save and exit editing. Returning `false` or throwing keeps the draft. An exception also displays a notification. Canceling restores the saved values from `user`.

`UserProfile` calls `onavatarchange(file)` when an image is selected. With `avatarUploadUrl`, it calls `onavatarchange(file, avatarUploadUrl)`. The app validates the file and destination and performs the upload.

`LoginForm` counts down to the resend deadline and stops its timer at expiry or unmount. The server decides whether another code can be sent.

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.matchPermission(required, userPermissions)` | Check permission for frontend presentation | `required` is the permission the UI action needs. `userPermissions` lists the permission keys granted to the current user. | `boolean; not server authorization` | `ui.matchPermission("orders:read", ["orders:*"])` |
| `ui.setPermissionContext(getPermissions)` | Provide current permissions to descendant components | `getPermissions` returns the current permission keys. Register it during component initialization. | `void` | `ui.setPermissionContext(() => user.permissions)` |
| `ui.usePermission()` | Read the current permission context | `none; component initialization only` | `PermissionContext with hasPerm/hasAnyPerm/hasAllPerms` | `ui.usePermission()` |
| `ui.createSensitiveActions(options)` | Request proof for one sensitive operation | `options` provides the `reauthenticate` callback for step-up verification and an optional `publicConfig` callback for reading public policy. | `SensitiveActions: configure/authorize/submit/cancel` | `ui.createSensitiveActions(actions)` |
| `ui.createSessionRecovery()` | Coordinate signing the same user back in | `none; configure public config and current user afterward` | `SessionRecovery controller` | `ui.createSessionRecovery()` |

<a id="external-login"></a>

Sign-in errors remain visible with OAuth2 as the only option. With mixed methods the login form handles the notification. Use the [AuthPanel playground](https://framework.hai-infra.com/ui/en/auth-panel/) to try directory selection, linking and cancellation with a fictional account.

#### Scenario: Choose the company directory or GitLab in the sign-in panel

Pass [public IAM settings](../data/iam.en.md#response-public-config) and [API Client actions](api-client.en.md#auth-actions) to `AuthPanel`. It reads each name and ID from `config.externalProviders`. Choosing the directory sends `method: 'ldap'` and `providerId` to `actions.login`. GitLab starts with `actions.startOAuth2`. The panel saves the verifier in the current tab, redirects, then reads and removes the verifier before calling `actions.loginWithOAuth2`.

When `bindingRequired` is present, the panel asks for the existing account’s local password. It calls `actions.bindExternal` before reporting successful sign-in. [External sign-in and linking](iam.en.md#external-login)

#### Scenario: Connect public policy and authentication actions

```svelte
<!-- actions 为 Kit/API client 的标准认证动作；policy 为 IAM 公开再认证策略。 -->
<script lang='ts'>
  import { type SensitiveActionsOptions, ReauthenticationDialog, ui } from '@h-ai/ui'

  const { actions, policy }: { actions: SensitiveActionsOptions, policy: { enabled: boolean, operations: string[] } } = $props()
  // Create a reauthentication controller using the application's auth actions. It tracks the pending challenge and result.
  const confirmation = ui.createSensitiveActions(actions)
  $effect(() => {
    // Configure which operations require confirmation using the supplied IAM policy.
    confirmation.configure(policy)
    // Cancel the pending confirmation on effect cleanup, resolving the pending authorizer without a credential.
    return () => confirmation.cancel()
  })
// 业务动作 await confirmation.authorize(operation)；null 时中止该动作。
</script>
<!-- Show the challenge, loading state, and last error from the controller. Submit forwards the entered password and close cancels the request. -->
<ReauthenticationDialog
  open={confirmation.open}
  loading={confirmation.loading}
  error={confirmation.error}
  onsubmit={password => /* Send the entered password to the controller. Success resolves the operation credential, and failure updates the dialog error. */ confirmation.submit(password)}
  onclose={() => /* Cancel the pending request and resolve it without a credential. */ confirmation.cancel()}
/>
```

#### Scenario: Render agreements from public authentication settings

```yaml
agreements:
  showOnRegister: true
  showOnLogin: false
  userAgreementMarkdown: |

    **Terms of use**

    - Keep credentials private.
  privacyPolicyMarkdown: |

    Registration details manage accounts. Sessions verify identity.
  # userAgreementUrl: https://example.com/terms
  # privacyPolicyUrl: https://example.com/privacy
```

#### Scenario: Bind a controlled password field

```svelte
<script>
  import { PasswordInput } from '@h-ai/ui'

  let password = $state('')
</script>

<PasswordInput
  value={password}
  oninput={(e) => { password = e.currentTarget.value }}
  placeholder='Enter password'
  showStrength
/>
```

#### Scenario: Wire an optional interactive challenge

```svelte
<script lang='ts'>
  import type { ComponentProps } from 'svelte'
  import { AuthPanel } from '@h-ai/ui'
  const { config, actions, loginHelp, subscribeLabel }: Pick<ComponentProps<typeof AuthPanel>, 'config' | 'actions'> & {
    loginHelp: string
    subscribeLabel: string
  } = $props()
  let subscribe = $state(false)
</script>

<AuthPanel {config} {actions}>
  {#snippet loginHeader()}
    <p>{loginHelp}</p>
  {/snippet}
  {#snippet registerFields()}
    <label><input type='checkbox' bind:checked={subscribe} />{subscribeLabel}</label>
  {/snippet}
</AuthPanel>
```

<a id="uploads"></a>

### Select and upload files: storage components

Call uploadHandler after selection; image controls update their URL on success. The application owns file storage.

#### Interface list

[FileUpload](https://framework.hai-infra.com/ui/en/file-upload/) · [ImageUpload](https://framework.hai-infra.com/ui/en/image-upload/) · [AvatarUpload](https://framework.hai-infra.com/ui/en/avatar-upload/) · [FileList](https://framework.hai-infra.com/ui/en/file-list/)

#### Scenario: Choose files and call an upload service

Read selected files from `FileUpload.onchange`. The picker omits the empty file field from native form submissions. Supply `uploadHandler(file, { signal, onProgress })`, pass the signal to the request, and return `{ url?, response? }`. Images and avatars require a displayable `url`. Without a handler, files stay in the selection list and images use local previews. [Browser upload example](storage.en.md#browser-files)

`FileUpload` allows a retry after a failed transfer or cancellation by the handler. Size and type errors require a new selection. Clearing the list, removing a file or unmounting cancels the affected queued and active requests. Images and avatars use only the latest active result.

If `onupload` fails after transfer, the item stays uploaded and `onerror` reports the follow-up failure. Retry the application step using the existing upload result.

<a id="file-preview"></a>

#### Scenario: Preview an authorized PDF

Pass an authorized file record with `type: 'application/pdf'` and its URL to `FileList`. The built-in preview supports same-origin HTTP(S), cross-origin URLs readable through CORS, and same-origin Blob URLs. The response must declare `application/pdf` and contain a valid PDF header. The maximum file size is 20 MiB. Use a URL that serves the file directly. The viewer paints pages on a canvas and releases the request and renderer when closed. If loading or rendering fails, select Retry preview. Use `onpreview(file)` to hand the file to an application-managed preview when needed.

<a id="crypto"></a>

### Display encryption results: crypto components

Display real computed results; these components do not own keys or verify signatures.

#### Interface list

[EncryptedInput](https://framework.hai-infra.com/ui/en/encrypted-input/) · [HashDisplay](https://framework.hai-infra.com/ui/en/hash-display/) · [SignatureDisplay](https://framework.hai-infra.com/ui/en/signature-display/)

#### Scenario: Display ciphertext, digests and verification

Display computed ciphertext, digests and verification results; provide EncryptedInput encryption through onencrypt.

<a id="documents"></a>

### Read, edit and download documents: AI content

A Web Worker parses and highlights long Markdown documents in the browser. Streaming updates are coalesced. Multi-page PDF export captures the DOM first, then uses a Worker to find page breaks and encode page PNGs when OffscreenCanvas is available.

Pass text, Markdown, tables or document data to viewers and connect editing, downloads and citation actions.

#### Interface list

[MarkdownRenderer](https://framework.hai-infra.com/ui/en/markdown-renderer/) · [AiDocumentDownloadMenu](https://framework.hai-infra.com/ui/en/ai-document-download-menu/) · [AiDocumentEditor](https://framework.hai-infra.com/ui/en/ai-document-editor/) · [AiTableEditor](https://framework.hai-infra.com/ui/en/ai-table-editor/)

In the `AiDocumentEditor` toolbar, use `eyebrow` and `metaText` for context, `statusText` for the document state and `saveState` for the save result. With `onhistory`, the history button uses `historyActionLabel`, then `versionActionLabel`, then the localized default.

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.parseMarkdown(content, options?)` | Convert Markdown to safe display HTML | `content: string` is the Markdown source. See [parse options](#markdown-parse-options) for optional `options: MarkdownParseOptions`. | `HTML string; raw HTML escaped or allowlisted` | `ui.parseMarkdown("# Hello", { allowHtmlTags: false })` |
| `ui.renderMarkdownDocument(content, options?)` | Parse content with outline and code-block metadata | `content: string` is the Markdown source. See [parse options](#markdown-parse-options) for optional `options: MarkdownDocumentParseOptions`. | `MarkdownRenderResult with outline/codeBlocks/blocks` | `ui.renderMarkdownDocument("# Report", { allowHtmlTags: false })` |
| `ui.isLanguageSupported(lang)` | Check whether syntax highlighting supports a language | `lang` is the language identifier to check, such as `typescript`. | `boolean` | `ui.isLanguageSupported("typescript")` |
| `ui.highlightCode(text, lang)` | Escape and highlight source code for display | `text` is the original code. `lang` selects its highlighting rules. | `escaped/highlighted HTML string` | `ui.highlightCode("const total = 1", "typescript")` |
| `ui.resolveDocumentMarkdownContent(value, kind?, language?)` | Prepare document content as Markdown | `value` is the source content. `kind` defaults to `markdown`; `code` wraps the source in a fence. `language` labels that fence in code mode. | `Markdown string with a safe fence length` | `ui.resolveDocumentMarkdownContent("const x = 1", "code", "ts")` |
| `ui.resolveDocumentDownloadActions(actions?)` | Resolve configured document download choices | `actions` selects the download menu entries. Omit it or pass an empty array for Word, PDF and Markdown. See [download fields](#document-download-options). | `AiDocumentResolvedDownloadAction[]` | `ui.resolveDocumentDownloadActions([{ id: "markdown", label: "Markdown" }])` |
| `ui.downloadAiDocument(request)` | Download a document using the selected action | `request` specifies the download action, content, file name and source format. See [download fields](#document-download-options). | `Promise<void>; browser failure rejects, SSR does nothing` | `ui.downloadAiDocument({ actionId: "markdown", content: "# Report", filename: "report.md" })` |

<a id="document-download-options"></a>

#### Download menu and export fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `actions[].id` | `string` | Required | Selects a built-in action (`word`, `pdf`, `markdown`) or a host-defined menu action. |
| `actions[].label` | `string` | Built-in name or ID | Overrides the menu label. |
| `actions[].badgeLabel` | `string` | Built-in abbreviation or uppercased first four ID characters | Overrides the compact badge label. |
| `request.actionId` | `string` | Required | Chooses the built-in exporter for a direct download. |
| `request.content` | `string` | Required | Supplies Markdown, document text or raw code for the file. |
| `request.title` | `string` | Unset | Supplies export metadata and a name when no filename is given. |
| `request.filename` | `string` | Unset | Overrides the title-derived file name. |
| `request.sourceKind` | `MarkdownSourceKind` | `markdown` | Pass `code` for raw code. It is wrapped in a Markdown fence before export. |
| `request.codeLanguage` | `string` | Unset | Labels the fence when `sourceKind: "code"`. |

```ts
import { ui } from '@h-ai/ui'

const menu = ui.resolveDocumentDownloadActions([{ id: 'raw', label: 'Source' }])
// [{ id: 'raw', label: 'Source', badgeLabel: 'RAW' }]

const markdown = ui.resolveDocumentMarkdownContent('const count = 42', 'code', 'typescript')
// '```typescript\nconst count = 42\n```'
```

The custom action creates one menu entry with a `RAW` badge. Raw code becomes a language-tagged Markdown code block before export.

##### Markdown parse options

Both parsers accept optional `options`. Override only the fields you need.

| Field | Default | Effect |
| --- | --- | --- |
| `enableHighlight` | `true` | Highlight code blocks. |
| `showCopyButton` | `true` | Show the copy button on code blocks. |
| `breaks` | `true` | Render ordinary line breaks as `<br>`. Use `false` for Markdown paragraph rules. |
| `allowHtmlTags` | `false` | When enabled, only allowlisted raw HTML is rendered. |
| `showRunButton` | `false` | Document mode only. Shows a run entry point. The host authorizes execution. |
| `showCodePreviewToggle` | `false` | Document mode only. Add a code/preview toggle. |
| `codeViewCodeLabel / codeViewPreviewLabel` | `Code / Preview` | Document mode only. Labels for the two views when the toggle is enabled. |
| `codePreviewHint` | `''` | Document mode only. Optional text alongside the language label. |

Single-line `json` blocks use two-space indentation for display and copying. The original text is kept if the input exceeds 65,536 UTF-16 code units, nesting exceeds 64 levels, the formatted output exceeds 262,144 code units, or formatting would change literals or keys. Long code lines wrap. The `codeBlocks` array, source tab, execution and rewrite mapping always use the original text.

#### Scenario: Parse and preview document content

```ts
import { ui } from '@h-ai/ui'
// Parse the supplied heading as HTML. Raw HTML input is escaped with this option.
const html = ui.parseMarkdown('# Hello', { allowHtmlTags: false }) // heading HTML
// Parse the heading into a Markdown document result with an outline and blocks.
const document = ui.renderMarkdownDocument('# Hello') // outline and parsed blocks
// Check support for the TypeScript grammar. It returns true here.
ui.isLanguageSupported('typescript') // true
// Highlight the supplied TypeScript statement and return its safe HTML.
ui.highlightCode('const total = 1', 'typescript') // highlighted HTML
// Convert the supplied code to a TypeScript fenced Markdown block.
ui.resolveDocumentMarkdownContent('const total = 1', 'code', 'typescript') // fenced Markdown
// Resolve the supplied Markdown option into the enabled download actions.
const actions = ui.resolveDocumentDownloadActions([{ id: 'markdown', label: 'Markdown' }])
// Export # Hello through the Markdown browser download action as hello.md. Browser or export failures reject.
await ui.downloadAiDocument({ actionId: 'markdown', content: '# Hello', filename: 'hello.md' }) // browser download
```

<a id="edit-sales-table"></a>

#### Scenario: Edit a sales table

Start with a sales column and one record. Change the first row from 42 to 43. The `ontablechange` callback receives the full updated table, which the host can pass to its save service.

```svelte
<script lang='ts'>
  import { AiTableEditor, type AiTableData, type AiTableEditorChangePayload } from '@h-ai/ui'

  let tableData = $state<AiTableData>({
    table_columns: [{ key: 'sales', label: 'Sales', type: 'number' }],
    table_rows: [{ row_id: 'row-1', sales: 42 }],
  })

  function updateTable({ nextData }: AiTableEditorChangePayload) {
    tableData = nextData
  }
</script>

<AiTableEditor {tableData} editable ontablechange={updateTable} />
```

<a id="private-document-media"></a>

#### Scenario: Restrict images and identify Markdown source selections

Set `remoteImages={false}` on private documents to keep the rich text layout and display alternative text for images that require a request. Inline data images may still render. HTML run previews and Mermaid show source. Network images are allowed by default.

```svelte
<!-- Keep formatting for private Markdown. A remote image is replaced by its alternative text. -->
<AiDocumentEditor content={markdown} remoteImages={false} onrewrite={handleRewrite} />
```

The rewrite callback receives a `sourceRange` when the selection can be verified against the current `content` prop. Its offsets are half-open UTF-16 positions. The second word in `**repeat** / **repeat**` maps to `[15, 21)` with text `repeat`. Recheck the current revision and source slice before editing.

<a id="visual-document-edit"></a>

#### Scenario: Display Markdown and edit a document

Enable `editable` and use `bind:content` for live Markdown updates. Composition preserves the caret. `onpreviewinput` and `onpreviewblur` still report input and blur. Use source view for raw HTML, fences with extra metadata and complex structures. Unsupported changes leave the last valid source intact. The app handles saving. Switch between source and preview in [ArtifactWorkspace](#tool-workspaces).

Use the toolbar for undo, redo, paragraph styles, bold, italic, strikethrough, inline code, lists, quotes and links. Choose Insert table and select a size on the grid or enter the dimensions. The row count includes the header. Select a cell to insert rows above or below and columns to the left or right. Use Tab and Shift+Tab to move between cells, and Esc to return to the document. On narrow screens, choose lists and quotes from the paragraph menu and open the trash menu for deletion options. The header and last column are protected. Removing the entire table requires confirmation. Use Ctrl/Cmd+Z to undo and Ctrl/Cmd+Shift+Z to redo.

Select a cell to open the row menu on the left or the column menu above the table. The plus signs at the bottom and right append a row and a column respectively.

Use “Insert code or diagram” to add a block, or select “Edit source” on an existing standard fence. Select a language and copy the original code. Syntax highlighting returns when editing ends. The editor never runs your code. The Mermaid preview updates as you type and preserves your input on syntax errors. Press Esc to finish editing. Changes are already in the draft. With `remoteImages={false}` you can edit diagram source without rendering it.

```svelte

<MarkdownRenderer content={markdown} fontSize='1.125rem' allowHtmlTags />

<AiDocumentEditor
  title='Proposal'
  editable
  bind:content={documentMarkdown}
  fontSize={18}
  allowHtmlTags
  showToolbar
  showOutline={false}
/>
```

<a id="editor-commands"></a>

#### Scenario: Configure toolbars and slash commands

Set `size="sm"` once to make toolbars, menus, tables and the minimap compact. Both components accept `xs`, `sm`, `md`, `lg`, `xl`, `2xl`, `3xl` and `4xl`. Table text, padding and row heights scale together. Paragraph and code fonts stay the same. Omit the prop to keep the existing layout. Only use `toolbarSize`, `contextMenuSize` or `selectionMenuSize` to override an individual area.

Standalone documents have the minimap off by default. Enable `minimap` to show an overview on the right when the document exceeds one screen. Click or drag to scroll. Focus the minimap to use arrow keys, Page Up, Page Down, Home and End. Its width is limited on narrow screens.

While editing, Copy and Download appear as icons at the end of the formatting bar. The header shows the title, outline toggle and host actions as needed. Read-only documents keep file actions in the header. For a custom layout, place `copy` and `download` in `editToolbarActions` and hide the header with `toolbarActions={[]}`.

Set `showToolbar={false}` to hide both bars. Supply `toolbarActions` or `editToolbarActions` to order the buttons, pass `[]` to hide one bar, or omit the prop for the default layout. The header accepts `undo`, `redo`, `copy`, `download`, `history` and `close`. Undo, redo, history and close require matching callbacks. The formatting bar accepts `undo`, `redo`, `copy`, `download`, `style`, `bold`, `italic`, `strike`, `code`, `link`, `bulletList`, `orderedList`, `quote`, `block` and `table`.

Type `/` at the start of a line or after whitespace in editable text. Filter by name, ID or keyword. Use the arrow keys and Enter to choose, or Esc to keep your text. Type `/table` and press Enter for a three-column table with three rows including the header. Other defaults include `heading1` through `heading4`, `paragraph`, `bulletList`, `orderedList`, `quote`, `codeBlock`, `mermaid`, `image` and `divider`. Commands stay hidden in code, links, table cells and during IME composition. Set `slashActions={[]}` to disable them.

Use `/h1` through `/h4` to find a heading level. Type `/image`, enter the image URL and alt text, then confirm to insert the image into the Markdown. Cancel to keep the command. With `remoteImages={false}`, the editor shows alt text for network images and keeps their URLs in the source.

Start a paragraph with one of these markers and press Space. Ctrl/Cmd+Z restores the marker. Pasted text stays literal. IME input waits for composition to finish.

| Marker | Result |
| --- | --- |
| `#` through `######` | Heading levels 1–6 |
| `-`, `*`, `+` | Bulleted list |
| `1.`, `7.` | Numbered list starting at the given number |
| `>` | Block quote |
| `---` | Divider with the cursor in the next paragraph |

The menu starts with table, code block and Mermaid diagram. Type `/code` or `/mermaid` and press Enter to edit the source. Typing a third backtick on a blank line creates a code block and focuses its source editor. Select a language or press Ctrl/Cmd+Z to undo. The shortcut ignores inline text, tables, links, existing code blocks, pasted text and IME composition.

Mix built-in IDs and `MarkdownEditorAction` objects in any of the three lists. Each item needs a unique ID within the list. Supply a CSS class or Svelte snippet for `icon` and a localized `label`. The callback receives the current Markdown, selected text and an optional `insertText` function. In this example the button and `/date` insert the date as plain text.

```svelte
<script lang="ts">
  import { AiDocumentEditor, type MarkdownEditorAction } from '@h-ai/ui'
  let content = $state('# README')
  const date: MarkdownEditorAction = {
    id: 'date',
    label: 'Insert date',
    icon: 'icon-[tabler--calendar]',
    run: ({ insertText }) => insertText?.(new Date().toLocaleDateString()),
  }
</script>

<AiDocumentEditor editable bind:content showOutline={false}
  size="sm" minimap
  toolbarActions={[]}
  editToolbarActions={['undo', 'redo', 'bold', 'italic', 'table', date, 'copy', 'download']}
  slashActions={['table', 'codeBlock', 'mermaid', 'image', 'heading1', 'heading2', 'heading3', 'divider', date]} />
```

<a id="ag-ui-messages"></a>

### AG-UI messages and validation

Import the `AssistantMessage` and `ActivityMessage` types from `@h-ai/ui/ag-ui`. Validate an incoming Activity snapshot with `ActivitySnapshotEventSchema.safeParse(input)`. Use `data` when valid and preserve any available text if validation fails. Validate `content` against your app’s catalog.

<a id="acp-controls"></a>

### Display and operate ACP sessions

Import all 11 controls and types from `@h-ai/ui/acp` or the existing AI scene entry. String fields with `writeOnly` are masked and ignore defaults. Use external authorization for credentials. `AcpElicitation` accepts HTTPS URLs without credentials. Restrict them with `validateUrl(href)`. Return false or throw from `onopenurl(href)` to withhold confirmation.

`AcpToolCard` calls `onexpand` on opening and accepts `statusBadge` and `meta` snippets. `AcpPlan` supports `actions`. `AcpPermission` defaults to `pending`. The `approved`, `denied`, `expired` and `cancelled` states show read-only status, `resolvedSummary` and `details`.

Import the components from `@h-ai/ui/components/scenes/ai/index`. Use `MarkdownRenderer` for streamed answers and set `remoteImages={false}` to display remote images as alternative text. Use `AcpThought`, `AcpToolCard`, `AcpDiff`, `AcpTerminal`, and `AcpPlan` for thoughts, tool status, file changes, terminal output, and plans.

`AcpPermission`, `AcpElicitation`, `AcpConfigOptions`, `AcpCommandMenu`, `AcpSessionList`, and `AcpStopButton` pass user actions to host callbacks. The host supplies data based on negotiated capabilities and received events, validates actions against their session and request IDs, and updates the UI from server responses. [Props and example in Chinese](../../../packages/cli/templates/skills/hai-ui/reference.md#acp-交互控件) · [Agent compatibility](../development/ai-acp.en.md#agent-compatibility)

<a id="prototype"></a>

### Edit by ID and preview a read-only prototype `ui.patchPrototype` / `PrototypePreview`

The host chooses the permitted components and page. An edit produces a snapshot. The host authorizes the write and checks the revision when saving.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.prototypeCatalog` | Read the catalog | None | Read-only `DesignSystemCatalog` with versions, properties and limits | `ui.prototypeCatalog.components` |
| `ui.validatePrototype(input, allowed?)` | Validate every page | `input: unknown`. Omit `allowed` to allow all catalog components | An independent `UiPrototype` snapshot or `null` on failure | `ui.validatePrototype(input, ['text'])` |
| `ui.patchPrototype(current, patch, allowed?)` | Apply edits by ID | `current: { revision, document }`, `patch: UiPrototypePatch`, optional component allowlist `allowed` | `UiPrototypePatchResult` with a new snapshot on success. Failure leaves the original intact | `ui.patchPrototype(current, patch)` |
| `<PrototypePreview {input} {allowed} pageId="home" />` | Show a static page | `PrototypePreviewProps` with the same `allowed`. Omit `pageId` for the first page | Revalidates and renders nothing on failure or a missing page | `<PrototypePreview {input} />` |

Each page references a tree via `root`. Node IDs are unique, begin with a lowercase letter and contain up to 64 ASCII letters, digits, underscores or hyphens. Limits are 8 pages, 128 nodes, 12 levels and 32 children per `row` or `column` stack. Text allows 2,000 characters, labels and placeholders 120. Shared, cyclic, dangling and unreachable nodes are invalid. Markup is text. Extra properties, events and imports are rejected. Buttons and inputs are disabled.

Supply 1 to 272 ordered operations. Pass a full `node` to `addNode` or `replaceNode`, a full `page` to `addPage` or `replacePage`, and an `id` to `removeNode` or `removePage`. Add requires an unused ID. Replace and remove require an existing ID. Replacement preserves position and additions go last. To reorder a layout, replace the `stack` with its `children` in the desired order.

A batch may reference a node before adding it. The tree is checked at the end and a failure discards the whole batch. The same original, catalog and operations produce the same output. The `@h-ai/ui/prototype` entry exposes `ui` without loading Svelte. Its `UiPrototypeSchema` and `UiPrototypePatchSchema` describe tool input shapes. Use `ui.validatePrototype` or `ui.patchPrototype` to also check references and permissions.

#### Scenario: Preview two pages before saving

```svelte
<script lang="ts">
  import { PrototypePreview, ui } from '@h-ai/ui'

  const allowed = ['stack', 'text', 'button', 'input'] as const
  const draft = ui.validatePrototype({
    version: ui.prototypeCatalog.version,
    catalog: ui.prototypeCatalog.id,
    pages: [{ id: 'home', root: 'form' }, { id: 'done', root: 'result' }],
    nodes: [
      { id: 'form', kind: 'stack', direction: 'column', children: ['name', 'send'] },
      { id: 'name', kind: 'input', placeholder: 'Name' },
      { id: 'send', kind: 'button', label: 'Submit' },
      { id: 'result', kind: 'text', text: 'Submitted' },
    ],
  }, allowed)
</script>

{#if draft}
  <PrototypePreview input={draft} {allowed} pageId="home" />
  <PrototypePreview input={draft} {allowed} pageId="done" />
{/if}
```

#### Edit only the submit button

```ts
import { ui, type UiPrototypePatch } from '@h-ai/ui/prototype'

const document = {
  version: ui.prototypeCatalog.version,
  catalog: ui.prototypeCatalog.id,
  pages: [{ id: 'home', root: 'send' }],
  nodes: [{ id: 'send', kind: 'button', label: 'Submit' }],
}
const patch: UiPrototypePatch = {
  catalog: document.catalog,
  baseRevision: 7,
  operations: [{ op: 'replaceNode', node: { id: 'send', kind: 'button', label: 'Confirm' } }],
}
const result = ui.patchPrototype({ revision: 7, document }, patch, ['button'])
const preview = result.success ? result.data.document : null
```

On success, pass `preview` to `PrototypePreview` to display revision 8. Applying the old patch to revision 8 returns `conflict`. Reload and review the edits before saving. A result of `invalid` indicates a bad document, operation, catalog or limit. See [prototype tools and conditional writes](tools.en.md#prototype-tools).

<a id="tool-workspaces"></a>

### Run tools and edit artifacts: workspaces

The host supplies tool catalogs, submission callbacks and accessible artifacts; the workspace displays progress and results.

While a save is pending, the user can apply an existing rewrite. The response advances the saved version and any newer edits remain in the draft. Manual status checks pause while cancellation is pending. If the run is still active once cancellation settles, the user can check its status or request cancellation again.

#### Interface list

[ArtifactWorkspace](https://framework.hai-infra.com/ui/en/artifact-workspace/) · [ToolWorkspace](https://framework.hai-infra.com/ui/en/tool-workspace/)

#### Scenario: Run tools and continue editing artifacts

```svelte
<script lang="ts">
  import { ArtifactWorkspace, type ArtifactDocument, type ArtifactSaveRequest, type ArtifactSaveResponse } from '@h-ai/ui/components/scenes/tools/index'

  let report: ArtifactDocument = {
    id: 'report', title: '报告', kind: 'markdown', version: 1,
    content: '# 简介\n\n产品介绍。', editable: true,
  }
  async function readArtifact() { return report }
  async function saveArtifact(request: ArtifactSaveRequest): Promise<ArtifactSaveResponse> {
    if (request.baseVersion !== report.version)
      return { status: 'conflict', currentVersion: report.version }
    report = { ...report, version: report.version + 1, content: request.content }
    return { status: 'saved', document: report }
  }
</script>

<!-- Open the supplied editable report. Reading returns its current snapshot. Saving updates the version or reports a conflict when the base version is stale. -->
<ArtifactWorkspace artifacts={[report]} onread={readArtifact} onsave={saveArtifact} />
```

#### Scenario: Connect the catalog, submit action and progress

```svelte
<script lang="ts">
  import { ToolWorkspace, type ToolCatalogItem, type ToolRun, type ToolRunRequest } from '@h-ai/ui/components/scenes/tools/index'
  const catalog: ToolCatalogItem[] = [{
    name: 'sum', description: 'Sum two numbers',
    inputSchema: { type: 'object', required: ['a', 'b'], properties: { a: { type: 'number' }, b: { type: 'number' } } },
    examples: [{ label: '2 + 3', input: { a: 2, b: 3 } }],
  }]
  async function run(request: ToolRunRequest): Promise<ToolRun> {
    return { id: 'demo-run', status: 'succeeded', result: { total: Number(request.input.a) + Number(request.input.b) } }
  }
</script>

<ToolWorkspace tools={catalog} onrun={run} />
```

```ts
import type { ToolRun } from '@h-ai/ui/components/scenes/tools/index'

const pendingSubmission: ToolRun = {
  id: 'opaque-pending-reference',
  status: 'unknown',
  idempotencyKey: 'saved-user-action-key',
}
const acceptedSubmission: ToolRun = {
  id: 'opaque-run-receipt',
  status: 'unknown',
}
```

<a id="charts"></a>

### Display metrics and charts: chart components

Charts consume supplied data and fields; metric cards display computed values without querying business services.

#### Interface list

[Chart](https://framework.hai-infra.com/ui/en/chart/) · [DashboardGrid](https://framework.hai-infra.com/ui/en/dashboard-grid/) · [MetricCard](https://framework.hai-infra.com/ui/en/metric-card/) · [ReportCard](https://framework.hai-infra.com/ui/en/report-card/)

#### Scenario: Display records as charts and metrics

```svelte
<script lang='ts'>
  import { Chart, DashboardGrid, MetricCard, ReportCard } from '@h-ai/ui/components/scenes/charts/index'

  const data = [
    { month: 'Jan', revenue: 42, cost: 24 },
    { month: 'Feb', revenue: 58, cost: 31 },
  ]
</script>

<!-- Lay out the metric cards in a labelled four-column grid. -->
<DashboardGrid label='Key metrics' columns={4}>
  <!-- Show the supplied revenue value, CNY unit, and positive 12.8 trend. -->
  <MetricCard title='Revenue' value='128,430' unit='CNY' trend={12.8} trendTone='success' trendLabel='vs previous month' />
</DashboardGrid>
<!-- Group the chart under the Revenue and cost report heading. -->
<ReportCard title='Revenue and cost'>
  <!-- Render the Jan and Feb revenue and cost values side by side using the grouped-bar preset. -->
  <Chart preset='grouped-bar' {data} x='month' y={['revenue', 'cost']} />
</ReportCard>
```

#### Scenario: Plot a time series

```svelte

<Chart
  type='line'
  data={trendData}
  x='label'
  y={['rateLimit', 'circuitBreak']}
  series={trendSeries}
  lineVariant='segmented-point'
  tooltipMode='nearest'
  showCrosshair
  legend
  grid
/>
```

<a id="crud"></a>

### Build query and edit workflows: `CrudPage`

Resource definitions connect list, create, update and delete callbacks; controllers manage loading, navigation and editing.

`CrudPage` submits changed writable fields on edit and all writable fields on create. `UserProfile` submits only changed visible profile fields. Both preserve deliberate clears and skip unchanged submissions. The update handler must preserve omitted fields. Multi-select values are compared as sets and dates at the precision shown by the control.

On edit, built-in format checks run only on changed fields. Custom CRUD validators can still check related fields. `UserProfile` trims surrounding whitespace when comparing drafts and submitting values.

#### Interface list

[CrudPage](https://framework.hai-infra.com/ui/en/crud-page/) · [CrudFilterBar](https://framework.hai-infra.com/ui/en/crud-filter-bar/) · [CrudDetailPanel](https://framework.hai-infra.com/ui/en/crud-detail-panel/) · [CrudEditPanel](https://framework.hai-infra.com/ui/en/crud-edit-panel/) · [CrudDeleteConfirm](https://framework.hai-infra.com/ui/en/crud-delete-confirm/)

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.defineCrud(resource)` | Connect fields and CRUD callbacks in one resource | `resource` defines the resource name, fields and callbacks for page queries and writes. [field table](#crud-resource-options) | `CrudDef for CrudPage` | `ui.defineCrud(resourceDefinition)` |
| `ui.createCrudController(crud, options?)` | Manage record loading, navigation and query state | `crud` is the definition returned by `ui.defineCrud`. `options` configures initial loading, retention of old data and URL syncing. See [controller fields](#crud-controller-options). | `controller data/nav/loading/loaded/error/load/reload` | `ui.createCrudController(crud, { autoLoad: false })` |
| `ui.mapPaginated(result, map)` | Map page items while retaining pagination metadata | `result` is the original page. `map` receives each item and its index and transforms only `items`. | `PaginatedResult<R> retaining total/page/pageSize` | `ui.mapPaginated(page, item => ({ ...item, selected: false }))` |
| `ui.createBrowserNavAdapter()` | Connect CRUD state to browser navigation | No arguments. | `NavAdapter` | `ui.createBrowserNavAdapter()` |

<a id="responsive-records"></a>

#### Reuse quick filters and card actions

Pass `quickFilter` alongside the existing `crud`, `data`, `nav` and `permissions`. Set `key` to an applied field in `data.filters` and `label` to an accessible group name. Give each option in `options` a unique string `value` and a localized `label`. An empty string clears the field. Changing it keeps the submitted search, other filters, sorting and page size, then returns to page one. The host validates input and returns the applied filters and total.

**Generate cards from fields**

Lists start as tables. Enable `responsiveCards` to offer a view switch. Cards are the default below 48rem. A manual choice lasts for the current instance. Both views share the query, pagination, row actions and permissions. With `selection` enabled, responsive mode keeps the table.

```svelte
<CrudPage {crud} {data} {nav} {permissions} {quickFilter} responsiveCards />
```

1. By default, read the list fields in `order`, skipping `inList: false` and `password`. Local column order and visibility preferences affect only the table. The table remains when no eligible fields exist. Only send data the current user may read.
2. The first field is the title. If the second field is an `email`, `tel` or `url`, it appears below the title. Other fields appear as label and value pairs. For a member card with a status, declare the name, email and status in that order.
3. Use `render` for a single field. Options, dates, booleans and missing values follow the detail view by default. If supplied, `tableCell` takes precedence for every field in both the table and generated cards. Fields in `detailColumns` can open details.

**Choose fields for cards**

The [member card example](../design/layouts.en.md#cards) keeps 14 fields in the table and details, with 5 on the card. Pass field IDs to `cardFields` (`readonly string[]`) in display order. This example puts name and email first, followed by department, position and status.

```svelte
<CrudPage {crud} {data} {nav} {permissions} responsiveCards
  cardFields={['name', 'email', 'team', 'role', 'status']} />
```

- Omit `cardFields` to use list fields. An explicit array may include declared fields with `inList: false`. The table still uses `inList` and details use `inDetail`. Enforce read access on the server.
- Generated cards skip passwords and unknown IDs and keep only the first occurrence of each ID. An empty array or no valid fields leaves the table visible. A custom `card` takes precedence.
- Try “Choose card fields” for a five-column table and three-field card. For longer records, aim for 4–6 key fields and keep the rest in details.

**Customize the layout**

Pass `card` to replace the entire card when its contents need a different arrangement. Supplying only `card` keeps the list in card view.

In `card(item, actions, openDetail)`, render `{@render actions()}` to reuse row actions, permissions, editing and delete confirmation. The component supplies `openDetail` when `rowClickDetail` or `detailColumns` enables details. The parent passes data and navigation to the following component.

```svelte
<script lang="ts">
  import type { ComponentProps } from 'svelte'
  import { CrudPage } from '@h-ai/ui'

  const { crud, data, nav, permissions }: Pick<
    ComponentProps<typeof CrudPage>, 'crud' | 'data' | 'nav' | 'permissions'
  > = $props()
  const quickFilter = {
    key: 'status',
    label: 'Status',
    options: [
      { value: '', label: 'All' },
      { value: 'pending', label: 'Pending' },
    ],
  }
</script>

<CrudPage {crud} {data} {nav} {permissions} {quickFilter} responsiveCards>
  {#snippet card(item, actions, openDetail)}
    <article class="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-base-content/15 p-4">
      {#if openDetail}
        <button type="button" class="min-w-0 flex-1 text-start font-semibold wrap-anywhere hover:underline" onclick={openDetail}>{String(item.name)}</button>
      {:else}
        <h3 class="min-w-0 flex-1 wrap-anywhere">{String(item.name)}</h3>
      {/if}
      <span class="text-sm wrap-anywhere">{String(item.status)}</span>
      <div class="flex flex-wrap items-center gap-1">{@render actions()}</div>
    </article>
  {/snippet}
</CrudPage>
```

<a id="crud-filters"></a>

#### Custom filters and page actions

`title` defaults to the resource label. Pass `false` to hide it and omit `description` to skip the subtitle. Set `showCreate`, `showEdit`, `showDelete` and `rowClickDetail` to choose actions. Write actions also require permission and the matching API. Standalone header actions move to the toolbar. Empty headers and action columns disappear. Column settings remain available from the last data column.

Set `filterable: true, filterMultiple: true` for searchable multiple values while keeping a single-select edit field. Use `bind:filtersExpanded` to control the panel. Submitting starts at page one. Sorting and paging use applied filters. Reset clears drafts. Read `?status=open&status=closed` with `getAll("status")` and validate the array on the server. The controller restores declared types, including 0, false and values with commas. Without options it returns strings.

`CrudPage`, `CrudFilterBar` and `TableToolbar` share `filterControl`. Match `field.id`, give the actual input its `controlId` and read `value` or `values`. Use `setValue` for one draft or `setValues` for related keys such as dates. Draft changes wait for submission. The host loads remote options. Render `{@render defaultControl()}` for other fields. A standalone toolbar uses `bind:expanded`, `bind:filterValues` and `onsearch`.

Full-page lists use an open layout with 24 px side margins on wide workspaces. Create and search stay on the left, and query, reset and filter actions align to the right. Pagination follows short lists. Long lists scroll inside the table while the header and pagination stay visible. The jump input appears above one page and the first and last buttons above two pages. Override them with `pagination.showJumper` and `pagination.showFirstLast`.

Choose “Create and edit in a dialog” or “Create and edit in a drawer”, then create a member or edit a row. Both use the same header, field spacing and fixed action area. Only the form body scrolls. Validation messages appear beneath each field. Set `form.variant` to `modal` or `drawer`.

<a id="crud-field-rules"></a>

#### Field rules and timestamps

Use `hint` to explain the expected format and `validation.message` to describe a failed constraint. For cross-field checks, `validation.validate(value, values)` reads the draft and returns a message or `undefined`. Set `form={{ errorDisplay: "inline", passwordPolicy: iamPublicConfig.password }}` to show the current password rules on blur or submit. Pass `errorDisplay` and `passwordPolicy` directly to a standalone `CrudEditPanel`. Validate submitted values on the server as well.

`CrudPage` keeps `date` and `datetime` values on one line by default. For a standalone `DataTable`, set the column width to `width: "max-content"`. On small screens, scroll horizontally inside the table. Hover over the first edit button or focus it with Tab to see its tooltip. Press Escape to dismiss it.

<a id="crud-resource-options"></a>

#### Resource definition fields

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `name / label` | `string` / `CrudText` | Required | Identify the resource and set the page title. |
| `keyField` | `string` | `id` | Selects the field used to identify rows, details and write targets. |
| `fields` | `CrudFieldDef[]` | Required | Defines fields for display, filtering and editing. For example, `id` is the record key, `label` is displayed, and `type` selects the input type. |
| `defaultPageSize` | `number` | `10` | Sets the page size for the initial query. |
| `searchable` | `boolean` | `true` | Toggles the text search control. |
| `searchPlaceholder` | `CrudText` | Current component translation | Overrides the search placeholder when the field is shown. |
| `api.list` | `CrudApi["list"]` | Required | Receives the criteria and an optional cancellation signal. Returns `items`, `total`, `page` and `pageSize`. |
| `api.get / create / update / remove` | `CrudApi` | Unset | Supply the corresponding callback when the page needs to read one record, create, update or delete. |

The controller example below uses `name: "jobs"` and an `api.list` that returns the single job `j1`.

<a id="crud-controller-options"></a>

#### List controller options

| Field | Type | Default | Purpose and when it applies |
| --- | --- | --- | --- |
| `autoLoad` | `boolean` | `true` | Runs the query when the controller is created. Use `false` for a lazy tab and call `load()` when it opens. |
| `keepPreviousData` | `boolean` | `true` | Keeps the current list during reload and when a request fails. Set `false` to clear it when a reload starts. |
| `syncUrl` | `boolean` | `true` | Syncs the controller’s query parameters to the browser address bar and preserves the path and fragment. |

```ts
import { ui } from '@h-ai/ui'

const crud = ui.defineCrud<{ id: string }>({
  name: 'jobs',
  label: 'Jobs',
  fields: [{ id: 'id', label: 'ID', type: 'text' }],
  api: {
    list: async () => ({ items: [{ id: 'j1' }], total: 1, page: 1, pageSize: 20 }),
  },
})
const controller = ui.createCrudController(crud, { autoLoad: false, syncUrl: false })
await controller.load()
```

Creation does not query. After `load()`, `controller.data.items` is `[{ id: "j1" }]` and the browser URL is unchanged.

#### Scenario: Build list and edit screens from a resource

This follows CrudPage with createCrudController. The component displays state while the controller calls the application-provided data service.

The client controller sends both date-range bounds to the query and restores filters and sorting after success. With no resource page size configured, the initial client query uses 10 rows. Choosing 20 uses 20 for the request and the paginator. A delete check belongs to the pending confirmation. The user can dismiss the dialog while the check is pending, which discards its result. A delete request failure leaves the dialog open for retry.

The table view in `CrudPage` remembers settings by `crud.resource.name` by default. Pass a distinct `tablePreferencesKey` for each view of the same resource, or an empty string to disable column settings and storage. Only columns in `sortableColumns` support sorting. The committed `data.filters.sortBy` takes priority. Resetting the query clears the saved sort and keeps the column layout. Card views ignore table preferences.

![CRUD lists: query, previous data and latest response](../images/function-ui-crud-loading.en.svg)

Editing filters alone does not query; submit with Search/Enter. Paging and sorting use committed filters. Only the latest response can update the controller. Initial failure shows retry; refresh failure retains old data by default. Empty state requires loaded and total=0.

```svelte
<script lang='ts'>
  import { CrudPage, ui } from '@h-ai/ui'

  // Define the users CRUD resource and its name field. The example list callback supplies one Ada record.
  const crud = ui.defineCrud({
    name: 'users', label: 'Users',
    fields: [{ id: 'name', label: 'Name', type: 'text' }],
    api: {
      list: async () => ({ items: [{ id: 'u1', name: 'Ada' }], total: 1, page: 1, pageSize: 10 }),
    },
  })
  // Create the controller for that resource without synchronizing filters to the URL. It exposes data, loading and error state, and reload.
  const controller = ui.createCrudController(crud, { syncUrl: false })
</script>
<!-- Show the users resource and the controller's current results. A load error is shown with the supplied retry action. -->
<CrudPage
  {crud} data={controller.data} nav={controller.nav}
  loading={controller.loading} loaded={controller.loaded}
  error={controller.error} onRetry={controller.reload}
/>
```

The demo list callback returns one Ada record; it does not make an HTTP request or persist changes. createCrudController loads by default; use autoLoad: false and call load when a lazy tab first opens.

#### Scenario: Connect a declarative CRUD page to Kit

```svelte
<script lang='ts'>
  import { kit } from '@h-ai/kit/client'
  import { CrudPage } from '@h-ai/ui'

  const { data } = $props()
  const nav = kit.client.createSvelteKitNavAdapter()
</script>

<CrudPage
  crud={roleCrud}
  {data}
  permissions={{ create: true, update: true, delete: true }}
  form={{
    variant: 'modal',
    modalSize: '3xl',
    columns: 2,
    labelPosition: 'top',
  }}
  pagination={{
    showSizeChanger: true,
    showJumper: true,
    pageSizeOptions: [10, 20, 50],
  }}
  density='compact'
  detailColumns={['name']}
  tablePreferencesKey='admin.roles'
  sortableColumns={[
    { key: 'createdAt', label: 'Created' },
  ]}
  {nav}
/>
```

<a id="code"></a>

### Browse source code: `CodeWorkspace`

Display source with a file list and lazy read callback. The host controls file access and writes.

#### Interface list

[CodeWorkspace](https://framework.hai-infra.com/ui/en/code-workspace/)

#### Scenario: Browse files and inspect code

```svelte
<script lang='ts'>
  import type { CodeWorkspaceSource } from '@h-ai/ui/components/scenes/code/index'
  import { CodeWorkspace } from '@h-ai/ui/components/scenes/code/index'

  const source: CodeWorkspaceSource = {
    listChildren: () => [
      { kind: 'file', id: 'readme', name: 'README.md' },
    ],
    readFile: () => ({ text: '# Hello', language: 'markdown' }),
  }
</script>

<!-- Load the tree through the supplied source. Opening README.md reads its Markdown text into the workspace. -->
<CodeWorkspace {source} />
```

<a id="code-menus"></a>

#### Scenario: Act on code and edit Markdown in a tab

The workspace enables the minimap by default. Toggle it in display settings or use `options={{ minimap: false }}` to start with it off. Code, plain text and embedded Markdown share this switch. Embedded editing places copy and download in the formatting bar and omits the duplicate title row by default. Explicit action lists take precedence.

Use `size` for the [shared size](#editor-commands). Set `toolbarSize` for workspace and file actions, `contextMenuSize` for the right-click menu and `selectionMenuSize` for the built-in selection menu. The host sizes a custom `selectionActions` snippet. Embedded documents inherit workspace settings. The order of precedence is the document override for that area, `markdown.size`, the workspace override for that area, then workspace `size`.

Select code to copy or find it. Configure `selectionMenu` or supply a `selectionActions` snippet, which takes precedence. Alt+Shift+Enter focuses the floating menu. Right-click or press Shift+F10 to open `contextMenu`. Defaults include `copy` (selection or current line), `copyPosition` (file ID, line and column), `find`, `goto` and `selectAll`. An empty array disables the corresponding custom menu. Custom items use a unique ID, icon, label and callback.

Selection actions receive a nonempty `selection`. A context action receives one-based `position.line` and `position.column` (UTF-16), plus viewport coordinates `clientX` and `clientY` in CSS pixels. Even a click outside the selection preserves its `text` and `range`. With no selection the value is `null`. Both menus provide `file`, `reveal(range)` and `openInspector()`.

Files ending in `.md` or `.markdown`, or with language `markdown`, open as read-only source. Choose Show document to switch views in the same tab. A line target returns to source. Set `markdown={false}` to disable switching. Embedded documents start read-only with remote images disabled. Configure `showOutline`, `remoteImages` and [editor actions](#editor-commands). Providing `markdown.onchange(file, content)` enables editing and sends the originally loaded file and latest Markdown to the host. Each file ID and version keeps its draft until the tab closes or the source changes. Source view shows the current draft and hides original annotations on changed drafts. The host controls persistence, access and indexing.

Reuse the `source` above. Inspect the click and selection with the context menu or edit a document to see its draft below.

```svelte
<script lang="ts">
  import { CodeWorkspace, type CodeWorkspaceSource, type CodeWorkspaceMenuAction } from '@h-ai/ui'
  const { source }: { source: CodeWorkspaceSource } = $props()
  let details = $state('')
  const inspect: CodeWorkspaceMenuAction = {
    id: 'inspect',
    label: 'Inspect location',
    icon: 'icon-[tabler--map-pin]',
    run: ({ position, selection }) => {
      details = `L${position.line}:${position.column} ${selection?.text ?? ''}`
    },
  }
</script>

<CodeWorkspace {source} size="sm"
  selectionMenu={['copy', 'find']}
  contextMenu={['copy', 'copyPosition', inspect, 'find', 'goto', 'selectAll']}
  markdown={{ onchange: (file, text) => { details = file.node.name + '\n' + text } }} />
<pre>{details}</pre>
```

<a id="guide"></a>

### Provide tours and help: `ui.createGuide`

Set `loadProgress({ scope, tourId, version, signal })` on `ui.createGuide` to load account progress before the first invitation. Return a `GuideProgress` or `null`. Persist completion, dismissal and deferral with `onProgressChange({ scope, tourId, progress })`. Reset sends `null`. `GuideHost` cancels pending requests on account changes. Read failures use local progress. The host handles write retries. Call `await guide.startIfNeeded(id)` for manual checks.

Define tour steps, targets and articles; the controller starts, advances and ends tours and records completion.

#### Interface list

[GuideHost](https://framework.hai-infra.com/ui/en/guide-host/) · [HelpCenter](https://framework.hai-infra.com/ui/en/help-center/)

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.createGuide(options)` | Create a tour and help controller | Required `options: GuideOptions` configures tours, navigation and progress storage. See [call arguments](#call-options). | `GuideController; no init/close` | `ui.createGuide({ tours: [], persistence: "memory" })` |
| `ui.resolveGuideText(text?)` | Resolve static or deferred guide text | Optional `text` is display text or a callback that reads the translation for the current locale. | `string` | `ui.resolveGuideText(() => m.help())` |

#### Scenario: Start a tour and open help articles

```svelte
<script lang='ts'>
  import { GuideHost, ui } from '@h-ai/ui/guide'

  // Create a guide for the users route with a named anchor and help article, using the supplied navigation adapter and persistence key.
  const guide = ui.createGuide({
    nav,
    persistKey: 'my-app-guide',
    tours: [
      {
        id: 'users',
        version: 1,
        route: '/users',
        title: () => m.guide_users_title(),
        description: () => m.guide_users_description(),
        steps: [
          {
            target: 'users-create',
            title: () => m.guide_create_title(),
            description: () => m.guide_create_description(),
          },
        ],
      },
    ],
    articles: [
      {
        id: 'users-help',
        title: () => m.guide_users_title(),
        content: () => m.guide_users_markdown(),
        tourId: 'users',
      },
    ],
  })
</script>

<!-- Mount the guide for the active locale and user. Starting the users tour targets the configured route and step. -->
<GuideHost {guide} {locale} scope={user.id} autoStart='users' />
<!-- Open the guide's help panel when this button is clicked. -->
<Button onclick={() => guide.openHelp()}>{m.help()}</Button>
<!-- Use the users tour anchor on the existing create button. A click still calls the app's createUser handler. -->
<Button data-guide='users-create' onclick={createUser}>{m.create_user()}</Button>
```

<a id="theme"></a>

### Switch themes: `@h-ai/ui/theme`

Apply a trusted default before first paint, then let theme controls read and update browser preferences.

#### Interface list

[ThemeColorPicker](https://framework.hai-infra.com/ui/en/theme-color-picker/) · [ThemeSelector](https://framework.hai-infra.com/ui/en/theme-selector/) · [ThemeToggle](https://framework.hai-infra.com/ui/en/theme-toggle/)

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.getThemeInfo(themeId)` | Find metadata for a supported theme | `themeId` selects the theme whose properties or light/dark classification are queried. | `ThemeInfo or undefined` | `ui.getThemeInfo("light")` |
| `ui.isDarkTheme(themeId)` | Check whether a theme uses dark colors | `themeId` selects the theme whose properties or light/dark classification are queried. | `boolean` | `ui.isDarkTheme("dark")` |
| `ui.normalizeThemeId(themeId, fallbackThemeId?)` | Select a supported theme or the fallback | `themeId` is the candidate from settings or external input. `fallbackThemeId` is used for an invalid candidate and defaults to `light`. | `supported theme ID` | `ui.normalizeThemeId("unknown", "light")` |
| `ui.normalizeHexColor(value)` | Normalize a supported hex color | `value` is the candidate hex color from theme settings. It may be null or undefined. | `six-digit lowercase hex string or null` | `ui.normalizeHexColor("#5765F0")` |
| `ui.resolveThemeTone(themeId)` | Read a theme’s light or dark tone | `themeId` selects the theme whose properties or light/dark classification are queried. | `light or dark` | `ui.resolveThemeTone("light")` |
| `ui.createThemeBootstrapScript(options)` | Apply the trusted theme before first paint | Pass required `options: ThemeBootstrapScriptOptions` from the trusted host configuration. See [call arguments](#call-options). | `script string for the application HTML shell` | `ui.createThemeBootstrapScript({ storageKey: "theme", defaultThemeId: "light" })` |
| `ui.getThemeInitScript()` | Get the default initial theme script | No arguments. | `script string` | `ui.getThemeInitScript()` |
| `ui.applyTheme(theme, persist?)` | Apply a theme and optionally save the preference | `theme` selects the theme applied to the page. `persist` defaults to `true` and saves the choice for later visits. | `void; updates DOM/browser preference` | `ui.applyTheme("dark")` |
| `ui.getCurrentTheme()` | Read the theme currently applied to the page | No arguments. | `theme ID string` | `ui.getCurrentTheme()` |
| `ui.getSavedTheme(fallbackTheme?)` | Read the saved theme preference | `fallbackTheme` is the theme returned when no valid preference can be read. It defaults to `light`. | `theme ID string` | `ui.getSavedTheme("light")` |

#### Scenario: Read preferences and change theme

With `@h-ai/ui/styles/theme.css` loaded, `light` pairs cool white with indigo and `dark` pairs navy with pale indigo. `ThemeSelector` draws two-color swatches from `THEMES`. Call `ui.getThemeInfo(id)` and check that it found a theme before reading `bgColor` and `primaryColor`. They match the built-in `--color-base-100` and `--color-primary` values. Local CSS overrides leave the swatches unchanged.

Focus `ThemeSelector` or `LanguageSwitch` and press ↑ or ↓ to open the list at the current option. Press either arrow again to cycle through the options. Home and End jump to the first and last options. Press Enter or Space to select, or Esc to close and return focus to the trigger.

The shared `@h-ai/ui/styles/theme.css` includes `liquid-glass`, a light theme with translucent surfaces. Dialogs and drawers soften the layer beneath them, and menus soften the area they cover. Foreground content stays sharp, with refraction at the edges. Highlights follow the mouse over controls and stay still with reduced motion enabled. Choose “Liquid glass” in the theme selector to keep using it after a reload. CLI projects with a UI offer Liquid glass by default. If a Fullstack project explicitly sets `fullstack.theme.themes`, include `liquid-glass` in that list to make it selectable. Pass `themeIds` to `ThemeSelector` to limit the built-in choices. Omit the prop to show every built-in theme.

```ts
import { THEME_GROUPS, THEMES, ui } from '@h-ai/ui/theme'
```

#### Scenario: Set the theme before the first paint

```html
<head>
  <script>
    %theme_bootstrap%
  </script>
</head>
```

```ts
import type { Handle } from '@sveltejs/kit/hooks'
import { DEFAULT_THEME_COLOR_CSS_VAR, ui } from '@h-ai/ui/theme'

const themeBootstrapScript = ui.createThemeBootstrapScript({
  storageKey: 'hai-demo-preferences',
  defaultThemeColor: '#5765f0',
  colorCssVar: DEFAULT_THEME_COLOR_CSS_VAR,
})

export const handle: Handle = ({ event, resolve }) => resolve(event, {
  transformPageChunk: ({ html }) => html.replace('%theme_bootstrap%', themeBootstrapScript),
})
```

<a id="locale"></a>

### Switch locales and isolate requests: `@h-ai/ui/i18n`

Keep browser locale in page state and select server locale per request to prevent cross-user changes.

#### Interface list

[LanguageSwitch](https://framework.hai-infra.com/ui/en/language-switch/)

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.createLocaleStore(options?)` | Manage the browser page’s current language | Optional `options` chooses the default locale, supported locales, browser detection and storage key. See [call arguments](#call-options). | `locale store with current/set/isSupported` | `ui.createLocaleStore({ defaultLocale: "zh-CN", detectBrowser: false })` |
| `ui.getGlobalLocale()` | Read the locale for the current context | No arguments. | `locale string from current context` | `ui.getGlobalLocale()` |
| `ui.setGlobalLocale(locale)` | Set the UI locale in the browser | `locale` is the language tag used for built-in UI messages. | `void`. No effect during SSR | `ui.setGlobalLocale("en-US")` |
| `ui.detectBrowserLocale(supportedLocales?)` | Choose a supported browser language | `supportedLocales` limits acceptable browser languages. It defaults to the framework list. | `supported locale or null` | `ui.detectBrowserLocale()` |
| `ui.isLocaleSupported(locale, supportedLocales?)` | Check whether a locale is enabled | `locale` is the language to check. `supportedLocales` restricts matching and defaults to the framework list. | `boolean` | `ui.isLocaleSupported("ja-JP")` |
| `ui.resolveLocale(locale, supportedLocales?, defaultLocale?)` | Resolve a supported locale or fallback | `locale` is the candidate. `supportedLocales` lists allowed languages. `defaultLocale` is tried when the candidate fails to match and defaults to the framework locale. | `supported locale` | `ui.resolveLocale("en")` |
| `ui.interpolate(template, params?)` | Insert named values into a message template | `template` contains the placeholders. `params` supplies the replacements by key. Omit it to keep the original template. | `string` | `ui.interpolate("Hello {name}", { name: "Ada" })` |

#### Scenario: Choose a page language and interpolate text

On the server, wrap the render in `core.i18n.runWithLocale(locale, render)`. The callback and its asynchronous work share that request's locale. Use `core.i18n.setGlobalLocale(locale)` during process startup to set the default, or inside the request context to update that request. The UI setter is for browser use.

```svelte
<script>
  import { ui } from '@h-ai/ui/i18n'
  import { setLocale } from '#lib/paraglide/runtime.js'

  // Create a reactive language store with browser and framework defaults.
  const localeStore = ui.createLocaleStore()

  function changeLocale(code) {
    // Update the UI store and the framework locale with the chosen supported code.
    localeStore.set(code) // 更新 UI store + 同步到 @h-ai/core
    // Apply the same selected code to the app's Paraglide runtime.
    setLocale(code) // 同步到 Paraglide（应用层）
  }
</script>

<select value={localeStore.current} onchange={e => changeLocale(e.currentTarget.value)}>
  {#each localeStore.supported as locale (locale.code)}
    <option value={locale.code}>{locale.label}</option>
  {/each}
</select>
```

#### Scenario: Import locale utilities

```ts
import { DEFAULT_LOCALE, DEFAULT_LOCALES, ui } from '@h-ai/ui/i18n'
```

<a id="feedback"></a>

### Submit, view, and handle feedback

The host supplies authenticated feedback actions. Users explicitly choose the files to send. The list loads the author or staff view, and the detail view uses the same contract for messages and files.

#### Interface list

[FeedbackDetail](https://framework.hai-infra.com/ui/en/feedback-detail/) · [FeedbackForm](https://framework.hai-infra.com/ui/en/feedback-form/) · [FeedbackList](https://framework.hai-infra.com/ui/en/feedback-list/) · [FeedbackModal](https://framework.hai-infra.com/ui/en/feedback-modal/)

[@h-ai/feedback](feedback.en.md#feedback-steps)

<a id="utilities"></a>

### Handle classes, platform and clipboard: UI utilities

Compose class names, create UI IDs and select platform styles. Clipboard and portal operations require browser capabilities.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `ui.registerClipboardHostWriter(writer)` | Connect or remove a WebView clipboard writer | `writer` receives text and asynchronously reports whether the host wrote it. Pass `null` to unregister it. | `void` | `ui.registerClipboardHostWriter(null)` |
| `ui.writeTextToClipboard(text)` | Copy text and report whether writing succeeded | `text` is the literal string to copy to the clipboard. | `Promise<boolean>; true only when write succeeds` | `ui.writeTextToClipboard("trace-001")` |
| `ui.cn(...classes)` | Combine conditional class names | `classes` is the list of class names to join in order. Falsy values are skipped. | `string` | `ui.cn("flex", active && "text-primary")` |
| `ui.getDataAttributes(props)` | Forward only data-* attributes | `props` is the component property record to extract `data-*` attributes from. | `ForwardedDataAttributes` | `ui.getDataAttributes({ "data-testid": "save" })` |
| `ui.generateId(prefix?)` | Create an identifier for a UI element | `prefix` labels the generated DOM ID. Omitting it uses the UI library’s default prefix. | `string` | `ui.generateId("field")` |
| `ui.portal(node, target?)` | Move a mounted node to its target container | `node` is the DOM element to move. `target` is a destination element or selector and defaults to `document.body`. | `Cleanup function that removes the node` | `{@attach ui.portal}` |
| `ui.detectPlatform()` | Detect the current platform | No arguments. | `Platform` | `ui.detectPlatform()` |
| `ui.isMobile()` | Check whether the platform is mobile | No arguments. | `boolean` | `ui.isMobile()` |
| `ui.isNativeApp()` | Check whether the page runs in a native shell | No arguments. | `boolean` | `ui.isNativeApp()` |
| `ui.usePlatform()` | Read reactive platform information | `none; component initialization` | `{ current, isMobile, isApp }` | `ui.usePlatform()` |
| `ui.getVariantClass(variant, prefix?)` | Map a variant to a component class | `variant` chooses the style. `prefix` selects the class prefix and defaults to `btn`. | `string class name` | `ui.getVariantClass("primary", "btn")` |
| `ui.getSizeClass(size, prefix?)` | Map a size to a component class | `size` chooses the component size. `prefix` selects the class prefix and defaults to `btn`. | `string class name` | `ui.getSizeClass("sm", "btn")` |
| `ui.getInputSizeClass(size)` | Get input size classes | `size` is the component size to turn into a CSS class. | `string class name` | `ui.getInputSizeClass("sm")` |
| `ui.getBadgeVariantClass(variant)` | Get badge color classes | `variant` is the visual state to turn into a CSS class. | `string class name` | `ui.getBadgeVariantClass("info")` |
| `ui.getBadgeSizeClass(size)` | Get badge size classes | `size` is the component size to turn into a CSS class. | `string class name` | `ui.getBadgeSizeClass("sm")` |
| `ui.getAlertVariantClass(variant)` | Get alert color classes | `variant` is the visual state to turn into a CSS class. | `string class name` | `ui.getAlertVariantClass("info")` |
| `ui.getProgressVariantClass(variant)` | Get progress color classes | `variant` is the visual state to turn into a CSS class. | `string class name` | `ui.getProgressVariantClass("primary")` |

#### Scenario: Compose styles and copy a diagnostic ID

```ts
import { ui } from '@h-ai/ui'
// Combine the given class with the falsy conditional. The result is flex.
ui.cn('flex', false && 'hidden') // 'flex'
// Keep the data-testid attribute from this object and discard the unrelated property.
ui.getDataAttributes({ 'data-testid': 'save', secret: 'ignored' }) // only data-testid
// Combine the primary variant and btn prefix into btn-primary.
ui.getVariantClass('primary', 'btn') // 'btn-primary'
// Generate a unique field identifier with the requested prefix.
const id = ui.generateId('field') // generated field identifier
// Copy the supplied trace ID. true means the browser copied it and false means it could not.
const copied = await ui.writeTextToClipboard('trace-001') // true if copied; false on failure
```

#### Scenario: Import component props and UI helpers

```ts
import type { ButtonProps, InputProps, ModalProps } from '@h-ai/ui'
```

```ts
import { ui } from '@h-ai/ui'
```

<a id="component-catalog"></a>

## UI components

Edit props, inspect events and view the full configuration. Layout examples cover authentication, administration, settings, mobile, list–detail and portals.

[UI components](https://framework.hai-infra.com/ui/en/) · [Layouts](https://framework.hai-infra.com/ui/en/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/en/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/en/page-layout/)

<a id="admin-layout"></a>

[Open the admin layout](https://framework.hai-infra.com/ui/en/layouts/#admin). On wide screens, select Settings to see the primary menu, submenu and content from left to right. The content fills the remaining width. Both dividers allow resizing and hide the collapse arrows. Select Team members to remove the submenu and search in `CrudPage`. On phones, `Drawer` holds both menus.

In a generated `admin` app, open `/admin/settings?section=language` for language settings. A `fullstack` app shows only authorized user and role pages under identity management. Open `#/settings` for the profile and switch to `#/settings?section=preferences` or `#/settings?section=password` without losing unsaved input.

Each parameter shows a localized label alongside its code name. The full configuration table explains what each parameter does. Expand an object to read about its fields.

Choose an example or click a parameter with the controls icon in the full configuration table. The preview and code update together. Theme overrides apply only to this browser’s UI catalog and can be reset separately.

Options use the page language. Copied code keeps the original values and types. In the configuration table, use the play icon to try a scenario or the code icon for a prop example.

`SplitPane`, `MasterDetail`, `SettingsLayout`, and `AuthShell` in split mode share two options. Set `handlePosition` to `top`, `center`, `bottom`, or `hidden`. The split variant of `AuthShell` hides the handle by default. The other three components center it. Hiding the handle still allows resizing and keeps a restore arrow for a collapsed pane. `resizable` defaults to `true`. Set it to `false` to disable dragging, keyboard resizing, and double-click reset. Collapse and narrow layouts still work.

<a id="call-options"></a>

## Call arguments

| Option | Default or requirements |
| --- | --- |
| `createLocaleStore: defaultLocale, supportedLocales` | Defaults to `zh-CN` and the built-in language list. Each supported locale has a `code` and `label`. |
| `createLocaleStore: detectBrowser, persistKey` | Defaults to `true` and `hai-locale`. Set detection to `false` to skip browser preferences. |
| `createGuide: tours, articles, nav` | Pass the required `tours` array. Help `articles` and a `nav` adapter are optional. |
| `createGuide: persistence, persistKey, waitTimeout` | Defaults to `cookie`, `hai-guide`, and 3000 milliseconds per step target. Use `memory` for progress that resets on reload. |
| `createThemeBootstrapScript: storageKey, defaultThemeId, defaultThemeColor` | Pass `storageKey`; the fallback theme is `light`. An omitted color skips setting the initial custom color. |
| `createThemeBootstrapScript: colorCssVar, toneDatasetKey, locale` | Optional output keys for the CSS color and light/dark attribute. For locale bootstrap, supply `key`, `defaultValue`, and `supportedValues`. |

#### Scenario: Share theme, locale and guide settings in the layout

```ts
import { ui } from '@h-ai/ui'

ui.applyTheme('light')
const locale = ui.createLocaleStore({ defaultLocale: 'zh-CN', persistKey: 'orders-locale' })
const guide = ui.createGuide({ tours: [], persistence: 'memory' })
```

<a id="form-layout-guide"></a>

## Form layout

Keep values and validation messages in the page. Bind inputs to state, associate every label and error with its control, and keep entered values after a failed save. Check the [form example](#forms) with a keyboard and at 390 px.

<a id="theme-locale-guide"></a>

## Theme and locale guide

Apply the initial theme before rendering. Create locale state per request for SSR. Check two simultaneous requests in different languages. [Theme](#theme) · [Locale](#locale)

<a id="design-checks"></a>

## Design and interaction checks

Choose a pattern in the [design guidelines](../design/README.en.md), try [layout examples](../design/layouts.en.md) and verify [interaction examples](../design/interactions.en.md). Generated applications carry the same rules in the [design skill](../../../packages/cli/templates/skills/hai-ui-design/SKILL.md). Check keyboard access to tabs and table rows, external page changes and long alerts in the [component catalog](#component-catalog).

<a id="errors"></a>

## Error handling

Pass loading and error states from the host. Check `success` before accessing business data. Use a localized message in the toast and keep `error.traceId` available for diagnostics. The server can apply `core.error.toPublic(error, traceId)` before responding.
