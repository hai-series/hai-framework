# Component gallery

<a id="components-primitives"></a>

### Basic controls

[Avatar](#component-avatar) · [Badge](#component-badge) · [BareButton](#component-barebutton) · [BareInput](#component-bareinput) · [Button](#component-button) · [Checkbox](#component-checkbox) · [IconButton](#component-iconbutton) · [Input](#component-input) · [Progress](#component-progress) · [Radio](#component-radio) · [Range](#component-range) · [Rating](#component-rating) · [Select](#component-select) · [Spinner](#component-spinner) · [Switch](#component-switch) · [Tag](#component-tag) · [Textarea](#component-textarea) · [ToggleCheckbox](#component-togglecheckbox) · [ToggleInput](#component-toggleinput) · [ToggleRadio](#component-toggleradio)

<a id="component-avatar"></a>

#### Avatar

Show a user avatar. Supply src and alt for a photo, or name to display initials.

![Avatar Preview](../images/ui-component-avatar.png)

```svelte
<script lang='ts'>
  import { Avatar } from '@h-ai/ui'
</script>

<Avatar name='Ada Lovelace' size='lg' />
```

<a id="component-badge"></a>

#### Badge

Display a short status. variant sets its semantic color and outline draws an outline.

![Badge Preview](../images/ui-component-badge.png)

```svelte
<script lang='ts'>
  import { Badge } from '@h-ai/ui'
</script>

<Badge variant='success'>Published</Badge>
```

<a id="component-barebutton"></a>

#### BareButton

Keep native button interaction and supply the appearance with class. The default type is button. Set it to submit for a form action.

For a popup trigger, set `ariaHasPopup` to its popup type and `ariaExpanded` to the host-managed open state. Both use Svelte's native button ARIA types. Omitted values produce no attribute, while explicit `false` is preserved. The host still manages the popup and focus.

![BareButton Preview](../images/ui-component-barebutton.png)

```svelte
<script lang='ts'>
  import { BareButton } from '@h-ai/ui'

  let expanded = $state(false)
</script>

<BareButton class='font-medium text-primary underline' ariaExpanded={expanded} onclick={() => { expanded = !expanded }}>
  {expanded ? 'Hide details' : 'Show details'}
</BareButton>
```

<a id="component-bareinput"></a>

#### BareInput

Style a native input yourself. Pair a label with its id and read text with bind:value.

![BareInput Preview](../images/ui-component-bareinput.png)

```svelte
<script lang='ts'>
  import { BareInput } from '@h-ai/ui'

  let filter = $state('Ada')
</script>

<label for='filter' class='mb-1 block text-sm'>Filter by name</label>
<BareInput id='filter' class='rounded-md border border-base-300 px-3 py-2' bind:value={filter} />
```

<a id="component-button"></a>

#### Button

Present an action. Handle clicks with onclick or set type to submit in a form. loading shows that the action is pending.

![Button Preview](../images/ui-component-button.png)

```svelte
<script lang='ts'>
  import { Button } from '@h-ai/ui'

  let saved = $state(false)
</script>

<Button variant='primary' onclick={() => { saved = true }}>{saved ? 'Saved' : 'Save changes'}</Button>
```

<a id="component-checkbox"></a>

#### Checkbox

Represent an independent yes-or-no choice. Keep its value with bind:checked and use indeterminate for partial selection.

![Checkbox Preview](../images/ui-component-checkbox.png)

```svelte
<script lang='ts'>
  import { Checkbox } from '@h-ai/ui'

  let includeNotes = $state(true)
</script>

<Checkbox bind:checked={includeNotes} label='Include notes' />
```

<a id="component-iconbutton"></a>

#### IconButton

Supply an action name with `ariaLabel` or `tooltip`. Hover or focus the button to show its tooltip outside the scroll area. Press Escape to close it.

![IconButton Preview](../images/ui-component-iconbutton.png)

```svelte
<script lang='ts'>
  import { IconButton } from '@h-ai/ui'
</script>

<IconButton label='Refresh' tooltip='Refresh' variant='primary'>
  <span class='icon-[tabler--refresh] size-5' aria-hidden='true'></span>
</IconButton>
```

<a id="component-input"></a>

#### Input

Collect a single line of text. Bind value, pair id with a label, and use type for native input constraints.

![Input Preview](../images/ui-component-input.png)

```svelte
<script lang='ts'>
  import { Input } from '@h-ai/ui'

  let email = $state('ada@example.com')
</script>

<label for='email' class='mb-1 block text-sm'>Email address</label>
<Input id='email' type='email' name='email' bind:value={email} required />
```

<a id="component-progress"></a>

#### Progress

Show how much work has finished. value is measured against max, and showLabel displays the percentage.

![Progress Preview](../images/ui-component-progress.png)

```svelte
<script lang='ts'>
  import { Progress } from '@h-ai/ui'
</script>

<Progress value={16} max={25} showLabel variant='primary' class='w-full' />
```

<a id="component-radio"></a>

#### Radio

Choose one item from a list. Provide values and labels in options, then read the selection with bind:value.

![Radio Preview](../images/ui-component-radio.png)

```svelte
<script lang='ts'>
  import { Radio } from '@h-ai/ui'

  let delivery = $state('standard')
</script>

<Radio name='delivery' options={[{ value: 'standard', label: 'Standard' }, { value: 'express', label: 'Express' }]} bind:value={delivery} />
```

<a id="component-range"></a>

#### Range

Pick a number in a bounded range. Set min, max and step, then bind value. Explicitly import Range to distinguish it from the browser global.

![Range Preview](../images/ui-component-range.png)

```svelte
<script lang='ts'>
  import { Range } from '@h-ai/ui'

  let volume = $state(60)
</script>

<p class='mb-2 text-sm'>Volume: {volume}%</p>
<Range min={0} max={100} step={10} bind:value={volume} showSteps variant='primary' />
```

<a id="component-rating"></a>

#### Rating

Show or collect a star rating. Bind value to receive selections, or use readonly for display only.

![Rating Preview](../images/ui-component-rating.png)

```svelte
<script lang='ts'>
  import { Rating } from '@h-ai/ui'

  let rating = $state(4)
</script>

<Rating bind:value={rating} max={5} />
```

<a id="component-select"></a>

#### Select

Select one item from a dropdown. Supply options, enable filterable to search by typing, and use arrow keys and Enter to select.

![Select Preview](../images/ui-component-select.png)

```svelte
<script lang='ts'>
  import { Select } from '@h-ai/ui'

  let office = $state('ny')
</script>

<Select options={[{ value: 'ch' , label: 'Chicago' }, { value: 'ny', label: 'New York' }, { value: 'sf', label: 'San Francisco' }]} bind:value={office} filterable />
```

<a id="component-spinner"></a>

#### Spinner

Indicate a pending operation. Put a short message in a nearby status region and remove the indicator when the work finishes.

![Spinner Preview](../images/ui-component-spinner.png)

```svelte
<script lang='ts'>
  import { Spinner } from '@h-ai/ui'
</script>

<div role='status' class='flex items-center gap-3 text-sm'>
  <Spinner size='md' variant='primary' />
  Loading records…
</div>
```

<a id="component-switch"></a>

#### Switch

Display and change a boolean preference. Use bind:checked to retain the current setting.

![Switch Preview](../images/ui-component-switch.png)

```svelte
<script lang='ts'>
  import { Switch } from '@h-ai/ui'

  let notifications = $state(true)
</script>

<Switch bind:checked={notifications} label='Desktop notifications' />
```

<a id="component-tag"></a>

#### Tag

Show a category or a removable filter. Enable closable and update host state in onclose.

![Tag Preview](../images/ui-component-tag.png)

```svelte
<script lang='ts'>
  import { Tag } from '@h-ai/ui'

  let tagged = $state(true)
</script>

{#if tagged}
  <Tag text='Priority' variant='primary' closable onclose={() => { tagged = false }} />
{/if}
```

<a id="component-textarea"></a>

#### Textarea

Collect multiline text. rows sets the initial height and autoResize expands it as content grows.

![Textarea Preview](../images/ui-component-textarea.png)

```svelte
<script lang='ts'>
  import { Textarea } from '@h-ai/ui'

  let note = $state('Leave the package at the front desk.')
</script>

<label for='notes' class='mb-1 block text-sm'>Delivery notes</label>
<Textarea id='notes' rows={3} bind:value={note} autoResize />
```

<a id="component-togglecheckbox"></a>

#### ToggleCheckbox

Place a native checkbox in your own layout. Associate a label with id and bind checked.

![ToggleCheckbox Preview](../images/ui-component-togglecheckbox.png)

```svelte
<script lang='ts'>
  import { ToggleCheckbox } from '@h-ai/ui'

  let checked = $state(true)
</script>

<label for='notes-toggle' class='flex items-center gap-2 text-sm'>
  <ToggleCheckbox id='notes-toggle' class='checkbox checkbox-primary checkbox-sm' bind:checked={checked} />
  Include archived notes
</label>
```

<a id="component-toggleinput"></a>

#### ToggleInput

Provide native checkbox state inside a custom structure. Read bind:checked and use it to control the surrounding content.

![ToggleInput Preview](../images/ui-component-toggleinput.png)

```svelte
<script lang='ts'>
  import { ToggleInput } from '@h-ai/ui'

  let expanded = $state(true)
</script>

<label for='summary-toggle' class='flex items-center gap-2 text-sm'>
  <ToggleInput id='summary-toggle' class='toggle toggle-primary toggle-sm' bind:checked={expanded} />
  Show summary
</label>
{#if expanded}<p class='mt-3 text-sm'>3 records ready to review</p>{/if}
```

<a id="component-toggleradio"></a>

#### ToggleRadio

Use native radio inputs in your own layout. Give each option a label and share the same name within a group.

![ToggleRadio Preview](../images/ui-component-toggleradio.png)

```svelte
<script lang='ts'>
  import { ToggleRadio } from '@h-ai/ui'
</script>

<fieldset class='flex items-center gap-4 text-sm'>
  <legend class='mb-2'>Delivery</legend>
  <label class='flex items-center gap-2'><ToggleRadio name='service' class='radio radio-primary radio-sm' checked /> Standard</label>
  <label class='flex items-center gap-2'><ToggleRadio name='service' class='radio radio-primary radio-sm' /> Express</label>
</fieldset>
```

<a id="components-forms"></a>

### Forms, dates and schedules

[Calendar](#component-calendar) · [Combobox](#component-combobox) · [CronExpressionBuilder](#component-cronexpressionbuilder) · [DatePicker](#component-datepicker) · [Form](#component-form) · [FormField](#component-formfield) · [FormLayout](#component-formlayout) · [ScheduleInput](#component-scheduleinput) · [TagInput](#component-taginput)

<a id="component-calendar"></a>

#### Calendar

Show an interactive month calendar with an earliest delivery date. Create the dates with `@internationalized/date`; selecting a day updates `delivery`.

![Calendar Preview](../images/ui-component-calendar.png)

```svelte
<script lang='ts'>
  import { Calendar } from '@h-ai/ui'
  import type { DateValue } from '@internationalized/date'
  import { CalendarDate } from '@internationalized/date'

  let delivery = $state<DateValue | undefined>(new CalendarDate(2032, 6, 15))
  const earliest = new CalendarDate(2032, 6, 10)
</script>

<Calendar bind:value={delivery} minValue={earliest} class='max-w-72' />
<p class='mt-3 text-sm'>Delivery: {delivery?.toString() ?? 'Choose a date'}</p>
```

<a id="component-combobox"></a>

#### Combobox

In multiple mode, `maxVisibleTags={1}` shows the first tag and a count. Use `option(item, selected)` to render an option and `summary(items)` to replace the tags. Both summary modes keep a clear button.

Search a list and pick one or more matching options. With `multiple` enabled, `carriers` holds the array of selected IDs.

![Combobox Preview](../images/ui-component-combobox.png)

```svelte
<script lang='ts'>
  import { Combobox } from '@h-ai/ui'

  const options = [
    { value: 'express', label: 'Express', description: 'Next business day' },
    { value: 'ground', label: 'Ground', description: 'Three to five business days' },
    { value: 'pickup', label: 'Pickup', description: 'Collect from the depot' },
  ]
  let carriers = $state<string[]>(['express'])
</script>

<Combobox {options} multiple bind:value={carriers}
  label='Carriers' placeholder='Find a carrier' data-testid='demo-combobox' />
```

<a id="component-cronexpressionbuilder"></a>

#### CronExpressionBuilder

Focus the field to pick a preset or frequency, or enter a Cron expression. Selecting weekdays at 09:00 updates `expression` immediately. Escape closes the panel and returns focus to the field.

![CronExpressionBuilder Preview](../images/ui-component-cronexpressionbuilder.en.png)

```svelte
<script lang='ts'>
  import { CronExpressionBuilder } from '@h-ai/ui'

  let expression = $state('0 9 * * 1-5')
  const presets = [
    { label: 'Design review', expression: '0 9 * * 1-5' },
    { label: 'Release checklist', expression: '0 18 * * 5' },
  ]
</script>

<CronExpressionBuilder bind:value={expression} presets={presets} />
```

<a id="component-datepicker"></a>

#### DatePicker

Click the field or a date segment to open the calendar, or use the icon to toggle it. Clicking a date segment keeps focus there for keyboard editing. A disabled field stays closed. Escape closes the calendar and returns focus to the icon if you opened it there.

Choose a date in a form. Use a date value from `@internationalized/date` and pick a day in the popup calendar to update `delivery`.

![DatePicker Preview](../images/ui-component-datepicker.png)

```svelte
<script lang='ts'>
  import { DatePicker } from '@h-ai/ui'
  import type { DateValue } from '@internationalized/date'
  import { CalendarDate } from '@internationalized/date'

  let delivery = $state<DateValue | undefined>(new CalendarDate(2032, 6, 15))
</script>

<DatePicker bind:value={delivery} ariaLabel='Delivery date' data-testid='demo-date-picker' />
```

<a id="component-form"></a>

#### Form

Group form controls and collect the named fields. After browser validation passes, `onsubmit` receives the name.

![Form Preview](../images/ui-component-form.png)

```svelte
<script lang='ts'>
  import { Form, Button, FormField, Input } from '@h-ai/ui'

  let saved = $state('')
</script>

<Form onsubmit={data => { saved = String(data.recipient) }}>
  <FormField label='Recipient' required>
    <Input name='recipient' value='Ada Lovelace' required />
  </FormField>
  <Button type='submit' variant='primary'>Save recipient</Button>
</Form>
{#if saved}<p class='mt-3 text-sm text-success'>Saved: {saved}</p>{/if}
```

<a id="component-formfield"></a>

#### FormField

Choose inline errors to see the rule beneath the input. Correct the value to restore the hint.

Give an input an associated label and hint. The field's `required` shows the marker, and the input's `required` enables native validation.

![FormField Preview](../images/ui-component-formfield.png)

```svelte
<script lang='ts'>
  import { FormField, Input } from '@h-ai/ui'
</script>

<FormField errorDisplay='inline' name='reference' label='Order reference' hint='Use the number shown on your receipt.' required>
  <Input value='ORD-42' required />
</FormField>
```

<a id="component-formlayout"></a>

#### FormLayout

Lay out two form fields side by side in a wide container. The layout falls back to one column in narrow containers, and each field keeps its own `name`.

![FormLayout Preview](../images/ui-component-formlayout.png)

```svelte
<script lang='ts'>
  import { FormLayout, FormField, Input } from '@h-ai/ui'
</script>

<FormLayout columns={2}>
  <FormField label='First name'><Input name='given' value='Ada' /></FormField>
  <FormField label='Last name'><Input name='family' value='Lovelace' /></FormField>
</FormLayout>
```

<a id="component-scheduleinput"></a>

#### ScheduleInput

Use `modeLabels={{ datetime: 'Once', cron: 'Recurring' }}` to override mode labels without changing scheduling behavior. `cronHint` overrides the Cron execution hint. Set `allowPast` when editing an executed record to retain its historical time; the server must still reject past times for new or re-enabled tasks.

Capture a date and time for a scheduled task. The default zone is Beijing time; a future selection yields a minute-precision string with its offset and updates `valid` for submission.

This example enables `allowCron`. Switch to Cron and focus the field to select weekdays and a time. Press Escape to close the panel.

![ScheduleInput Preview](../images/ui-component-scheduleinput.en.png)

```svelte
<script lang='ts'>
  import { ScheduleInput } from '@h-ai/ui'

  const config = { kind: 'schedule', timezone: 'Asia/Shanghai', precision: 'minute', allowCron: true } as const
  let schedule = $state('0 9 * * 1-5')
  let valid = $state(false)
</script>

<ScheduleInput {config} name='dispatchAt' required bind:value={schedule} bind:valid />
<p class='mt-2 text-sm'>{valid ? schedule : 'Choose a future time or enter a valid Cron expression'}</p>
```

<a id="component-taginput"></a>

#### TagInput

Edit order labels. Press Enter to add typed text, or use a tag's remove button to delete it. Both actions update `tags`. In a named field, read confirmed values with `FormData.getAll('tags')`.

![TagInput Preview](../images/ui-component-taginput.png)

```svelte
<script lang='ts'>
  import { FormField, TagInput } from '@h-ai/ui'

  let tags = $state(['Priority', 'Gift wrap', 'Fragile'])
</script>

<FormField name='tags'>
  <TagInput bind:tags maxTags={5} placeholder='Type a label and press Enter' />
</FormField>
```

<a id="components-overlays"></a>

### Overlays, menus and notifications

[ActionSheet](#component-actionsheet) · [Alert](#component-alert) · [Confirm](#component-confirm) · [Drawer](#component-drawer) · [Dropdown](#component-dropdown) · [MessageBoxContainer](#component-messageboxcontainer) · [MessageBoxDialog](#component-messageboxdialog) · [MessageContainer](#component-messagecontainer) · [Modal](#component-modal) · [Popover](#component-popover) · [ToastContainer](#component-toastcontainer) · [Tooltip](#component-tooltip)

<a id="component-actionsheet"></a>

#### ActionSheet

Show order actions along the bottom of a phone screen. `onselect` receives the chosen ID, and the host sets `open` to `false` through `onclose`.

![ActionSheet Preview](../images/ui-component-actionsheet.png)

```svelte
<script lang='ts'>
  import { ActionSheet, Button } from '@h-ai/ui'

  let open = $state(false)
  let selected = $state('')
  const items = [
    { id: 'copy', label: 'Copy order number' },
    { id: 'receipt', label: 'Download receipt' },
    { id: 'archive', label: 'Archive order', destructive: true },
  ]
</script>

<Button onclick={() => open = true}>Order actions</Button>
<ActionSheet {open} title='Order actions' {items}
  onselect={id => selected = id} onclose={() => open = false} />
{#if selected}<p>Selected action: {selected}</p>{/if}
```

<a id="component-alert"></a>

#### Alert

Show a persistent information or success message beside the relevant content. Use `variant='success'` to confirm payment and `dismissible` to let the user close it.

![Alert Preview](../images/ui-component-alert.png)

```svelte
<script lang='ts'>
  import { Alert } from '@h-ai/ui'
</script>

<Alert variant='success' title='Payment received' dismissible>Order #42 is ready to be packed.</Alert>
```

<a id="component-confirm"></a>

#### Confirm

Ask for confirmation before a destructive operation. Returning `false` keeps the dialog open for retry; a successful confirmation closes it.

![Confirm Preview](../images/ui-component-confirm.png)

```svelte
<script lang='ts'>
  import { Confirm, Button } from '@h-ai/ui'

  let open = $state(false)
  let archived = $state(false)
</script>

<Button onclick={() => open = true}>Archive order</Button>
<Confirm bind:open title='Archive order?' message='Order #42 will be moved to the archive.'
  variant='warning' confirmText='Archive' cancelText='Keep order'
  onconfirm={() => { archived = true }} />
{#if archived}<p>Order #42 is archived.</p>{/if}
```

<a id="component-drawer"></a>

#### Drawer

Try “Fixed footer” in a short window. The body scrolls independently while the footer stays visible. Safe area padding is on by default.

Show order details alongside a list. Bind `open` for visibility and use `position='right'` to slide the panel in from the right.

![Drawer Preview](../images/ui-component-drawer.png)

```svelte
<script lang='ts'>
  import { Drawer, Button } from '@h-ai/ui'

  let open = $state(false)
</script>

<Button onclick={() => open = true}>Show details</Button>
<Drawer bind:open position='right' title='Order #42' width='18rem'>
  <p>Two items are ready to ship.</p>
  {#snippet footer()}
    <Button onclick={() => open = false}>Close</Button>
  {/snippet}
</Drawer>
```

<a id="component-dropdown"></a>

#### Dropdown

`items[].suffix` displays a count or hint on the right. For export, count all matches and selected matches separately.

Put secondary actions in a menu. After the menu opens, selecting an action passes its `key` to `onselect`.

![Dropdown Preview](../images/ui-component-dropdown.png)

```svelte
<script lang='ts'>
  import { Dropdown } from '@h-ai/ui'

  const items = [
    { key: 'duplicate', label: 'Duplicate order' },
    { key: 'export', label: 'Export order details' },
    { key: 'archive', label: 'Archive order', disabled: true },
  ]
  let action = $state('')
</script>

<Dropdown {items} triggerClass='btn btn-outline' data-testid='demo-dropdown'
  onselect={key => action = key}>More actions</Dropdown>
{#if action}<p>Selected: {action}</p>{/if}
```

<a id="component-messageboxcontainer"></a>

#### MessageBoxContainer

Mount once in the app layout to show dialogs created by `ui.messageBox.confirm`. Await the boolean result to distinguish confirmation from dismissal.

![MessageBoxContainer Preview](../images/ui-component-messageboxcontainer.png)

```svelte
<script lang='ts'>
  import { MessageBoxContainer, Button, ui } from '@h-ai/ui'

  const { labels }: {
    labels: { title: string, message: string, confirm: string, cancel: string, action: string, accepted: string }
  } = $props()
  let accepted = $state(false)
  async function confirmExport() {
    accepted = await ui.messageBox.confirm({
      title: labels.title,
      message: labels.message,
      confirmText: labels.confirm,
      cancelText: labels.cancel,
    })
  }
</script>

<MessageBoxContainer />
<Button onclick={confirmExport}>{labels.action}</Button>
{#if accepted}<p>{labels.accepted}</p>{/if}
```

<a id="component-messageboxdialog"></a>

#### MessageBoxDialog

Render one imperative dialog in a custom host. Create an item with `ui.messageBox.alert` and pass the queued `item` to the component.

![MessageBoxDialog Preview](../images/ui-component-messageboxdialog.png)

```svelte
<script lang='ts'>
  import { MessageBoxDialog, Button, ui } from '@h-ai/ui'

  const { labels }: {
    labels: { title: string, message: string, confirm: string, action: string }
  } = $props()
  const item = $derived(ui.messageBox.items[0])
  function showReceipt() {
    void ui.messageBox.alert({
      title: labels.title,
      message: labels.message,
      confirmText: labels.confirm,
      showClose: false,
    })
  }
</script>

<Button onclick={showReceipt}>{labels.action}</Button>
{#if item}
  <MessageBoxDialog {item} />
{/if}
```

<a id="component-messagecontainer"></a>

#### MessageContainer

Provide a global display host for `ui.message`. Mount it once in the app layout, then send a short message from the order action.

![MessageContainer Preview](../images/ui-component-messagecontainer.png)

```svelte
<script lang='ts'>
  import { Button, MessageContainer, ui } from '@h-ai/ui'
  const { label, savedMessage }: { label: string, savedMessage: string } = $props()
</script>

<MessageContainer />
<Button onclick={() => ui.message.success(savedMessage, 3500)}>{label}</Button>
```

<a id="component-modal"></a>

#### Modal

Open a details modal over the current page. Bind `open` to keep the host in sync when the close button dismisses it.

![Modal Preview](../images/ui-component-modal.png)

```svelte
<script lang='ts'>
  import { Modal, Button } from '@h-ai/ui'

  let open = $state(false)
</script>

<Button onclick={() => open = true}>Show order details</Button>
<Modal bind:open title='Order #42' size='sm'>
  <p>Your order is packed and waiting for the carrier.</p>
  {#snippet footer()}
    <Button variant='primary' onclick={() => open = false}>Done</Button>
  {/snippet}
</Modal>
```

<a id="component-popover"></a>

#### Popover

Set `align` to `start`, `center` or `end` and use `panelClass` for width and padding. With `nativeTrigger`, put only text or icons in `triggerContent`, style the button with `triggerClass` and name the panel with `ariaLabel`. Combine `Tabs` and search inside. Escape closes the panel and restores focus.

Show a short explanation next to its trigger. Click the button to open it, and press Escape to close it and return focus.

![Popover Preview](../images/ui-component-popover.png)

```svelte
<script lang='ts'>
  import { Popover, Button } from '@h-ai/ui'
</script>

<Popover position='bottom' trigger='click'>
  {#snippet triggerContent()}
    <Button data-testid='demo-popover-trigger'>Shipping estimate</Button>
  {/snippet}
  <div class='w-64 p-4'>
    <strong>Arrives Thursday</strong>
    <p class='mt-1 text-sm'>Carrier estimates the time after dispatch.</p>
  </div>
</Popover>
```

<a id="component-toastcontainer"></a>

#### ToastContainer

Mount one container at the application root. Toasts appear at the bottom right by default. The caller supplies translated labels and messages. Position changes are for the component demo. Keep the same position across business actions.

Mount once in the root layout to display messages queued by `ui.toast`. Trigger the success message after saving completes. It floats above the content.

![ToastContainer Preview](../images/ui-component-toastcontainer.png)

```svelte
<script lang='ts'>
  import { Button, ToastContainer, ui } from '@h-ai/ui'
  const { label, savedMessage }: { label: string, savedMessage: string } = $props()
</script>

<ToastContainer />
<Button onclick={() => ui.toast.success(savedMessage, 3500)}>{label}</Button>
```

<a id="component-tooltip"></a>

#### Tooltip

Give a button a short hint on hover or keyboard focus. Set `portal` when a scrolling ancestor would clip the hint.

![Tooltip Preview](../images/ui-component-tooltip.png)

```svelte
<script lang='ts'>
  import { Tooltip, Button } from '@h-ai/ui'
</script>

<div class='pt-12'>
  <Tooltip content='Download a PDF copy' position='top' portal data-testid='demo-tooltip'>
    <Button variant='primary'>Download receipt</Button>
  </Tooltip>
</div>
```

<a id="components-lists"></a>

### Lists, navigation and status

[Accordion](#component-accordion) · [Breadcrumb](#component-breadcrumb) · [Card](#component-card) · [DataTable](#component-datatable) · [Empty](#component-empty) · [FilterBar](#component-filterbar) · [JsonViewer](#component-jsonviewer) · [PageHeader](#component-pageheader) · [Pagination](#component-pagination) · [Result](#component-result) · [Skeleton](#component-skeleton) · [Steps](#component-steps) · [TableToolbar](#component-tabletoolbar) · [Tabs](#component-tabs) · [Timeline](#component-timeline) · [MasterDetail](#component-masterdetail) · [TreeView](#component-treeview) · [LogViewer](#component-logviewer)

<a id="component-accordion"></a>

#### Accordion

Group shipping and returns information into panels. Clicking a heading updates `value` with the expanded item ID.

![Accordion Preview](../images/ui-component-accordion.png)

```svelte
<script lang='ts'>
  import { Accordion } from '@h-ai/ui'

  const items = [
    { id: 'shipping', title: 'Shipping', content: 'Orders ship within two business days.' },
    { id: 'returns', title: 'Returns', content: 'You can return unused items within 30 days.' },
  ]
  let value = $state<string | string[]>('shipping')
</script>

<Accordion {items} bind:value variant='bordered' />
```

<a id="component-breadcrumb"></a>

#### Breadcrumb

Show an order's location in the site. Earlier items with an `href` act as links, and the last item identifies the current page.

![Breadcrumb Preview](../images/ui-component-breadcrumb.png)

```svelte
<script lang='ts'>
  import { Breadcrumb } from '@h-ai/ui'
</script>

<Breadcrumb items={[
  { label: 'Home', href: '/' },
  { label: 'Orders', href: '/orders' },
  { label: 'Order #42' },
]} />
```

<a id="component-card"></a>

#### Card

Group order details in a card. Use `title` for the heading, the body for the summary, and the footer for a details link.

![Card Preview](../images/ui-component-card.png)

```svelte
<script lang='ts'>
  import { Card } from '@h-ai/ui'
</script>

<Card title='Order #42' bordered padding='md'>
  <p>Two items · Awaiting dispatch</p>
  {#snippet footer()}
    <a class='link link-primary' href='/orders/42'>View order</a>
  {/snippet}
</Card>
```

<a id="component-datatable"></a>

#### DataTable

Display records in columns. Specify a unique `id` for each row and click a sortable heading to reorder the supplied data.

![DataTable Preview](../images/ui-component-datatable.png)

```svelte
<script lang='ts'>
  import { DataTable } from '@h-ai/ui'

  const data = [
    { id: 'ORD-42', customer: 'Ada Lovelace', status: 'Packed' },
    { id: 'ORD-43', customer: 'Grace Hopper', status: 'In transit' },
    { id: 'ORD-44', customer: 'Katherine Johnson', status: 'Delivered' },
  ]
  const columns = [
    { key: 'id', label: 'Order' },
    { key: 'customer', label: 'Customer', sortable: true },
    { key: 'status', label: 'Status' },
  ]
</script>

<DataTable {data} {columns} keyField='id' preferencesKey='orders' />
```

Click Customer twice to sort in descending order. Click Column settings on the right of the header. In the popover next to the button, uncheck Order and move Status up one position. Changes take effect immediately. Click outside the popover, click Column settings again, or press Esc to close it.

Reload the page. The columns now read Status, Customer and the first row shows Delivered, Katherine Johnson. At least one data column stays visible. The actions column stays fixed on the right. Reset columns shows all columns in their original order and keeps the current sort.

![Order hidden and Status moved above Customer in Column settings](../images/ui-component-datatable-columns.en.png)

Expand a member in Row details. Sort and page through their tasks independently and mark a task done to update the parent row. In Select across pages, select a page and extend to all six records. Total hours change from 18 to 84. Column summaries shows five methods. In 10,000 rows, change density in the header and page size below.

![Parent rows with an independently paginated task table](../images/ui-table-details.en.png)

<a id="component-empty"></a>

#### Empty

Explain an empty order list and use the `action` snippet to offer a way to create the first order.

![Empty Preview](../images/ui-component-empty.png)

```svelte
<script lang='ts'>
  import { Empty } from '@h-ai/ui'
</script>

<Empty title='No orders yet' description='New orders will appear here.' icon='inbox'>
  {#snippet action()}
    <a class='btn btn-primary btn-sm' href='/orders/new'>Create order</a>
  {/snippet}
</Empty>
```

<a id="component-filterbar"></a>

#### FilterBar

Use `filterSummary` for applied criteria or the source and `resultCount` for matches. Removing the source should preserve manual criteria and leave drafts unsubmitted.

Keep search visible while grouping optional filters in a collapsible panel. The status contributes to `activeCount`, and Reset clears it.

![FilterBar Preview](../images/ui-component-filterbar.png)

```svelte
<script lang='ts'>
  import { FilterBar, Input, Select } from '@h-ai/ui'

  let expanded = $state(true)
  let status = $state('packed')
  const statuses = [{ value: 'packed', label: 'Packed' }, { value: 'shipped', label: 'Shipped' }]
</script>

<FilterBar bind:expanded activeCount={status ? 1 : 0} onreset={() => status = ''}>
  {#snippet leading()}<Input placeholder='Search orders' />{/snippet}
  <Select options={statuses} bind:value={status} />
</FilterBar>
```

<a id="component-jsonviewer"></a>

#### JsonViewer

Inspect structured data as an expandable tree. An initial depth of 2 exposes the order details, and Copy copies the complete JSON.

![JsonViewer Preview](../images/ui-component-jsonviewer.png)

```svelte
<script lang='ts'>
  import { JsonViewer } from '@h-ai/ui'
</script>

<JsonViewer defaultExpandedDepth={2} value={{
  order: 'ORD-42',
  delivered: false,
  totals: { items: 2, currency: 'USD', amount: 48 },
}} />
```

<a id="component-pageheader"></a>

#### PageHeader

Organize the list page with a title and description. Put the create-order link in the `actions` snippet.

![PageHeader Preview](../images/ui-component-pageheader.png)

```svelte
<script lang='ts'>
  import { PageHeader } from '@h-ai/ui'
</script>

<PageHeader title='Orders' description='Review orders waiting to be shipped.'>
  {#snippet actions()}
    <a class='btn btn-primary btn-sm' href='/orders/new'>Create order</a>
  {/snippet}
</PageHeader>
```

<a id="component-pagination"></a>

#### Pagination

Compute pages from the total records and page size. Using Next or the jump field updates the one-based `page` value for the host's data request.

![Pagination Preview](../images/ui-component-pagination.png)

```svelte
<script lang='ts'>
  import { Pagination } from '@h-ai/ui'

  let page = $state(2)
</script>

<Pagination bind:page total={42} pageSize={10} showJumper />
```

<a id="component-result"></a>

#### Result

Confirm that a submission succeeded and offer the next step. `status='success'` displays the success icon, and the `actions` snippet supplies a return link.

![Result Preview](../images/ui-component-result.png)

```svelte
<script lang='ts'>
  import { Result } from '@h-ai/ui'
</script>

<Result status='success' title='Order placed' description='We sent your confirmation by email.'>
  {#snippet actions()}
    <a class='btn btn-primary btn-sm' href='/orders'>Back to orders</a>
  {/snippet}
</Result>
```

<a id="component-skeleton"></a>

#### Skeleton

Reserve space for a heading and text while the order summary loads. The host replaces the skeletons when data arrives.

![Skeleton Preview](../images/ui-component-skeleton.png)

```svelte
<script lang='ts'>
  import { Skeleton } from '@h-ai/ui'
</script>

<div class='space-y-3 rounded-lg border border-base-300 p-4'
  role='status' aria-label='Loading order summary'>
  <Skeleton variant='title' width='55%' />
  <Skeleton variant='text' count={3} />
</div>
```

<a id="component-steps"></a>

#### Steps

`current` tracks execution and `selected` tracks inspection. Both are zero-based. Each item can specify `status` (`completed`, `current`, `pending`, `failed`, `skipped`), `description` and `disabled`. With `clickable`, Enter or Space calls `onchange`. Keep the inspected step and form drafts in the page.

Show checkout progress. `current=1` starts at the second step, and `onchange` receives the zero-based index of a clicked step.

![Steps Preview](../images/ui-component-steps.png)

```svelte
<script lang='ts'>
  import { Steps } from '@h-ai/ui'

  let current = $state(1)
  const items = [{ title: 'Cart' }, { title: 'Delivery' }, { title: 'Review' }]
</script>

<Steps {items} {current} clickable onchange={index => current = index} />
```

<a id="component-tabletoolbar"></a>

#### TableToolbar

Select `ldap` and `gitlab` in “Multi-value filters” to see three records. Both filters stay active across pages. Try “Custom filter” to switch services with buttons.

Go to the next page, select `postgresql` in the filters, enter `reports` and press Enter. Page one now shows `reports` and `reports-backup`. Reset restores all five sample records.

These IDs are fictional. Changes to `searchValue` and `filterValues` remain drafts until `onsearch` updates `resultCount`. In production, pass the filters to [credential.list](../function/credential.en.md#list) and display the returned `items` directly. Use `filterSummary` for applied criteria, `selectedCount` for cross-page selections, `batchActions` for bulk operations and `onclearselection` to clear selection. The host checks permissions, state and scope before submitting.

![TableToolbar Preview](../images/ui-component-tabletoolbar.en.png)

```svelte
<script lang='ts'>
  import { DataTable, Pagination, TableToolbar } from '@h-ai/ui'

  const rows = [
    { id: 'office', service: 'ldap' },
    { id: 'reports', service: 'postgresql' },
    { id: 'reports-backup', service: 'postgresql' },
    { id: 'reports-ci', service: 'gitlab' },
    { id: 'staff', service: 'ldap' },
  ]
  const columns = [{ key: 'id', label: 'Credential ID' }, { key: 'service', label: 'Service' }]
  const filterFields = [{
    id: 'service', type: 'select', filterMultiple: true, label: 'Service',
    options: ['ldap', 'postgresql', 'gitlab'].map(value => ({ value, label: value })),
  }]
  const pageSize = 2
  let page = $state(1)
  let searchValue = $state('')
  let filterValues = $state<Record<string, unknown>>({})
  let results = $state(rows)
  function submit(text: string) {
    const keyword = text.trim().toLowerCase()
    const services = Array.isArray(filterValues.service) ? filterValues.service.map(String) : []
    results = rows.filter(row => row.id.includes(keyword) && (!services.length || services.includes(row.service)))
    page = 1
  }
  function reset() {
    results = rows
    page = 1
  }
</script>

<TableToolbar bind:searchValue bind:filterValues {filterFields} searchPlaceholder='Search credential IDs'
              resultCount={results.length} onsearch={submit} onclearfilters={reset} />
<DataTable {columns} keyField='id' data={results.slice((page - 1) * pageSize, page * pageSize)} density='compact' />
<Pagination {page} {pageSize} total={results.length} size='xs' showTotal={false} onchange={next => page = next} />
```

<a id="component-tabs"></a>

#### Tabs

Separate order details and shipping into tabs. Selecting a tab updates `active`, which the content snippet uses to show the matching panel.

![Tabs Preview](../images/ui-component-tabs.png)

```svelte
<script lang='ts'>
  import { Tabs } from '@h-ai/ui'

  let active = $state('shipping')
  const items = [{ key: 'details', label: 'Details' }, { key: 'shipping', label: 'Shipping' }]
</script>

<Tabs {items} bind:active type='line'>
  {#snippet children({ active: current })}
    {#if current === 'details'}
      <p>Order #42 · Two items</p>
    {:else}
      <p>Carrier pickup is planned for Thursday.</p>
    {/if}
  {/snippet}
</Tabs>
```

<a id="component-timeline"></a>

#### Timeline

Show order events in sequence. Mark completed milestones with `completed` and describe what comes next on pending items.

![Timeline Preview](../images/ui-component-timeline.png)

```svelte
<script lang='ts'>
  import { Timeline } from '@h-ai/ui'
</script>

<Timeline items={[
  { id: 'placed', title: 'Order placed', time: 'Jun 14', completed: true },
  { id: 'packed', title: 'Packed', time: 'Jun 15', completed: true },
  { id: 'dispatch', title: 'Dispatch', description: 'Waiting for the carrier' },
]} boxed />
```

<a id="component-masterdetail"></a>

#### MasterDetail

Set `active` while the current record is in the results. Below 680 px of container width the panes appear one at a time. Back calls `onback`. Set a height for independent scrolling. Clear the current key if filtering removes the record. The list stays mounted when the detail closes. In a split layout, set `handlePosition` to place the handle or `resizable={false}` to disable manual resizing.

![MasterDetail List and detail](../images/ui-component-masterdetail.png)

```svelte
<script lang='ts'>
  import { MasterDetail } from '@h-ai/ui'
  const files = ['orders.ts', 'refund.ts', 'shipping.ts']
  let file = $state(files[0])
</script>

<MasterDetail resizable={false} active={!!file} onback={() => file = ''} class='h-48'>
  {#snippet list()}
    {#each files as name (name)}
      <button type='button' class='btn btn-ghost w-full justify-start aria-pressed:text-primary'
        aria-pressed={file === name} onclick={() => file = name}>{name}</button>
    {/each}
  {/snippet}
  {#snippet detail()}
    <pre class='p-4'>src/{file}</pre>
  {/snippet}
</MasterDetail>
```

<a id="component-treeview"></a>

#### TreeView

Set `TreeNode.icon` to an icon class or a Svelte snippet that receives the selected and expanded states. Click the icon or label to select, and the chevron to expand. Navigate with arrows, then press Enter or Space. Search covers names and descriptions. Clearing it restores expansion. Use unique IDs and customize row content with `item`.

![TreeView Tree navigation](../images/ui-component-treeview.en.png)

```svelte
<script lang='ts'>
  import { TreeView } from '@h-ai/ui'
  let selected = $state('orders')
  let expanded = $state(['src'])
  const nodes = [{ id: 'src', label: 'src', icon: 'icon-[tabler--folder]', children: [
    { id: 'orders', label: 'orders.ts', icon: 'icon-[tabler--file-code]' },
    { id: 'refund', label: 'refund.ts', icon: 'icon-[tabler--file-text]' },
  ] }]
</script>

<TreeView {nodes} searchable bind:selected bind:expanded />
```

<a id="component-logviewer"></a>

#### LogViewer

Append `LogEntry` records in chronological order. Use an empty string, `info`, `warning` or `error` for `level`. Scroll up to pause following. Jumping to the latest error clears filters only when needed. `state` accepts `pending`, `waiting`, `ready` and `failed`. A failure preserves earlier entries and can offer `onretry`. Messages render as plain text. The host controls subscriptions, redaction and retention.

![LogViewer Structured logs](../images/ui-component-logviewer.en.png)

```svelte
<script lang='ts'>
  import type { LogEntry } from '@h-ai/ui'
  import { LogViewer } from '@h-ai/ui'
  let follow = $state(true)
  const entries: LogEntry[] = [
    { id: '1', time: '09:12:08', level: 'info', message: 'Build started', source: 'runner' },
    { id: '2', time: '09:12:39', level: 'error', message: 'Read timeout', attempt: 1 },
    { id: '3', time: '09:12:44', level: 'info', message: 'Build complete', attempt: 2 },
  ]
</script>

<LogViewer {entries} bind:follow />
```

<a id="components-mobile"></a>

### Mobile interactions

[AppBar](#component-appbar) · [BottomNav](#component-bottomnav) · [InfiniteScroll](#component-infinitescroll) · [PullRefresh](#component-pullrefresh) · [SafeArea](#component-safearea) · [SwipeCell](#component-swipecell)

<a id="component-appbar"></a>

#### AppBar

Place a page title and back link at the top of a phone screen. Supply the `leading` snippet and set `fixed={false}` to keep the bar in the page flow.

![AppBar Preview](../images/ui-component-appbar.png)

```svelte
<script lang='ts'>
  import { AppBar } from '@h-ai/ui'
</script>

<AppBar title='Order #42' fixed={false}>
  {#snippet leading()}
    <a class='btn btn-ghost btn-sm' href='/orders'>← Orders</a>
  {/snippet}
</AppBar>
```

<a id="component-bottomnav"></a>

#### BottomNav

Provide fixed bottom navigation on a phone. `active` highlights the current section, and `onchange` passes the chosen item ID back to the host.

![BottomNav Preview](../images/ui-component-bottomnav.png)

```svelte
<script lang='ts'>
  import { BottomNav } from '@h-ai/ui'

  let active = $state('orders')
  const items = [
    { id: 'home', label: 'Home', iconClass: 'icon-[tabler--home]' },
    { id: 'orders', label: 'Orders', iconClass: 'icon-[tabler--shopping-bag]', badge: 2 },
    { id: 'account', label: 'Account', iconClass: 'icon-[tabler--user]' },
  ]
</script>

<p class='text-lg font-semibold'>You are in {active}.</p>
<BottomNav {items} {active} onchange={id => active = id} />
```

<a id="component-infinitescroll"></a>

#### InfiniteScroll

Load another page as the page or list scroll nears the end. Here the callback appends one in-memory record, then sets `hasMore` to `false` to show that all orders are loaded.

![InfiniteScroll Preview](../images/ui-component-infinitescroll.png)

```svelte
<script lang='ts'>
  import { InfiniteScroll } from '@h-ai/ui'

  let orders = $state([41, 42, 43, 44, 45])
  let hasMore = $state(true)
  async function loadMore() {
    orders = [...orders, 46]
    hasMore = false
  }
</script>

<InfiniteScroll {hasMore} onloadmore={loadMore} noMoreText='All orders loaded'
  class='h-40 rounded-lg border border-base-300 px-3' data-testid='orders-scroll'>
  {#each orders as order (order)}
    <p class='border-b border-base-200 py-3'>Order #{order}</p>
  {/each}
</InfiniteScroll>
```

<a id="component-pullrefresh"></a>

#### PullRefresh

Releasing a pull beyond the threshold runs the asynchronous `onrefresh` callback. This example replaces the in-memory orders, and the indicator closes when the refresh finishes.

![PullRefresh Preview](../images/ui-component-pullrefresh.png)

```svelte
<script lang='ts'>
  import { PullRefresh } from '@h-ai/ui'

  let orders = $state([42, 41])
  async function refreshList() {
    orders = [43, 42, 41]
  }
</script>

<PullRefresh onrefresh={refreshList} data-testid='demo-refresh'>
  <div class='rounded-lg border border-base-300 p-4'>
    <strong>Recent orders</strong>
    {#each orders as order (order)}
      <p class='mt-2 text-sm'>Order #{order}</p>
    {/each}
  </div>
</PullRefresh>
```

<a id="component-safearea"></a>

#### SafeArea

Protect content from a phone's cutouts and gesture area. Import the mobile stylesheet and use `position='all'` for insets on four sides. The preview simulates those insets.

![SafeArea Preview](../images/ui-component-safearea.png)

```svelte
<script lang='ts'>
  import { SafeArea } from '@h-ai/ui'
  import '@h-ai/ui/styles/mobile.css'
</script>

<SafeArea position='all' class='bg-base-200'>
  <div class='rounded-lg bg-base-100 p-4'>
    <strong>Order #42</strong>
    <p class='mt-1 text-sm'>Ready to ship</p>
  </div>
</SafeArea>
```

<a id="component-swipecell"></a>

#### SwipeCell

Swipe an order row left on a touch device to reveal actions on the right. Tapping Archive sends `archive` to `onaction` and closes the action area.

![SwipeCell Preview](../images/ui-component-swipecell.png)

```svelte
<script lang='ts'>
  import { SwipeCell } from '@h-ai/ui'

  let action = $state('')
  const actions = [{ id: 'archive', label: 'Archive', variant: 'warning' as const, width: 96 }]
</script>

<SwipeCell {actions} onaction={id => action = id} data-testid='demo-swipe'
  class='rounded-lg border border-base-300'>
  <div class='flex items-center gap-4 bg-base-100 p-4'>
    <span class='grid w-20 shrink-0 place-items-center' aria-hidden='true'>
      <span class='icon-[tabler--box] size-6'></span>
    </span>
    <div>
      <strong>Order #42</strong>
      <p class='text-sm'>Ready for dispatch</p>
    </div>
  </div>
</SwipeCell>
{#if action}<p class='mt-3'>Selected: {action}</p>{/if}
```

<a id="components-layouts"></a>

### Themes, locales and workspace layouts

[LanguageSwitch](#component-languageswitch) · [SettingsLayout](#component-settingslayout) · [SettingsModal](#component-settingsmodal) · [ThemeColorPicker](#component-themecolorpicker) · [ThemeSelector](#component-themeselector) · [ThemeToggle](#component-themetoggle) · [WorkspaceLayout](#component-workspacelayout) · [WorkspaceSidebar](#component-workspacesidebar) · [WorkspaceLink](#component-workspacelink)

<a id="component-languageswitch"></a>

#### LanguageSwitch

Offer application languages in a toolbar. The host supplies `locale` and applies the selected language in `setLocale`, for example by updating its locale state.

![LanguageSwitch Preview](../images/ui-component-languageswitch.png)

```svelte
<LanguageSwitch currentLanguage={locale} onchange={setLocale} />
```

<a id="component-settingslayout"></a>

#### SettingsLayout

Arrange a settings page with a title, section navigation, and content. Supply the host’s `sections`, update `activeSection` through `setSection`, and render the active section in the body. In a split layout, set `handlePosition` to place the handle or `resizable={false}` to disable manual resizing.

![SettingsLayout Preview](../images/ui-component-settingslayout.png)

```svelte
<SettingsLayout title='Workspace settings' {sections} active={activeSection}
  onselect={setSection}>
  <p>{activeSection === 'profile' ? 'Edit your profile.' : 'Manage notifications.'}</p>
</SettingsLayout>
```

<a id="component-settingsmodal"></a>

#### SettingsModal

Put language and theme controls in one dialog. Bind the host’s `settingsOpen` state and apply choices through `setLocale` and `setTheme`.

![SettingsModal Preview](../images/ui-component-settingsmodal.png)

```svelte
<SettingsModal bind:open={settingsOpen} currentLanguage={locale} currentTheme={theme}
  themes={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
  onlanguagechange={setLocale} onthemechange={setTheme} />
```

<a id="component-themecolorpicker"></a>

#### ThemeColorPicker

Let users choose a preset or custom color. `accent` holds the current hex value, and the host applies the normalized color received by `setAccent`.

![ThemeColorPicker Preview](../images/ui-component-themecolorpicker.png)

```svelte
<ThemeColorPicker value={accent} onchange={setAccent} />
```

<a id="component-themeselector"></a>

#### ThemeSelector

Offer a shortlist of built-in themes with color previews. Pass the host’s current `theme` and apply the selected ID through `setTheme`.

![ThemeSelector Preview](../images/ui-component-themeselector.png)

```svelte
<ThemeSelector currentTheme={theme} themeIds={['light', 'dark', 'corporate']}
  showPreview onchange={setTheme} />
```

<a id="component-themetoggle"></a>

#### ThemeToggle

Switch between light and dark from a toolbar. The icon reflects the next action for the host’s `theme`, and `setTheme` applies the choice.

![ThemeToggle Preview](../images/ui-component-themetoggle.png)

```svelte
<ThemeToggle currentTheme={theme} lightTheme='light' darkTheme='dark' onchange={setTheme} />
```

<a id="component-pagelayout"></a>

#### PageLayout

Supply header, children and footer independently. Use mobile for the app shell and scroll area.

```svelte
<script lang='ts'>
  import { PageLayout } from '@h-ai/ui'
</script>

<PageLayout>
  {#snippet header()}<header>Workspace</header>{/snippet}
  <section>Hai</section>
  {#snippet footer()}<footer>Help</footer>{/snippet}
</PageLayout>
```

<a id="component-splitpane"></a>

#### SplitPane

Drag or use arrow keys to resize and double-click to reset. Collapse either pane without losing its state. Set `handlePosition` to `top`, `center` (default), `bottom`, or `hidden`. Hiding the handle still allows resizing and keeps a restore arrow for a collapsed pane. `resizable` defaults to `true`. Set it to `false` to disable dragging, keyboard resizing, and double-click reset. Collapse and narrow layouts still work.

![SplitPane Preview](../images/ui-component-splitpane.png)

```svelte
<script lang='ts'>
  import { SplitPane } from '@h-ai/ui'

  let width = $state(240)
  let collapsed = $state<'none' | 'first' | 'second'>('none')
</script>

<SplitPane bind:width bind:collapsed handlePosition='top' minFirst={180} minSecond={320} breakpoint={680}>
  {#snippet first()}<aside>Navigation</aside>{/snippet}
  <section>Workspace</section>
</SplitPane>
```

<a id="component-workspacelayout"></a>

#### WorkspaceLayout

Use this layout in a container with a bounded height to keep the title and action bar visible while the body scrolls. Use the `actions` and `footer` snippets for page controls and status.

![WorkspaceLayout Preview](../images/ui-component-workspacelayout.png)

```svelte
<WorkspaceLayout title='Inventory'>
  {#snippet actions()}<button type='button'>Export</button>{/snippet}
  <p>Review stock totals by warehouse.</p>
  {#snippet footer()}Last updated today{/snippet}
</WorkspaceLayout>
```

<a id="component-workspacesidebar"></a>

#### WorkspaceNavigation

Try 3, 8 and 16 pages to compare a top row, a side panel and searchable groups. Check a task, narrow the window, switch projects in the drawer and return to check your progress.

![WorkspaceNavigation · Grouped search](../images/ui-component-workspacenavigation.en.png)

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

#### WorkspaceSidebar

Put the primary menu in `WorkspaceSidebar`. The brand and footer stay visible while a long menu scrolls. Use `aria-current="page"` for the current page or `aria-current="true"` for its group.

![WorkspaceSidebar Preview](../images/ui-component-workspacesidebar.en.png)

```svelte
<div class="h-64 w-56">
  <WorkspaceSidebar>
    {#snippet header()}Workspace{/snippet}
    <nav aria-label="Workspace" class="space-y-1 p-3">
      <a href="/orders" aria-current="page">Orders</a>
      <a href="/inventory">Inventory</a>
    </nav>
  </WorkspaceSidebar>
</div>
```

<a id="component-workspacelink"></a>

#### WorkspaceLink

Use `WorkspaceLink` to open an existing page. Supply a resolved `href`, a localized `label` and optional `description` and `icon`. Set `layout="tile"` to place the icon above the label on wide screens. Narrow screens use a row.

![WorkspaceLink Preview](../images/ui-component-workspacelink.en.png)

```svelte
<WorkspaceLink href="/orders" label="Orders" description="Review customer orders" layout="tile">
  {#snippet icon()}<span class="icon-[tabler--receipt] size-6"></span>{/snippet}
</WorkspaceLink>
```

<a id="components-auth"></a>

### Authentication and permissions

[AuthPanel](#component-authpanel) · [AuthShell](#component-authshell) · [ChangePasswordForm](#component-changepasswordform) · [ForgotPasswordForm](#component-forgotpasswordform) · [LoginForm](#component-loginform) · [PasswordInput](#component-passwordinput) · [PermGuard](#component-permguard) · [ReauthenticationDialog](#component-reauthenticationdialog) · [RegisterForm](#component-registerform) · [ResetPasswordForm](#component-resetpasswordform) · [SensitiveOperationsForm](#component-sensitiveoperationsform) · [SessionRecoveryDialog](#component-sessionrecoverydialog) · [UserProfile](#component-userprofile)

<a id="component-authpanel"></a>

#### AuthPanel

Switch between sign-in, registration, and recovery using `publicConfig` from the IAM public endpoint and `actions` created by Kit or the API client.

In the [interactive example](https://framework.hai-infra.com/ui/en/auth-panel/), choose Organization and switch from Staff directory to Partner directory. Enter `alex` and a fictional password to see the linking prompt. Cancel to clear the input and return to sign-in. Repeat and confirm to see `bindExternal` followed by `onauthenticated` in the event log. The demo runs locally. Use fictional credentials only.

![AuthPanel Preview](../images/ui-component-authpanel.png)

```svelte
<AuthPanel config={publicConfig} {actions} initialMode='login' />
```

<a id="component-authshell"></a>

#### AuthShell

Wrap an authentication form in a branded split layout or centered card, with `submitLogin` supplied by the app to handle sign-in. In a split layout, set `handlePosition` to place the handle or `resizable={false}` to disable manual resizing. The split variant hides the handle by default. Set `handlePosition='center'` to show collapse buttons as in the layout demo. Brand text alone renders a card. To show the split layout, pass a brand, illustration, description or highlights snippet, or supply an image URL from your app as below.

![AuthShell Preview](../images/ui-component-authshell.png)

```svelte
<AuthShell variant='split' illustrationUrl='/images/welcome.webp' handlePosition='center' brandTitle='Atlas' title='Sign in'>
  <LoginForm onsubmit={submitLogin} />
</AuthShell>
```

<a id="component-changepasswordform"></a>

#### ChangePasswordForm

Collect the current password, replacement, and confirmation for the app’s `changePassword` handler to validate and save.

![ChangePasswordForm Preview](../images/ui-component-changepasswordform.png)

```svelte
<ChangePasswordForm requireOldPassword minPasswordLength={12}
  onsubmit={changePassword} />
```

<a id="component-forgotpasswordform"></a>

#### ForgotPasswordForm

Collect an email address or phone number and pass it to the app’s `requestReset` handler.

![ForgotPasswordForm Preview](../images/ui-component-forgotpasswordform.png)

```svelte
<ForgotPasswordForm mode='email' showTitle onsubmit={requestReset} />
```

<a id="component-loginform"></a>

#### LoginForm

Show the sign-in fields for `methods` and pass entries to the app’s `submitLogin`, with a send callback required when using one-time codes.

![LoginForm Preview](../images/ui-component-loginform.png)

```svelte
<LoginForm methods={['password']} onsubmit={submitLogin} />
```

<a id="component-passwordinput"></a>

#### PasswordInput

Enter a password with optional visibility and strength controls, binding `password` to state created with `$state` in the app.

![PasswordInput Preview](../images/ui-component-passwordinput.png)

```svelte
<PasswordInput bind:value={password} autocomplete='new-password'
  showToggle showStrength minLength={12} />
```

<a id="component-permguard"></a>

#### PermGuard

Render authorized content or `fallback` from permissions supplied by the layout through `ui.setPermissionContext`, while the server still enforces authorization.

![PermGuard Preview](../images/ui-component-permguard.png)

```svelte
<PermGuard permission='reports:read'>
  {#snippet fallback()}<p>Report access is required.</p>{/snippet}
  <p>Quarterly report is available.</p>
</PermGuard>
```

<a id="component-reauthenticationdialog"></a>

#### ReauthenticationDialog

Use the app’s `open` state to prompt for the current password before a sensitive action, with `verifyPassword` verifying it on the server and `closeDialog` dismissing the prompt.

![ReauthenticationDialog Preview](../images/ui-component-reauthenticationdialog.png)

```svelte
<ReauthenticationDialog {open} onsubmit={verifyPassword} onclose={closeDialog} />
```

<a id="component-registerform"></a>

#### RegisterForm

Collect registration fields and check password confirmation, then pass the data to the app’s `submitRegistration` handler.

![RegisterForm Preview](../images/ui-component-registerform.png)

```svelte
<RegisterForm fields={['username', 'email', 'password']}
  requireConfirmPassword onsubmit={submitRegistration} />
```

<a id="component-resetpasswordform"></a>

#### ResetPasswordForm

Collect and confirm the new password, optionally with a code, and let the app’s `confirmReset` verify the token or code and reset the password.

![ResetPasswordForm Preview](../images/ui-component-resetpasswordform.png)

```svelte
<ResetPasswordForm showCode minPasswordLength={12} onsubmit={confirmReset} />
```

<a id="component-sensitiveoperationsform"></a>

#### SensitiveOperationsForm

Edit one sensitive operation ID per line, then pass the deduplicated list to the app’s `savePolicy` and call `closeEditor` only after success.

![SensitiveOperationsForm Preview](../images/ui-component-sensitiveoperationsform.png)

```svelte
<SensitiveOperationsForm operations={['reports.publish', 'reports.delete']}
  onsubmit={savePolicy} ondone={closeEditor} />
```

<a id="component-sessionrecoverydialog"></a>

#### SessionRecoveryDialog

Ask the original account to sign in again without leaving the current page, using `recovery` created with `ui.createSessionRecovery()` and configured with the current user, and `actions` from the app’s auth client.

![SessionRecoveryDialog Preview](../images/ui-component-sessionrecoverydialog.png)

```svelte
<SessionRecoveryDialog {recovery} {actions} />
```

<a id="component-userprofile"></a>

#### UserProfile

View or edit profile data loaded by the app as `account`, leaving edit mode only when `saveProfile` returns `true`.

![UserProfile Preview](../images/ui-component-userprofile.png)

```svelte
<UserProfile user={account} editable fields={['displayName', 'email', 'bio']}
  onsubmit={saveProfile} />
```

<a id="components-files"></a>

### Files and cryptographic results

[AvatarUpload](#component-avatarupload) · [FileList](#component-filelist) · [FileUpload](#component-fileupload) · [ImageUpload](#component-imageupload) · [EncryptedInput](#component-encryptedinput) · [HashDisplay](#component-hashdisplay) · [SignatureDisplay](#component-signaturedisplay)

<a id="component-avatarupload"></a>

#### AvatarUpload

Choose an avatar and preview it, binding `avatarUrl` in the app and supplying `uploadAvatar` to save the file and return `{ url }`.

![AvatarUpload Preview](../images/ui-component-avatarupload.png)

```svelte
<AvatarUpload bind:value={avatarUrl} fallback='AR' size='lg'
  uploadHandler={uploadAvatar} />
```

<a id="component-filelist"></a>

#### FileList

Show a file list and preview actions, with the sample URL pointing to a PDF the user is authorized to read.

![FileList Preview](../images/ui-component-filelist.png)

```svelte
<FileList files={[{
  id: 'q3', name: 'Q3 report.pdf', size: 48200,
  type: 'application/pdf', url: '/reports/q3.pdf',
}]} showDownload={false} showDelete={false} />
```

<a id="component-fileupload"></a>

#### FileUpload

Select files within type, size, and count limits, with `uploadReport` supplied by the app to accept a file and abort signal and return its upload result.

![FileUpload Preview](../images/ui-component-fileupload.png)

```svelte
<FileUpload accept='.csv' multiple maxFiles={3} maxSize={1048576}
  uploadHandler={uploadReport} />
```

<a id="component-imageupload"></a>

#### ImageUpload

Choose and preview an image, binding `coverUrl` in the app and replacing the local preview with `{ url }` returned by `uploadCover`.

![ImageUpload Preview](../images/ui-component-imageupload.png)

```svelte
<ImageUpload bind:value={coverUrl} accept='image/*' aspectRatio='16 / 9'
  width='320px' uploadHandler={uploadCover} />
```

<a id="component-encryptedinput"></a>

#### EncryptedInput

Enter sensitive text and display the ciphertext returned by the app’s `encrypt` callback, binding both `text` and `ciphertext` to app state.

![EncryptedInput Preview](../images/ui-component-encryptedinput.png)

```svelte
<EncryptedInput algorithm='SM4' bind:value={text}
  bind:encryptedValue={ciphertext} onencrypt={encrypt} showEncrypted />
```

<a id="component-hashdisplay"></a>

#### HashDisplay

Display a copyable SM3 digest already computed by the app as `digest`.

![HashDisplay Preview](../images/ui-component-hashdisplay.png)

```svelte
<HashDisplay value={digest} algorithm='SM3' label='Report checksum'
  copyable truncate truncateLength={24} />
```

<a id="component-signaturedisplay"></a>

#### SignatureDisplay

Display a signature, optional public key, and verification status using `signature` and `verified` from the app’s signing and verification workflow.

![SignatureDisplay Preview](../images/ui-component-signaturedisplay.png)

```svelte
<SignatureDisplay {signature} {verified} algorithm='SM2' copyable />
```

<a id="components-business"></a>

### CRUD, charts and error pages

[CrudDeleteConfirm](#component-cruddeleteconfirm) · [CrudDetailPanel](#component-cruddetailpanel) · [CrudEditPanel](#component-crudeditpanel) · [CrudFilterBar](#component-crudfilterbar) · [CrudPage](#component-crudpage) · [Chart](#component-chart) · [DashboardGrid](#component-dashboardgrid) · [MetricCard](#component-metriccard) · [ReportCard](#component-reportcard) · [ErrorPage](#component-errorpage)

<a id="component-cruddeleteconfirm"></a>

#### CrudDeleteConfirm

Confirm the target before deleting it, binding `open` in the app and supplying `removeRecord` to delete or return `false` to keep the dialog open.

![CrudDeleteConfirm Preview](../images/ui-component-cruddeleteconfirm.png)

```svelte
<CrudDeleteConfirm bind:open title='Delete draft?'
  message='This permanently deletes the draft.' onconfirm={removeRecord} />
```

<a id="component-cruddetailpanel"></a>

#### CrudDetailPanel

Show a read-only view of `report` using `detailFields` from the selected record’s resource definition.

![CrudDetailPanel Preview](../images/ui-component-cruddetailpanel.png)

```svelte
<CrudDetailPanel open variant='modal' title='Report details'
  item={report} fields={detailFields} />
```

<a id="component-crudeditpanel"></a>

#### CrudEditPanel

Choose “Account rules” and try a short username, an incomplete email address and a short password. Leave each field to see its requirements. Correct the value to restore the hint. This example uses local data.

![CrudEditPanel Preview](../images/ui-component-crudeditpanel.en.png)

Use `hint` to explain the expected format and `validation.message` to describe a failed constraint. For cross-field checks, `validation.validate(value, values)` reads the draft and returns a message or `undefined`. Set `form={{ errorDisplay: "inline", passwordPolicy: iamPublicConfig.password }}` to show the current password rules on blur or submit. Pass `errorDisplay` and `passwordPolicy` directly to a standalone `CrudEditPanel`. Validate submitted values on the server as well.

```svelte
<CrudEditPanel open variant="drawer" mode="create" title={title}
  fields={fields} bind:formData={draft} onsubmit={saveAccount}
  errorDisplay="inline" passwordPolicy={iamPublicConfig.password} />
```

```svelte
<CrudEditPanel open variant='modal' mode='edit' title='Edit report'
  fields={editFields} bind:formData={draft} onsubmit={saveReport} />
```

<a id="component-crudfilterbar"></a>

#### CrudFilterBar

Try “Custom filter” to pick multiple statuses while keeping the default name input. Reset clears every condition.

Collect a search term and draft filters, then let the app’s `runQuery` read the submitted term and bound `filters` state.

![CrudFilterBar Preview](../images/ui-component-crudfilterbar.en.png)

```svelte
<CrudFilterBar bind:filterValues={filters}
  filterFields={[
    { id: 'owner', label: 'Owner', type: 'text' },
    { id: 'status', label: 'Status', type: 'select', filterMultiple: true,
      options: ['active', 'pending'].map(value => ({ label: value, value })) },
  ]}
  onsearch={runQuery} />
```

<a id="component-crudpage"></a>

#### CrudPage

Choose “Quick filters and cards”. `responsiveCards` builds cards from list fields. This example uses `tableCell` for a status badge. Apply a `quickFilter` and switch views to check details, editing and delete confirmation for the same member. Supply `card` to change the whole layout. In “Choose card fields”, the table shows name, email, status, creation time and update time. `cardFields` selects only the first three for the cards.

![CrudPage Quick filters and cards](../images/ui-crud-responsive.en.png)

[Compare cards with 5 and 14 fields](../design/layouts.en.md#cards) and open the same member’s details.

Compare the [workflow with generated cards](../design/workflows.en.md#members) and the [custom directory](../design/layouts.en.md#work).

Expand filters to select multiple statuses or try a custom filter. Search, reset and filter controls stay on the right. Choose “Timestamps and tooltips” and press Tab to focus the first edit button.

The table view supports `selection`, `bind:selectedKeys`, `isRowSelectable`, `onselectionchange` and `batchActions`. Enable `showResultCount` for totals and supply `filterSummary` for context. The page decides whether to clear selected keys when filters change.

Render a resource list and its create, edit, and delete flows from `crud` defined by `ui.defineCrud`, with the `controller` from `ui.createCrudController(crud)` handling queries and pagination.

![CrudPage Preview](../images/ui-component-crudpage.en.png)

Full-page lists use an open layout with 24 px side margins on wide workspaces. Create and search stay on the left, and query, reset and filter actions align to the right. Pagination follows short lists. Long lists scroll inside the table while the header and pagination stay visible. The jump input appears above one page and the first and last buttons above two pages. Override them with `pagination.showJumper` and `pagination.showFirstLast`.

![CrudPage · Full-page list](../images/ui-crud-full.en.png)

Choose “Create and edit in a dialog” or “Create and edit in a drawer”, then create a member or edit a row. Both use the same header, field spacing and fixed action area. Only the form body scrolls. Validation messages appear beneath each field. Set `form.variant` to `modal` or `drawer`.

![CrudPage · Create dialog](../images/ui-crud-create-modal.en.png)

![CrudPage · Edit drawer](../images/ui-crud-edit-drawer.en.png)

`CrudPage` keeps `date` and `datetime` values on one line by default. For a standalone `DataTable`, set the column width to `width: "max-content"`. On small screens, scroll horizontally inside the table. Hover over the first edit button or focus it with Tab to see its tooltip. Press Escape to dismiss it.

![Field rules and timestamps](../images/ui-crud-time.en.png)

```svelte
<CrudPage {crud} data={controller.data} nav={controller.nav}
  title={false} filtersExpanded showDelete={false}
  loading={controller.loading} loaded={controller.loaded}
  error={controller.error} onRetry={controller.reload} />
```

![Filter by multiple statuses](../images/ui-crud-filter.en.png)

`CrudPage`, `CrudFilterBar` and `TableToolbar` share `filterControl`. Match `field.id`, give the actual input its `controlId` and read `value` or `values`. Use `setValue` for one draft or `setValues` for related keys such as dates. Draft changes wait for submission. The host loads remote options. Render `{@render defaultControl()}` for other fields. A standalone toolbar uses `bind:expanded`, `bind:filterValues` and `onsearch`.

![Custom filters and page actions](../images/ui-crud-custom.en.png)

```svelte
<CrudPage {crud} data={controller.data} nav={controller.nav} filtersExpanded>
  {#snippet filterControl({ field, controlId, value, setValue, defaultControl })}
    {#if field.id === 'owner'}
      <input id={controlId} value={String(value ?? '')}
        oninput={event => setValue(event.currentTarget.value)} />
    {:else}
      {@render defaultControl()}
    {/if}
  {/snippet}
</CrudPage>
```

<a id="component-chart"></a>

#### Chart

Map data fields to the `x` and `y` axes, supplying `monthlyOrders` as the app’s array of `{ month, orders }` records.

![Chart Preview](../images/ui-component-chart.png)

```svelte
<Chart type='bar' title='Orders by month' data={monthlyOrders}
  x='month' y='orders' size='sm' />
```

<a id="component-dashboardgrid"></a>

#### DashboardGrid

Arrange metric and report cards in a responsive grid, with `columns` setting the wide-container layout and narrow containers collapsing to one column.

![DashboardGrid Preview](../images/ui-component-dashboardgrid.png)

```svelte
<DashboardGrid label='Operations metrics' columns={3}>
  <MetricCard title='Orders' value={82} />
  <MetricCard title='Backlog' value={13} />
  <MetricCard title='On time' value='96%' />
</DashboardGrid>
```

<a id="component-metriccard"></a>

#### MetricCard

Use `actions` for a link or button beside the title. Carry filters and a return destination with it. Loading hides the action. Embedded charts retain their interactions.

Show a key metric and its trend, displaying `trend={12.8}` as `+12.8%` with color chosen for its business meaning.

![MetricCard Preview](../images/ui-component-metriccard.png)

```svelte
<MetricCard title='Orders' value={82} trend={12.8}
  trendLabel='vs. last month' trendTone='success' />
```

<a id="component-reportcard"></a>

#### ReportCard

Provide a heading and loading or empty states for the app’s chart snippet `orderChart`.

![ReportCard Preview](../images/ui-component-reportcard.png)

```svelte
<ReportCard title='Order activity' description='First half of the year'>
  {@render orderChart()}
</ReportCard>
```

<a id="component-errorpage"></a>

#### ErrorPage

Show an error preset for the route status and provide a recovery link through `homeUrl`.

![ErrorPage Preview](../images/ui-component-errorpage.png)

```svelte
<ErrorPage status={404} homeUrl='/reports' showBack={false} />
```

<a id="components-workspaces"></a>

### AI content and tool workspaces

[AiDocumentDownloadMenu](#component-aidocumentdownloadmenu) · [AiDocumentEditor](#component-aidocumenteditor) · [AiMindMapEditor](#component-aimindmapeditor) · [AiTableEditor](#component-aitableeditor) · [MarkdownRenderer](#component-markdownrenderer) · [ArtifactWorkspace](#component-artifactworkspace) · [CodeWorkspace](#component-codeworkspace) · [PrototypePreview](#component-prototypepreview) · [ToolWorkspace](#component-toolworkspace)

<a id="component-aidocumentdownloadmenu"></a>

#### AiDocumentDownloadMenu

Offer Word, PDF, and Markdown exports from the same Markdown document. Pass the content and title, then open the menu to choose a format.

![AiDocumentDownloadMenu Preview](../images/ui-component-aidocumentdownloadmenu.png)

```svelte
<AiDocumentDownloadMenu content={'# Weekly review'} title='Weekly review'
  showLabel showChevron iconOnly={false} />
```

<a id="component-aidocumenteditor"></a>

#### AiDocumentEditor

Choose Visual editing and type `##` followed by a space at the start of a line for a heading or `**important**` for bold text. Choose “Edit a table” to insert tables, edit cells and add or delete rows and columns. `bind:content` updates the Markdown draft immediately. Documents start read-only. The app handles saving.

Choose Slash commands, type `/table` on a new line and press Enter. [Configure toolbars and commands](../function/ui.en.md#editor-commands) to replace buttons or add an action.

Type `/` for the three leading actions, table, code block and Mermaid diagram. Type `/code` or `/mermaid` and press Enter to edit the source. You can also type three backticks on an empty line to create a code block.

Start a line with `#`, `-`, `1.`, `>` or `---` and press Space for a heading, bulleted list, numbered list, quote or divider. Use `/image` for images and `/h1` or `/h3` to find heading levels. Copy and Download share the formatting toolbar.

![Compact toolbars and slash commands](../images/ui-document-slash.en.png)

Change `size` in Visual editing to compare buttons, tables and the minimap. Paste a longer Markdown document into the content field and drag the minimap to navigate.

![The document minimap highlights the current viewport](../images/ui-document-minimap.en.png)

Use the toolbar to copy or download the source. Set `remoteImages={false}` to block network images. The [parse options](../function/ui.en.md#markdown-parse-options) control JSON indentation and line wrapping without changing the source.

![AiDocumentEditor Preview](../images/ui-component-aidocumenteditor.en.png)

In “Code and diagrams”, select “Edit source” and replace `-->` with `-.->` to see a dotted arrow in the Mermaid preview. You can change the code language and copy the code. With `remoteImages={false}`, the editor shows only the diagram source.

![Editing Mermaid with a live preview and highlighted code](../images/ui-document-blocks.en.png)

```svelte
<script lang="ts">
  import { AiDocumentEditor } from '@h-ai/ui'
  let markdown = $state('# Weekly review\n\n## Design review')
</script>

<AiDocumentEditor editable bind:content={markdown} sourceKind="document"
  showOutline showOutlineNumbering showToolbar remoteImages={false} />
```

<a id="component-aimindmapeditor"></a>

#### AiMindMapEditor

View and edit a `mind/v1` mind map. Pass the validated `mindMap` and its `artifactId`, then use the host’s `saveDraft` callback to store edits. Changing the ID clears the previous artifact’s edit history.

The optional top-level `tags` array defines each tag with a `key`, `value`, and `color`. Nodes reference tags by key. Use the toolbar to manage tags or apply them to selected nodes. On the canvas, use Ctrl/Cmd + X, C, or V to cut, copy, or paste branches, and Ctrl/Cmd + D to duplicate them in place. Moving a branch preserves its node IDs. Copying it generates fresh IDs throughout the branch.

Save both the map and node `tags` fields. Older maps can omit them. When calling `ui.fromMindElixirData(snapshot, layout, previous)` directly, pass the previous `mind/v1` data to restore tags by node ID. The clipboard belongs to one map. Pasting skips deleted tags. Changing `artifactKey` or setting `editable={false}` cancels pending node input. To keep it, call `await editor.flushPendingChange()` and wait for the host to save before switching.

![AiMindMapEditor Preview](../images/ui-component-aimindmapeditor.png)

```svelte
<AiMindMapEditor data={mindMap} artifactKey={artifactId} title='Launch plan'
  onchange={({ data }) => saveDraft(data)} />
```

<a id="component-aitableeditor"></a>

#### AiTableEditor

Edit a structured table and receive updated snapshots. The host supplies `tableData` with `table_columns` and `table_rows`, then saves `nextData` from cell and row changes through `saveDraft`.

![AiTableEditor Preview](../images/ui-component-aitableeditor.png)

```svelte
<AiTableEditor {tableData} title='Weekly orders' editable
  ontablechange={({ nextData }) => saveDraft(nextData)} />
```

<a id="component-markdownrenderer"></a>

#### MarkdownRenderer

Display Markdown in messages, comments, or help pages. This example renders a heading, bold text, and a list as read-only content. Code blocks follow the [parse options](../function/ui.en.md#markdown-parse-options): single-line JSON expands into indented lines and long lines wrap.

![MarkdownRenderer Preview](../images/ui-component-markdownrenderer.png)

```svelte
<MarkdownRenderer content={'## Release notes\n\n**Ready to review**\n\n- CSV export\n- Search filters'} />
```

<a id="component-artifactworkspace"></a>

#### ArtifactWorkspace

Preview and edit a selected artifact. Supply the artifact list and the host’s `readArtifact` and `saveArtifact` handlers, then use `baseVersion` to detect save conflicts and preserve an unsaved draft.

![ArtifactWorkspace Preview](../images/ui-component-artifactworkspace.png)

```svelte
<ArtifactWorkspace {artifacts} onread={readArtifact} onsave={saveArtifact} />
```

<a id="component-codeworkspace"></a>

#### CodeWorkspace

Open files, search for `pageSize`, and choose Code review to inspect the selected range. Adjust `theme` and `options` to try editor colors, line numbers, the minimap, breadcrumbs, and word wrap.

Select code to copy or find it. Right-click to copy a location or jump to a line. Choose Edit Markdown in the workspace and Show document, enter `/table`, press Enter and switch to source to inspect your draft. [Menu and editing callbacks](../function/ui.en.md#code-menus)

![Copy or find the selected code](../images/ui-code-selection.en.png)

![Right-click outside the selection to copy the selection or the clicked position](../images/ui-code-context.en.png)

![Editing README.md with copy and download in the formatting toolbar](../images/ui-code-document.en.png)

Type `/image` and enter a URL and alt text. The workspace blocks network images by default. Switch back to the source to see the saved URL.

![Insert an image, heading or list from the slash menu inside the code workspace](../images/ui-code-slash.en.png)

Pass a `CodeWorkspaceSearchHit` to `target` with `node`, `ancestors` and `range` to navigate externally. Use a new object for repeated requests and keep `source` stable. An initial target takes precedence over `initialFile`. A version mismatch skips the obsolete range. `onlocationchange(file, range)` reports the active file and range, with `null` for a cleared selection. Closing all tabs also sets the file to `null`.

Browse read-only source through a host-provided `source`. Implement `listChildren` and `readFile` to load the tree and files, and pass the `readme` file node as the initial tab.

![CodeWorkspace Preview](../images/ui-component-codeworkspace.png)

```svelte
<CodeWorkspace {source} initialFile={readme} height='24rem' />
```

<a id="component-prototypepreview"></a>

#### PrototypePreview

Preview a validated page with layouts, text, buttons and inputs. The host selects the page. Markup appears as plain text.

```svelte
<PrototypePreview input={{
  version: 'ui/prototype/v1', catalog: 'hai-basic-1',
  pages: [{ id: 'home', root: 'title' }],
  nodes: [{ id: 'title', kind: 'text', text: 'Title' }],
}} />
```

<a id="component-toolworkspace"></a>

#### ToolWorkspace

Render the host’s `tools` catalog as a tool picker and parameter form. `runTool` receives the selected tool, validated input, and the submission’s idempotency key, then returns a run receipt for display.

![ToolWorkspace Preview](../images/ui-component-toolworkspace.png)

```svelte
<ToolWorkspace {tools} onrun={runTool} />
```

<a id="components-support"></a>

### Feedback and help

[FeedbackDetail](#component-feedbackdetail) · [FeedbackForm](#component-feedbackform) · [FeedbackList](#component-feedbacklist) · [FeedbackModal](#component-feedbackmodal) · [GuideHost](#component-guidehost) · [HelpCenter](#component-helpcenter)

<a id="component-feedbackdetail"></a>

#### FeedbackDetail

Supply a report ID and authorized actions for the conversation, replies, and files. Use `canProcess` to allow status changes and requests.

```svelte
<FeedbackDetail {id} {actions} />
```

<a id="component-feedbackform"></a>

#### FeedbackForm

Render fields and file selection in a page. The host sends the input through `onsubmit`.

```svelte
<FeedbackForm onsubmit={submitFeedback} />
```

<a id="component-feedbacklist"></a>

#### FeedbackList

Supply the author or staff list through `actions.list` and the detail actions. Set `initialId` to open a specific report.

```svelte
<FeedbackList {actions} />
```

<a id="component-feedbackmodal"></a>

#### FeedbackModal

Open the first-post dialog with `open` and submit via `onsubmit`. Pass the signed-in account’s `captureKey` to enable diagnostic capture. Pass a `getLimits` callback that reads the server’s `GET /feedback/limits`. The dialog loads limits before collecting evidence. Conversations use the same callback through `FeedbackViewActions.getLimits`.

```svelte
<FeedbackModal bind:open={open} captureKey={user.id} getLimits={getFeedbackLimits} onsubmit={submitFeedback} />
```

<a id="component-guidehost"></a>

#### GuideHost

“Account progress” simulates a profile in memory. The guide calls `loadProgress` before offering a tour and `onProgressChange` on completion, dismissal, deferral or reset. Store progress by `scope` and `tourId`, and switch `scope` when the account changes.

Mount the app’s `guide` from `ui.createGuide` to offer the `autoStart` tour to eligible users, using step targets that match their `data-guide` attributes.

![GuideHost Preview](../images/ui-component-guidehost.png)

```svelte
<GuideHost {guide} locale='en-US' scope='atlas-user' autoStart='reports' />
<button type='button' data-guide='create-report'>New report</button>
```

<a id="component-helpcenter"></a>

#### HelpCenter

Search and read the app’s Markdown help entries in `articles`, using `onstart` to launch linked tours when provided.

![HelpCenter Preview](../images/ui-component-helpcenter.png)

```svelte
<HelpCenter articles={[{
  id: 'reports', title: 'Create a report',
  content: 'Choose **New report** and enter a title.',
}]} selectedId='reports' locale='en-US' />
```

<a id="components-acp"></a>

### ACP sessions

<a id="component-acpcommandmenu"></a>

#### AcpCommandMenu

Browse and select a command.

<a id="component-acpconfigoptions"></a>

#### AcpConfigOptions

Change session options.

<a id="component-acpdiff"></a>

#### AcpDiff

Compare file revisions.

<a id="component-acpelicitation"></a>

#### AcpElicitation

Request structured input during a session.

<a id="component-acppermission"></a>

#### AcpPermission

Review an action and its permission options.

<a id="component-acpplan"></a>

#### AcpPlan

Show tasks and their progress.

<a id="component-acpsessionlist"></a>

#### AcpSessionList

Switch the active session.

<a id="component-acpstopbutton"></a>

#### AcpStopButton

Stop the current operation and display its pending state.

<a id="component-acpterminal"></a>

#### AcpTerminal

Display terminal output.

<a id="component-acpthought"></a>

#### AcpThought

Expand or collapse a session note.

<a id="component-acptoolcard"></a>

#### AcpToolCard

Show tool status and details.
