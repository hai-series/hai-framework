# 组件图鉴

<a id="components-primitives"></a>

### 基础控件

[Avatar](#component-avatar) · [Badge](#component-badge) · [BareButton](#component-barebutton) · [BareInput](#component-bareinput) · [Button](#component-button) · [Checkbox](#component-checkbox) · [IconButton](#component-iconbutton) · [Input](#component-input) · [Progress](#component-progress) · [Radio](#component-radio) · [Range](#component-range) · [Rating](#component-rating) · [Select](#component-select) · [Spinner](#component-spinner) · [Switch](#component-switch) · [Tag](#component-tag) · [Textarea](#component-textarea) · [ToggleCheckbox](#component-togglecheckbox) · [ToggleInput](#component-toggleinput) · [ToggleRadio](#component-toggleradio)

<a id="component-avatar"></a>

#### Avatar

显示用户头像。有图片时提供 src 和 alt，只给 name 时可从姓名生成首字母。

![Avatar 示例截图](../images/ui-component-avatar.png)

```svelte
<script lang='ts'>
  import { Avatar } from '@h-ai/ui'
</script>

<Avatar name='Ada Lovelace' size='lg' />
```

<a id="component-badge"></a>

#### Badge

以短文本显示状态，variant 设置语义颜色，outline 可改为轮廓样式。

![Badge 示例截图](../images/ui-component-badge.png)

```svelte
<script lang='ts'>
  import { Badge } from '@h-ai/ui'
</script>

<Badge variant='success'>Published</Badge>
```

<a id="component-barebutton"></a>

#### BareButton

保留原生按钮交互，由宿主用 class 决定样式。type 默认 button，放在表单中时可显式设置为 submit。

作为弹出菜单或对话框的触发器时，用 `ariaHasPopup` 声明弹出内容类型，用 `ariaExpanded` 同步宿主维护的展开状态。两者沿用 Svelte 原生按钮的 ARIA 类型，未传时不生成属性，显式 `false` 会保留；组件不代替宿主管理菜单或焦点。

![BareButton 示例截图](../images/ui-component-barebutton.png)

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

使用原生输入并自行提供外观。用 label 对应 id，再通过 bind:value 读取文本。

![BareInput 示例截图](../images/ui-component-bareinput.png)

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

触发一个操作。用 onclick 处理普通点击，表单提交用 type=submit，loading 会显示等待状态。

![Button 示例截图](../images/ui-component-button.png)

```svelte
<script lang='ts'>
  import { Button } from '@h-ai/ui'

  let saved = $state(false)
</script>

<Button variant='primary' onclick={() => { saved = true }}>{saved ? 'Saved' : 'Save changes'}</Button>
```

<a id="component-checkbox"></a>

#### Checkbox

表示独立的是否选项。使用 bind:checked 保存当前选择，indeterminate 可显示部分选中。

![Checkbox 示例截图](../images/ui-component-checkbox.png)

```svelte
<script lang='ts'>
  import { Checkbox } from '@h-ai/ui'

  let includeNotes = $state(true)
</script>

<Checkbox bind:checked={includeNotes} label='Include notes' />
```

<a id="component-iconbutton"></a>

#### IconButton

通过 `ariaLabel` 或 `tooltip` 提供操作名称。悬停或键盘聚焦时，文字提示会避开滚动区裁切。按 Esc 关闭。

![IconButton 示例截图](../images/ui-component-iconbutton.png)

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

输入一行文本。绑定 value，使用 id 和 label 为表单字段提供名称，并按类型声明原生输入约束。

![Input 示例截图](../images/ui-component-input.png)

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

展示任务的完成量。value 相对于 max 计算，showLabel 会显示百分比。

![Progress 示例截图](../images/ui-component-progress.png)

```svelte
<script lang='ts'>
  import { Progress } from '@h-ai/ui'
</script>

<Progress value={16} max={25} showLabel variant='primary' class='w-full' />
```

<a id="component-radio"></a>

#### Radio

从选项列表选一个值。用 options 提供 value 和 label，通过 bind:value 读取当前选择。

![Radio 示例截图](../images/ui-component-radio.png)

```svelte
<script lang='ts'>
  import { Radio } from '@h-ai/ui'

  let delivery = $state('standard')
</script>

<Radio name='delivery' options={[{ value: 'standard', label: 'Standard' }, { value: 'express', label: 'Express' }]} bind:value={delivery} />
```

<a id="component-range"></a>

#### Range

在有限区间内拖动选择数字。指定 min、max、step 并绑定 value。从包入口显式导入 Range，避免与浏览器同名类型冲突。

![Range 示例截图](../images/ui-component-range.png)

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

用星级展示或采集评分。绑定 value 接收所选分值，readonly 用于只读展示。

![Rating 示例截图](../images/ui-component-rating.png)

```svelte
<script lang='ts'>
  import { Rating } from '@h-ai/ui'

  let rating = $state(4)
</script>

<Rating bind:value={rating} max={5} />
```

<a id="component-select"></a>

#### Select

从下拉列表中选一个值。用 options 定义选项，filterable 支持输入筛选，方向键和 Enter 可完成选择。

![Select 示例截图](../images/ui-component-select.png)

```svelte
<script lang='ts'>
  import { Select } from '@h-ai/ui'

  let office = $state('ny')
</script>

<Select options={[{ value: 'ch' , label: 'Chicago' }, { value: 'ny', label: 'New York' }, { value: 'sf', label: 'San Francisco' }]} bind:value={office} filterable />
```

<a id="component-spinner"></a>

#### Spinner

在等待期间显示活动指示。短文案可放在相邻的状态区域，完成后由宿主移除指示。

![Spinner 示例截图](../images/ui-component-spinner.png)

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

显示并修改即时生效的布尔设置。通过 bind:checked 保留当前状态。

![Switch 示例截图](../images/ui-component-switch.png)

```svelte
<script lang='ts'>
  import { Switch } from '@h-ai/ui'

  let notifications = $state(true)
</script>

<Switch bind:checked={notifications} label='Desktop notifications' />
```

<a id="component-tag"></a>

#### Tag

显示分类或可移除的筛选条件。使用 closable 显示移除按钮，在 onclose 中更新宿主状态。

![Tag 示例截图](../images/ui-component-tag.png)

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

输入多行内容。通过 rows 设置初始行数，autoResize 可按内容扩展高度。

![Textarea 示例截图](../images/ui-component-textarea.png)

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

为自定义布局提供原生复选输入。用 label 对应 id，并绑定 checked。

![ToggleCheckbox 示例截图](../images/ui-component-togglecheckbox.png)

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

在一段结构内提供原生复选状态。通过 bind:checked 读取变化，再用它控制宿主内容。

![ToggleInput 示例截图](../images/ui-component-toggleinput.png)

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

为自定义选项提供原生单选输入。同组的 name 必须一致，每个选项各有自己的标签。

![ToggleRadio 示例截图](../images/ui-component-toggleradio.png)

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

### 表单、日期和调度

[Calendar](#component-calendar) · [Combobox](#component-combobox) · [CronExpressionBuilder](#component-cronexpressionbuilder) · [DatePicker](#component-datepicker) · [Form](#component-form) · [FormField](#component-formfield) · [FormLayout](#component-formlayout) · [ScheduleInput](#component-scheduleinput) · [TagInput](#component-taginput)

<a id="component-calendar"></a>

#### Calendar

展示可点选的月历，并用 `minValue` 限制最早交付日。示例从 `@internationalized/date` 创建日期，选中后 `delivery` 更新。

![Calendar 示例截图](../images/ui-component-calendar.png)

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

多选时 `maxVisibleTags={1}` 只显示首项和剩余数量。`option(item, selected)` 自定义选项，`summary(items)` 可替换多选摘要。两种摘要模式都保留清空入口。

从一组选项中搜索并挑选。开启 `multiple` 后，`carriers` 保存选中的承运商 ID 数组。

![Combobox 示例截图](../images/ui-component-combobox.png)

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

点击输入框选择预设或周期，也可以直接输入 Cron 表达式。选择工作日和 09:00，`expression` 会立即更新。按 Esc 收起面板，焦点回到输入框。

![CronExpressionBuilder 示例截图](../images/ui-component-cronexpressionbuilder.png)

```svelte
<script lang='ts'>
  import { CronExpressionBuilder } from '@h-ai/ui'

  let expression = $state('0 9 * * 1-5')
  const presets = [
    { label: '设计评审', expression: '0 9 * * 1-5' },
    { label: '发布检查', expression: '0 18 * * 5' },
  ]
</script>

<CronExpressionBuilder bind:value={expression} presets={presets} />
```

<a id="component-datepicker"></a>

#### DatePicker

点击输入框内空白或日期分段可以打开日历，右侧图标可开关日历。点击日期分段后，焦点留在该分段，可以继续用键盘编辑。禁用时日历保持关闭。按 Esc 关闭日历，通过图标打开时焦点回到图标。

在表单里选择一个日期。使用 `@internationalized/date` 的日期值，点击日历按钮展开日历后选择日期即可写回 `delivery`。

![DatePicker 示例截图](../images/ui-component-datepicker.png)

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

组织表单控件并收集带 `name` 的字段。示例设置必填字段，提交通过浏览器校验后，`onsubmit` 得到姓名。

![Form 示例截图](../images/ui-component-form.png)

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

选择行内错误可在输入框下查看具体要求。更正后恢复填写说明。

为输入框提供关联标签和说明。这里定义的 `required` 显示必填标记，传给 `Input` 的 `required` 启用原生校验。

![FormField 示例截图](../images/ui-component-formfield.png)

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

在较宽的容器内并排显示两个表单字段，窄容器自动改为单列。字段仍由各自的 `name` 标识。

![FormLayout 示例截图](../images/ui-component-formlayout.png)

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

将日期和时间作为调度参数保存。默认时区为北京时间，选择将来的时间时，`schedule` 得到带时区偏移的分钟级字符串，`valid` 反映可否提交。

可用 `modeLabels={{ datetime: '单次', cron: '多次' }}` 覆盖业务模式文案；它只改变显示；`cronHint` 可替换 Cron 的业务执行提示。编辑已执行记录时可传 `allowPast` 保留历史时间，新建或重新启用时仍应由服务端校验未来性。

本例开启了 `allowCron`。切换至 Cron 后，点击输入框即可配置工作日和时间，按 Esc 收起面板。

![ScheduleInput 示例截图](../images/ui-component-scheduleinput.png)

```svelte
<script lang='ts'>
  import { ScheduleInput } from '@h-ai/ui'

  const config = { kind: 'schedule', timezone: 'Asia/Shanghai', precision: 'minute', allowCron: true } as const
  let schedule = $state('0 9 * * 1-5')
  let valid = $state(false)
</script>

<ScheduleInput {config} name='dispatchAt' required bind:value={schedule} bind:valid />
<p class='mt-2 text-sm'>{valid ? schedule : '请选择将来的时间或输入有效的 Cron 表达式'}</p>
```

<a id="component-taginput"></a>

#### TagInput

编辑订单标签。输入文字后按 Enter 添加，点击标签上的移除按钮删除，`tags` 保持同步。 在命名的表单字段里用 `FormData.getAll('tags')` 读取已确认的值。

![TagInput 示例截图](../images/ui-component-taginput.png)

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

### 弹层、菜单和反馈提示

[ActionSheet](#component-actionsheet) · [Alert](#component-alert) · [Confirm](#component-confirm) · [Drawer](#component-drawer) · [Dropdown](#component-dropdown) · [MessageBoxContainer](#component-messageboxcontainer) · [MessageBoxDialog](#component-messageboxdialog) · [MessageContainer](#component-messagecontainer) · [Modal](#component-modal) · [Popover](#component-popover) · [ToastContainer](#component-toastcontainer) · [Tooltip](#component-tooltip)

<a id="component-actionsheet"></a>

#### ActionSheet

在手机底部列出订单操作。点按项目时 `onselect` 收到项目 ID，宿主通过 `onclose` 将 `open` 设为 `false`。

![ActionSheet 示例截图](../images/ui-component-actionsheet.png)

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

在相关内容旁显示持续的信息或成功提示。使用 `variant='success'` 表示付款已收到，`dismissible` 允许用户关闭。

![Alert 示例截图](../images/ui-component-alert.png)

```svelte
<script lang='ts'>
  import { Alert } from '@h-ai/ui'
</script>

<Alert variant='success' title='Payment received' dismissible>Order #42 is ready to be packed.</Alert>
```

<a id="component-confirm"></a>

#### Confirm

危险操作前请用户确认。回调返回 `false` 时保留弹窗，用户可重试，成功后关闭。

![Confirm 示例截图](../images/ui-component-confirm.png)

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

在「固定底栏」里缩短窗口并滚动正文，底部操作始终可见。`safeArea` 默认开启。

在列表旁显示订单详情。绑定 `open` 控制显隐，`position='right'` 从右侧打开。

![Drawer 示例截图](../images/ui-component-drawer.png)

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

`items[].suffix` 在菜单项右侧显示数量等辅助文字。导出时分别计算当前筛选内的总数和已选数。

将次要操作放在下拉菜单中，打开后选择某项，`onselect` 会接收对应的 `key`。

![Dropdown 示例截图](../images/ui-component-dropdown.png)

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

在应用布局挂载一次，显示 `ui.messageBox.confirm` 创建的弹框。等待返回的布尔值即可区分确认和取消。

![MessageBoxContainer 示例截图](../images/ui-component-messageboxcontainer.png)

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

在自定义容器中渲染单条命令式弹框。先用 `ui.messageBox.alert` 创建条目，再将队列中的 `item` 交给组件。

![MessageBoxDialog 示例截图](../images/ui-component-messageboxdialog.png)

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

为 `ui.message` 提供全局显示位置。在应用布局挂载一次后，可从订单操作发送短消息。

![MessageContainer 示例截图](../images/ui-component-messagecontainer.png)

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

在当前页面上方打开详情弹窗。通过 `bind:open` 同步显隐状态，关闭按钮会将绑定值改为 `false`。

![Modal 示例截图](../images/ui-component-modal.png)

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

使用 `align` 的 `start`、`center` 或 `end` 指定对齐边，`panelClass` 控制宽度与内边距。启用 `nativeTrigger` 时只向 `triggerContent` 传文字或图标，用 `triggerClass` 设置按钮样式，用 `ariaLabel` 命名面板。可在其中组合 `Tabs` 和搜索框，Esc 关闭并恢复焦点。

在触发按钮旁显示一小块相关说明。点击按钮打开，按 Escape 关闭并返回触发位置。

![Popover 示例截图](../images/ui-component-popover.png)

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

在应用入口挂载一个容器，默认在右下角显示。示例的按钮和消息从上层接收已翻译文案。切换位置只用于组件演示，业务操作沿用同一位置。

在根布局挂载一次，按队列显示 `ui.toast` 发出的浮动提示。确认保存完成后触发成功消息，提示不会占用正文布局。

![ToastContainer 示例截图](../images/ui-component-toastcontainer.png)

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

给按钮添加简短辅助说明，鼠标悬停或键盘聚焦时出现。为滚动区域中的按钮设置 `portal` 可避免裁剪。

![Tooltip 示例截图](../images/ui-component-tooltip.png)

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

### 列表、导航和状态

[Accordion](#component-accordion) · [Breadcrumb](#component-breadcrumb) · [Card](#component-card) · [DataTable](#component-datatable) · [Empty](#component-empty) · [FilterBar](#component-filterbar) · [JsonViewer](#component-jsonviewer) · [PageHeader](#component-pageheader) · [Pagination](#component-pagination) · [Result](#component-result) · [Skeleton](#component-skeleton) · [Steps](#component-steps) · [TableToolbar](#component-tabletoolbar) · [Tabs](#component-tabs) · [Timeline](#component-timeline) · [MasterDetail](#component-masterdetail) · [TreeView](#component-treeview) · [LogViewer](#component-logviewer)

<a id="component-accordion"></a>

#### Accordion

把运输和退货说明放在可展开的条目中，点击条目标题后，绑定的 `value` 写回展开项的 ID。

![Accordion 示例截图](../images/ui-component-accordion.png)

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

用有序路径显示当前订单的位置。带 `href` 的前级可跳转，末项仅显示当前页。

![Breadcrumb 示例截图](../images/ui-component-breadcrumb.png)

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

把订单信息集中显示在一张卡片中，`title` 提供标题，主体和底部片段分别呈现摘要和详情入口。

![Card 示例截图](../images/ui-component-card.png)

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

把记录按列呈现。使用唯一的 `id` 标识行，点击可排序表头即可重排已传入的数据。

![DataTable 示例截图](../images/ui-component-datatable.png)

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

连续点击两次 Customer 表头切换到降序。点击表头右侧的「列设置」，在按钮旁的浮层中取消勾选 Order，把 Status 上移一位。每次调整都会立即生效。点击浮层外、再次点击「列设置」或按 Esc 即可收起。

刷新后表格依次显示 Status、Customer，第一行是 Delivered、Katherine Johnson。至少保留一个数据列，操作列始终固定在右侧。「恢复默认列」会还原列顺序并显示全部列，保留当前排序。

![列设置中隐藏 Order，Status 已移到 Customer 前面](../images/ui-component-datatable-columns.png)

展开「主从表」的成员，子表可以独立排序、翻页和处理任务，主行同步显示完成进度。「跨页全选」勾满本页后选择全部六条，工时合计从 18 变成 84。「列统计」演示五种统计方法。「一万条记录」可在表头调整行距，在底部修改每页条数。

![主表与可独立操作的任务子表](../images/ui-table-details.png)

<a id="component-empty"></a>

#### Empty

在订单查询没有结果时显示明确的空状态。用 `action` 片段提供创建首个订单的入口。

![Empty 示例截图](../images/ui-component-empty.png)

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

`filterSummary` 展示已提交条件或来源，`resultCount` 展示匹配总数。清除来源时只撤销来源条件，搜索草稿仍等用户提交。

把搜索常驻在工具栏，低频条件放进可折叠区。状态有值时 `activeCount` 为 1，点击重置清空状态。

![FilterBar 示例截图](../images/ui-component-filterbar.png)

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

将结构化数据展示为可展开的树。将初始深度设为 2 可直接看到订单明细，复制按钮可复制完整 JSON。

![JsonViewer 示例截图](../images/ui-component-jsonviewer.png)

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

用一行标题、说明和相关操作组织列表页，把创建订单入口放入 `actions` 片段。

![PageHeader 示例截图](../images/ui-component-pageheader.png)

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

用总记录数和每页容量计算页码。点击下一页或输入页码后，`page` 更新为从 1 开始的目标页，供宿主请求相应的数据。

![Pagination 示例截图](../images/ui-component-pagination.png)

```svelte
<script lang='ts'>
  import { Pagination } from '@h-ai/ui'

  let page = $state(2)
</script>

<Pagination bind:page total={42} pageSize={10} showJumper />
```

<a id="component-result"></a>

#### Result

明确告诉用户提交成功并显示下一步。用 `status='success'` 显示成功图标，并通过 `actions` 片段提供返回链接。

![Result 示例截图](../images/ui-component-result.png)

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

请求订单摘要时用骨架预留标题和正文空间，数据到达后由宿主替换为实际内容。

![Skeleton 示例截图](../images/ui-component-skeleton.png)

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

`current` 表示执行位置，`selected` 表示正在查看的步骤，索引从 0 开始。可为单项设置 `status`（`completed`、`current`、`pending`、`failed`、`skipped`）、`description` 和 `disabled`。启用 `clickable` 后用回车或空格触发 `onchange`，页面保存查看位置和表单草稿。

呈现结账流程的进度。示例的 `current=1` 表示第二步，点击其他步骤时，`onchange` 回传从 0 开始的下标。

![Steps 示例截图](../images/ui-component-steps.png)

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

在「多选筛选」中选 `ldap` 和 `gitlab`，查询后共 3 条。翻页仍保留这两个条件。切换到「自定义筛选」可以用按钮切换服务类型。

点击下一页，在筛选里选择 `postgresql`，输入 `reports` 并按 Enter。结果回到第一页，显示 `reports` 和 `reports-backup`。重置后恢复全部五条演示记录。

这里只用虚构 ID 演示交互。修改 `searchValue` 或 `filterValues` 是草稿，`onsearch` 提交后更新 `resultCount`。生产环境将条件传给 [credential.list](../function/credential.md#list)，直接显示当页 `items`。`filterSummary` 可展示已提交条件，跨页已选数由 `selectedCount` 提供。批量操作放入 `batchActions`，通过 `onclearselection` 清空选择。提交前由宿主检查权限、状态和范围。

![TableToolbar 示例截图](../images/ui-component-tabletoolbar.png)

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
  const columns = [{ key: 'id', label: '凭证 ID' }, { key: 'service', label: '服务类型' }]
  const filterFields = [{
    id: 'service', type: 'select', filterMultiple: true, label: '服务类型',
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

<TableToolbar bind:searchValue bind:filterValues {filterFields} searchPlaceholder='搜索凭证 ID'
              resultCount={results.length} onsearch={submit} onclearfilters={reset} />
<DataTable {columns} keyField='id' data={results.slice((page - 1) * pageSize, page * pageSize)} density='compact' />
<Pagination {page} {pageSize} total={results.length} size='xs' showTotal={false} onchange={next => page = next} />
```

<a id="component-tabs"></a>

#### Tabs

把订单详情和运输信息分成页签。选择页签后 `active` 更新，内容片段据此显示相应区域。

![Tabs 示例截图](../images/ui-component-tabs.png)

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

按发生顺序展示订单节点，`completed` 标出已发生的进度，未完成节点可用说明交代下一步。

![Timeline 示例截图](../images/ui-component-timeline.png)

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

用 `active` 表示当前记录仍在结果中。容器宽度小于 680 px 时一次显示一栏，返回时触发 `onback`。固定容器高度可让两栏分别滚动。筛选后当前记录消失时清空其键，详情会卸载，列表保持挂载。分栏时可用 `handlePosition` 调整手柄位置，`resizable={false}` 禁止手动调宽。

![MasterDetail 主从分栏](../images/ui-component-masterdetail.png)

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

用 `TreeNode.icon` 指定图标类名或接收选中、展开状态的 Svelte 片段。点击图标或名称选择节点，点击箭头展开或收起。方向键移动，回车或空格选择。搜索名称和说明，清空后恢复展开状态。每个 `id` 在全树唯一，`item` 可自定义节点正文。

![TreeView 层级目录](../images/ui-component-treeview.png)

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

按时间顺序追加 `LogEntry`。`level` 取空串、`info`、`warning` 或 `error`。向上滚动会暂停跟随。定位最近错误时仅在有必要时清除过滤。`state` 支持 `pending`、`waiting`、`ready`、`failed`，失败时保留已有日志并可提供 `onretry`。正文按纯文本显示。宿主负责订阅、脱敏和保留条数。

![LogViewer 结构化日志](../images/ui-component-logviewer.png)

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

### 移动端操作

[AppBar](#component-appbar) · [BottomNav](#component-bottomnav) · [InfiniteScroll](#component-infinitescroll) · [PullRefresh](#component-pullrefresh) · [SafeArea](#component-safearea) · [SwipeCell](#component-swipecell)

<a id="component-appbar"></a>

#### AppBar

在手机页面顶部展示标题和返回入口。使用 `leading` 放入返回链接，设置 `fixed={false}` 可让栏位跟随正常布局。

![AppBar 示例截图](../images/ui-component-appbar.png)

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

为手机页面提供固定底部导航，通过 `active` 显示当前栏目，`onchange` 回传所选项目的 ID 供宿主切换。

![BottomNav 示例截图](../images/ui-component-bottomnav.png)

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

当页面或列表滚动接近列表末尾时加载下一页。示例从内存追加一条记录并将 `hasMore` 设为 `false`，显示已加载全部订单。

![InfiniteScroll 示例截图](../images/ui-component-infinitescroll.png)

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

用户下拉到阈值并松开时，组件执行异步 `onrefresh`。示例替换内存中的订单列表，组件会在刷新完成后收起指示器。

![PullRefresh 示例截图](../images/ui-component-pullrefresh.png)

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

为手机刘海和底部手势区预留内边距。引入移动样式后，`position='all'` 应用设备四侧的安全区；截图以仿真的安全区展示效果。

![SafeArea 示例截图](../images/ui-component-safearea.png)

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

在触屏设备上向左滑动订单行可以展开右侧操作。点按归档后，`onaction` 收到 `archive`，组件收回操作区。

![SwipeCell 示例截图](../images/ui-component-swipecell.png)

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

### 主题、语言和工作区布局

[LanguageSwitch](#component-languageswitch) · [SettingsLayout](#component-settingslayout) · [SettingsModal](#component-settingsmodal) · [ThemeColorPicker](#component-themecolorpicker) · [ThemeSelector](#component-themeselector) · [ThemeToggle](#component-themetoggle) · [WorkspaceLayout](#component-workspacelayout) · [WorkspaceSidebar](#component-workspacesidebar) · [WorkspaceLink](#component-workspacelink)

<a id="component-languageswitch"></a>

#### LanguageSwitch

在顶栏显示应用语言选项。宿主提供 `locale` 并在 `setLocale` 中应用选择结果，例如更新应用的语言状态。

![LanguageSwitch 示例截图](../images/ui-component-languageswitch.png)

```svelte
<LanguageSwitch currentLanguage={locale} onchange={setLocale} />
```

<a id="component-settingslayout"></a>

#### SettingsLayout

给设置页加标题、栏目导航和正文。把宿主的 `sections` 传给导航，`setSection` 更新 `activeSection` 后在正文展示对应设置。分栏时可用 `handlePosition` 调整手柄位置，`resizable={false}` 禁止手动调宽。

![SettingsLayout 示例截图](../images/ui-component-settingslayout.png)

```svelte
<SettingsLayout title='Workspace settings' {sections} active={activeSection}
  onselect={setSection}>
  <p>{activeSection === 'profile' ? 'Edit your profile.' : 'Manage notifications.'}</p>
</SettingsLayout>
```

<a id="component-settingsmodal"></a>

#### SettingsModal

用弹窗集中呈现语言和主题设置。绑定宿主管理的 `settingsOpen`，并通过 `setLocale` 和 `setTheme` 应用选择结果。

![SettingsModal 示例截图](../images/ui-component-settingsmodal.png)

```svelte
<SettingsModal bind:open={settingsOpen} currentLanguage={locale} currentTheme={theme}
  themes={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
  onlanguagechange={setLocale} onthemechange={setTheme} />
```

<a id="component-themecolorpicker"></a>

#### ThemeColorPicker

让用户选择预设色或自定义颜色。`accent` 保存当前 Hex 值，`setAccent` 收到规范化后的颜色后由宿主应用。

![ThemeColorPicker 示例截图](../images/ui-component-themecolorpicker.png)

```svelte
<ThemeColorPicker value={accent} onchange={setAccent} />
```

<a id="component-themeselector"></a>

#### ThemeSelector

让用户从指定的内置主题中选择并查看色板预览。宿主通过 `theme` 提供当前主题，在 `setTheme` 中应用选择结果。

![ThemeSelector 示例截图](../images/ui-component-themeselector.png)

```svelte
<ThemeSelector currentTheme={theme} themeIds={['light', 'dark', 'corporate']}
  showPreview onchange={setTheme} />
```

<a id="component-themetoggle"></a>

#### ThemeToggle

在工具栏中切换浅色和深色。组件依据宿主传入的 `theme` 显示下一步操作，`setTheme` 应用所选主题。

![ThemeToggle 示例截图](../images/ui-component-themetoggle.png)

```svelte
<ThemeToggle currentTheme={theme} lightTheme='light' darkTheme='dark' onchange={setTheme} />
```

<a id="component-pagelayout"></a>

#### PageLayout

通过 header、children 和 footer 替换页面各区。mobile 启用移动端外壳和滚动区。

```svelte
<script lang='ts'>
  import { PageLayout } from '@h-ai/ui'
</script>

<PageLayout>
  {#snippet header()}<header>工作区</header>{/snippet}
  <section>Hai</section>
  {#snippet footer()}<footer>帮助</footer>{/snippet}
</PageLayout>
```

<a id="component-splitpane"></a>

#### SplitPane

拖动分隔条或用左右键调整宽度，双击恢复。两栏可分别收起，再次展开时保留内容。用 `handlePosition` 选择 `top`、`center`（默认）、`bottom` 或 `hidden`。隐藏手柄时仍能调宽，已收起的栏保留一个恢复箭头。`resizable` 默认为 `true`，设为 `false` 后停止拖动调宽、键盘调宽和双击复位，仍可收起两栏中的任意一栏，窄屏布局不变。

![SplitPane 示例截图](../images/ui-component-splitpane.png)

```svelte
<script lang='ts'>
  import { SplitPane } from '@h-ai/ui'

  let width = $state(240)
  let collapsed = $state<'none' | 'first' | 'second'>('none')
</script>

<SplitPane bind:width bind:collapsed handlePosition='top' minFirst={180} minSecond={320} breakpoint={680}>
  {#snippet first()}<aside>导航</aside>{/snippet}
  <section>工作区</section>
</SplitPane>
```

<a id="component-workspacelayout"></a>

#### WorkspaceLayout

在高度受限的容器中给工作区提供固定的标题和操作栏，以及独立滚动的正文。用 `actions` 和 `footer` 片段放置页面操作与状态。

![WorkspaceLayout 示例截图](../images/ui-component-workspacelayout.png)

```svelte
<WorkspaceLayout title='Inventory'>
  {#snippet actions()}<button type='button'>Export</button>{/snippet}
  <p>Review stock totals by warehouse.</p>
  {#snippet footer()}Last updated today{/snippet}
</WorkspaceLayout>
```

<a id="component-workspacesidebar"></a>

#### WorkspaceNavigation

按可用空间切换二级导航。选 3、8、16 项体验顶栏、侧栏和分组搜索。勾选任务后缩窄窗口，从抽屉切换项目，再回来检查进度。

![WorkspaceNavigation · 分组搜索](../images/ui-component-workspacenavigation.png)

```svelte
<script lang="ts">
  import { WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'

  const items = [
    { label: '订单', href: '/orders' },
    { label: '退货', href: '/returns' },
  ]
</script>

<WorkspaceNavigation label="交易" {items} current="/orders" mode="auto">
  {#snippet children(navigation)}
    <WorkspaceLayout title="订单" {navigation}>订单</WorkspaceLayout>
  {/snippet}
</WorkspaceNavigation>
```

#### WorkspaceSidebar

把一级菜单放进 `WorkspaceSidebar`。品牌与底部操作固定，较长的菜单独立滚动。用 `aria-current="page"` 标记当前页面，分组可用 `aria-current="true"`。

![WorkspaceSidebar 示例截图](../images/ui-component-workspacesidebar.png)

```svelte
<div class="h-64 w-56">
  <WorkspaceSidebar>
    {#snippet header()}工作区{/snippet}
    <nav aria-label="工作区" class="space-y-1 p-3">
      <a href="/orders" aria-current="page">订单</a>
      <a href="/inventory">库存</a>
    </nav>
  </WorkspaceSidebar>
</div>
```

<a id="component-workspacelink"></a>

#### WorkspaceLink

用 `WorkspaceLink` 把用户带到已有页面。传入由应用解析的 `href`、本地化 `label` 和可选的 `description`、`icon`。宽屏用 `layout="tile"` 将图标放在文字上方，窄屏自动横排。

![WorkspaceLink 示例截图](../images/ui-component-workspacelink.png)

```svelte
<WorkspaceLink href="/orders" label="订单" description="查阅客户订单" layout="tile">
  {#snippet icon()}<span class="icon-[tabler--receipt] size-6"></span>{/snippet}
</WorkspaceLink>
```

<a id="components-auth"></a>

### 认证和权限交互

[AuthPanel](#component-authpanel) · [AuthShell](#component-authshell) · [ChangePasswordForm](#component-changepasswordform) · [ForgotPasswordForm](#component-forgotpasswordform) · [LoginForm](#component-loginform) · [PasswordInput](#component-passwordinput) · [PermGuard](#component-permguard) · [ReauthenticationDialog](#component-reauthenticationdialog) · [RegisterForm](#component-registerform) · [ResetPasswordForm](#component-resetpasswordform) · [SensitiveOperationsForm](#component-sensitiveoperationsform) · [SessionRecoveryDialog](#component-sessionrecoverydialog) · [UserProfile](#component-userprofile)

<a id="component-authpanel"></a>

#### AuthPanel

按 IAM 公开配置切换登录、注册和密码恢复，`publicConfig` 来自公开配置接口，`actions` 由 Kit 或 API client 创建。

在[交互示例](https://framework.hai-infra.com/ui/auth-panel/)选择「企业账号」，将目录从「员工目录」切换为「合作方目录」。输入 `alex` 和任意虚构密码，提交后会出现同名账号确认。取消会清空输入并返回登录页。再次提交并确认绑定，可在操作记录看到 `bindExternal`，随后是 `onauthenticated`。演示只使用本地数据，请勿输入真实密码。

![AuthPanel 示例截图](../images/ui-component-authpanel.png)

```svelte
<AuthPanel config={publicConfig} {actions} initialMode='login' />
```

<a id="component-authshell"></a>

#### AuthShell

用品牌分栏或居中卡片包裹认证表单，示例中的 `submitLogin` 是宿主提供的登录提交回调。分栏时可用 `handlePosition` 调整手柄位置，`resizable={false}` 禁止手动调宽。分栏默认隐藏手柄。要像布局示例一样显示收起按钮，显式设置 `handlePosition='center'`。只有品牌标题和文字时显示卡片。要显示分栏，提供品牌、插图、说明或亮点插槽，也可以像下面这样传入宿主提供的插图地址。

![AuthShell 示例截图](../images/ui-component-authshell.png)

```svelte
<AuthShell variant='split' illustrationUrl='/images/welcome.webp' handlePosition='center' brandTitle='Atlas' title='Sign in'>
  <LoginForm onsubmit={submitLogin} />
</AuthShell>
```

<a id="component-changepasswordform"></a>

#### ChangePasswordForm

收集旧密码、新密码及确认值，由宿主的 `changePassword` 校验并保存变更。

![ChangePasswordForm 示例截图](../images/ui-component-changepasswordform.png)

```svelte
<ChangePasswordForm requireOldPassword minPasswordLength={12}
  onsubmit={changePassword} />
```

<a id="component-forgotpasswordform"></a>

#### ForgotPasswordForm

收集邮箱或手机号并交给宿主的 `requestReset` 发送找回请求。

![ForgotPasswordForm 示例截图](../images/ui-component-forgotpasswordform.png)

```svelte
<ForgotPasswordForm mode='email' showTitle onsubmit={requestReset} />
```

<a id="component-loginform"></a>

#### LoginForm

按 `methods` 显示可用的登录字段并把输入交给宿主的 `submitLogin`，启用验证码时还需提供发送回调。

![LoginForm 示例截图](../images/ui-component-loginform.png)

```svelte
<LoginForm methods={['password']} onsubmit={submitLogin} />
```

<a id="component-passwordinput"></a>

#### PasswordInput

录入密码并可切换显隐或查看强度，`password` 是宿主用 `$state` 创建的绑定值。

![PasswordInput 示例截图](../images/ui-component-passwordinput.png)

```svelte
<PasswordInput bind:value={password} autocomplete='new-password'
  showToggle showStrength minLength={12} />
```

<a id="component-permguard"></a>

#### PermGuard

根据布局通过 `ui.setPermissionContext` 提供的权限渲染内容或 `fallback`，服务端仍负责授权。

![PermGuard 示例截图](../images/ui-component-permguard.png)

```svelte
<PermGuard permission='reports:read'>
  {#snippet fallback()}<p>Report access is required.</p>{/snippet}
  <p>Quarterly report is available.</p>
</PermGuard>
```

<a id="component-reauthenticationdialog"></a>

#### ReauthenticationDialog

敏感操作前从宿主的 `open` 状态打开对话框收集当前密码，`verifyPassword` 和 `closeDialog` 分别执行服务端再鉴别和关闭。

![ReauthenticationDialog 示例截图](../images/ui-component-reauthenticationdialog.png)

```svelte
<ReauthenticationDialog {open} onsubmit={verifyPassword} onclose={closeDialog} />
```

<a id="component-registerform"></a>

#### RegisterForm

按 `fields` 收集注册信息并校验确认密码，宿主的 `submitRegistration` 负责把数据交给注册接口。

![RegisterForm 示例截图](../images/ui-component-registerform.png)

```svelte
<RegisterForm fields={['username', 'email', 'password']}
  requireConfirmPassword onsubmit={submitRegistration} />
```

<a id="component-resetpasswordform"></a>

#### ResetPasswordForm

收集新密码和确认值，可显示验证码输入，由宿主的 `confirmReset` 核验令牌或验证码后重置密码。

![ResetPasswordForm 示例截图](../images/ui-component-resetpasswordform.png)

```svelte
<ResetPasswordForm showCode minPasswordLength={12} onsubmit={confirmReset} />
```

<a id="component-sensitiveoperationsform"></a>

#### SensitiveOperationsForm

每行编辑一个敏感操作标识，保存时将去重后的列表交给宿主的 `savePolicy`，成功才调用 `closeEditor`。

![SensitiveOperationsForm 示例截图](../images/ui-component-sensitiveoperationsform.png)

```svelte
<SensitiveOperationsForm operations={['reports.publish', 'reports.delete']}
  onsubmit={savePolicy} ondone={closeEditor} />
```

<a id="component-sessionrecoverydialog"></a>

#### SessionRecoveryDialog

会话失效时在当前页要求原账号重新登录，`recovery` 由 `ui.createSessionRecovery()` 创建并配置当前用户，`actions` 来自宿主认证客户端。

![SessionRecoveryDialog 示例截图](../images/ui-component-sessionrecoverydialog.png)

```svelte
<SessionRecoveryDialog {recovery} {actions} />
```

<a id="component-userprofile"></a>

#### UserProfile

展示或编辑个人资料，`account` 来自宿主查询，`saveProfile` 返回 `true` 才退出编辑。

![UserProfile 示例截图](../images/ui-component-userprofile.png)

```svelte
<UserProfile user={account} editable fields={['displayName', 'email', 'bio']}
  onsubmit={saveProfile} />
```

<a id="components-files"></a>

### 文件和加密结果

[AvatarUpload](#component-avatarupload) · [FileList](#component-filelist) · [FileUpload](#component-fileupload) · [ImageUpload](#component-imageupload) · [EncryptedInput](#component-encryptedinput) · [HashDisplay](#component-hashdisplay) · [SignatureDisplay](#component-signaturedisplay)

<a id="component-avatarupload"></a>

#### AvatarUpload

选择头像并显示预览，`avatarUrl` 是宿主绑定的 URL，`uploadAvatar` 接收文件并返回保存后的 `{ url }`。

![AvatarUpload 示例截图](../images/ui-component-avatarupload.png)

```svelte
<AvatarUpload bind:value={avatarUrl} fallback='AR' size='lg'
  uploadHandler={uploadAvatar} />
```

<a id="component-filelist"></a>

#### FileList

展示宿主提供的文件清单和预览操作，示例 URL 应指向已授权且可读取的 PDF 文件。

![FileList 示例截图](../images/ui-component-filelist.png)

```svelte
<FileList files={[{
  id: 'q3', name: 'Q3 report.pdf', size: 48200,
  type: 'application/pdf', url: '/reports/q3.pdf',
}]} showDownload={false} showDelete={false} />
```

<a id="component-fileupload"></a>

#### FileUpload

按文件类型、尺寸与数量选择文件，示例的 `uploadReport` 是接收文件和取消信号并返回上传结果的宿主处理器。

![FileUpload 示例截图](../images/ui-component-fileupload.png)

```svelte
<FileUpload accept='.csv' multiple maxFiles={3} maxSize={1048576}
  uploadHandler={uploadReport} />
```

<a id="component-imageupload"></a>

#### ImageUpload

选择并预览图片，`coverUrl` 是宿主绑定的 URL，`uploadCover` 返回的 `{ url }` 用于替换本地预览。

![ImageUpload 示例截图](../images/ui-component-imageupload.png)

```svelte
<ImageUpload bind:value={coverUrl} accept='image/*' aspectRatio='16 / 9'
  width='320px' uploadHandler={uploadCover} />
```

<a id="component-encryptedinput"></a>

#### EncryptedInput

录入敏感文本，宿主注入的 `encrypt` 返回密文，`ciphertext` 和 `text` 都是宿主绑定状态。

![EncryptedInput 示例截图](../images/ui-component-encryptedinput.png)

```svelte
<EncryptedInput algorithm='SM4' bind:value={text}
  bind:encryptedValue={ciphertext} onencrypt={encrypt} showEncrypted />
```

<a id="component-hashdisplay"></a>

#### HashDisplay

展示可复制的 SM3 摘要，`digest` 是宿主已经计算好的值。

![HashDisplay 示例截图](../images/ui-component-hashdisplay.png)

```svelte
<HashDisplay value={digest} algorithm='SM3' label='Report checksum'
  copyable truncate truncateLength={24} />
```

<a id="component-signaturedisplay"></a>

#### SignatureDisplay

展示签名、公钥和验签状态，`signature` 与 `verified` 由宿主的签名及验证流程提供。

![SignatureDisplay 示例截图](../images/ui-component-signaturedisplay.png)

```svelte
<SignatureDisplay {signature} {verified} algorithm='SM2' copyable />
```

<a id="components-business"></a>

### CRUD、图表和错误页

[CrudDeleteConfirm](#component-cruddeleteconfirm) · [CrudDetailPanel](#component-cruddetailpanel) · [CrudEditPanel](#component-crudeditpanel) · [CrudFilterBar](#component-crudfilterbar) · [CrudPage](#component-crudpage) · [Chart](#component-chart) · [DashboardGrid](#component-dashboardgrid) · [MetricCard](#component-metriccard) · [ReportCard](#component-reportcard) · [ErrorPage](#component-errorpage)

<a id="component-cruddeleteconfirm"></a>

#### CrudDeleteConfirm

在删除前确认目标，宿主的 `removeRecord` 执行删除并可返回 `false` 保留弹窗，`open` 是宿主绑定状态。

![CrudDeleteConfirm 示例截图](../images/ui-component-cruddeleteconfirm.png)

```svelte
<CrudDeleteConfirm bind:open title='Delete draft?'
  message='This permanently deletes the draft.' onconfirm={removeRecord} />
```

<a id="component-cruddetailpanel"></a>

#### CrudDetailPanel

按字段定义只读展示一条记录，`report` 和 `detailFields` 来自当前选中的数据及资源定义。

![CrudDetailPanel 示例截图](../images/ui-component-cruddetailpanel.png)

```svelte
<CrudDetailPanel open variant='modal' title='Report details'
  item={report} fields={detailFields} />
```

<a id="component-crudeditpanel"></a>

#### CrudEditPanel

在「账号规则」里输入短用户名、不完整的邮箱和短密码，移出输入框即可查看每项的要求。修改正确后，错误会恢复为填写说明。示例只使用本地数据。

![CrudEditPanel 示例截图](../images/ui-component-crudeditpanel.png)

用 `hint` 提前说明格式，`validation.message` 解释字段规则。需要关联字段时，`validation.validate(value, values)` 可读取当前草稿，返回具体错误文字或 `undefined`。设置 `form={{ errorDisplay: "inline", passwordPolicy: iamPublicConfig.password }}` 后，失焦或提交会显示当前密码策略的要求。单独用 `CrudEditPanel` 时直接传 `errorDisplay` 和 `passwordPolicy`。服务端仍须校验提交值。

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

在「自定义筛选」里可同时选多个状态，姓名仍使用默认输入框。重置一次清空全部条件。

汇总搜索词和筛选草稿，提交时由宿主的 `runQuery` 读取搜索参数及绑定的 `filters` 状态查询。

![CrudFilterBar 示例截图](../images/ui-component-crudfilterbar.png)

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

选择「快捷筛选与名片」。`responsiveCards` 从列表字段生成名片，`tableCell` 将状态显示成徽标。用 `quickFilter` 筛选后切换视图，核对同一成员的详情、编辑和删除确认。需要重排整张名片时再提供 `card`。选择「自选名片字段」，表格显示姓名、邮箱、状态、创建时间和更新时间，`cardFields` 让名片只显示前三项。

![CrudPage 快捷筛选与名片](../images/ui-crud-responsive.png)

[用 14 个字段生成 5 项名片](../design/layouts.md#cards)中可切换完整与精简布局，再查看同一成员的详情。

对照[自动名片的完整流程](../design/workflows.md#members)和[自定义成员目录](../design/layouts.md#work)。

展开筛选可同时选择多个状态，也可切换到自定义筛选。查询、重置和筛选开关靠右排列。切换到「时间列与操作提示」，用 Tab 聚焦首行的编辑按钮。

表格视图支持 `selection`、`bind:selectedKeys`、`isRowSelectable`、`onselectionchange` 和 `batchActions`。用 `showResultCount` 显示总数，用 `filterSummary` 提供查询上下文。切换筛选条件时由页面决定保留或清除选中键。

按 `ui.defineCrud` 创建的 `crud` 渲染列表与增删改面板，示例的 `controller` 由 `ui.createCrudController(crud)` 创建并负责查询和分页。

![CrudPage 示例截图](../images/ui-component-crudpage.png)

全页列表省去外围卡片。宽屏工作区左右各留 24px，新建与搜索靠左，查询、重置和筛选开关靠右。数据较少时分页紧跟最后一行。数据超出可用高度时表体独立滚动，表头与分页保持可见。默认多于一页显示跳页输入，多于两页显示首页和末页按钮。`pagination.showJumper` 和 `pagination.showFirstLast` 可分别覆盖默认值。

![CrudPage · 全页列表](../images/ui-crud-full.png)

在「弹窗新建与编辑」或「抽屉新建与编辑」中点新建或行内编辑按钮。两种面板使用相同的标题栏、字段间距和固定操作区。长表单滚动正文时仍可取消或保存，错误显示在对应字段下方。可通过 `form.variant` 选择 `modal` 或 `drawer`。

![CrudPage · 新建弹窗](../images/ui-crud-create-modal.png)

![CrudPage · 编辑抽屉](../images/ui-crud-edit-drawer.png)

`CrudPage` 中未指定宽度的 `date` 和 `datetime` 列按内容保持单行。单独用 `DataTable` 时可为列设置 `width: "max-content"`。窄屏可在表格内横向滚动。将鼠标移到首行编辑按钮，或按 Tab 聚焦，可查看完整提示。按 Esc 关闭。

![字段规则与时间列](../images/ui-crud-time.png)

```svelte
<CrudPage {crud} data={controller.data} nav={controller.nav}
  title={false} filtersExpanded showDelete={false}
  loading={controller.loading} loaded={controller.loaded}
  error={controller.error} onRetry={controller.reload} />
```

![按状态多选后查询](../images/ui-crud-filter.png)

`CrudPage`、`CrudFilterBar` 和 `TableToolbar` 共用 `filterControl`。按 `field.id` 替换个别控件，给实际输入设置 `controlId`。读取 `value` 和 `values`，用 `setValue` 更新当前字段或用 `setValues` 同时更新起止日期。只改草稿，查询时才提交。远程选项由应用加载。其他字段调用 `{@render defaultControl()}`。独立工具栏用 `bind:expanded`、`bind:filterValues` 和 `onsearch`。

![自定义筛选和页面操作](../images/ui-crud-custom.png)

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

用 `x` 和 `y` 将数据字段映射为坐标，`monthlyOrders` 是宿主准备的 `{ month, orders }` 记录数组。

![Chart 示例截图](../images/ui-component-chart.png)

```svelte
<Chart type='bar' title='Orders by month' data={monthlyOrders}
  x='month' y='orders' size='sm' />
```

<a id="component-dashboardgrid"></a>

#### DashboardGrid

把指标卡和报表卡排成响应式网格，`columns` 设定宽容器列数，窄容器自动收为一列。

![DashboardGrid 示例截图](../images/ui-component-dashboardgrid.png)

```svelte
<DashboardGrid label='Operations metrics' columns={3}>
  <MetricCard title='Orders' value={82} />
  <MetricCard title='Backlog' value={13} />
  <MetricCard title='On time' value='96%' />
</DashboardGrid>
```

<a id="component-metriccard"></a>

#### MetricCard

通过 `actions` 在标题旁放置真实链接或按钮，带上筛选范围和返回信息。加载时隐藏操作，卡片内图表仍可独立交互。

展示关键指标及趋势，`trend={12.8}` 显示为 `+12.8%`，趋势颜色由业务语义决定。

![MetricCard 示例截图](../images/ui-component-metriccard.png)

```svelte
<MetricCard title='Orders' value={82} trend={12.8}
  trendLabel='vs. last month' trendTone='success' />
```

<a id="component-reportcard"></a>

#### ReportCard

为图表提供标题和状态容器，示例的 `orderChart` 是宿主提供的图表 snippet。

![ReportCard 示例截图](../images/ui-component-reportcard.png)

```svelte
<ReportCard title='Order activity' description='First half of the year'>
  {@render orderChart()}
</ReportCard>
```

<a id="component-errorpage"></a>

#### ErrorPage

根据路由状态码显示错误页预设，并通过 `homeUrl` 提供恢复入口。

![ErrorPage 示例截图](../images/ui-component-errorpage.png)

```svelte
<ErrorPage status={404} homeUrl='/reports' showBack={false} />
```

<a id="components-workspaces"></a>

### AI 内容与工具工作台

[AiDocumentDownloadMenu](#component-aidocumentdownloadmenu) · [AiDocumentEditor](#component-aidocumenteditor) · [AiMindMapEditor](#component-aimindmapeditor) · [AiTableEditor](#component-aitableeditor) · [MarkdownRenderer](#component-markdownrenderer) · [ArtifactWorkspace](#component-artifactworkspace) · [CodeWorkspace](#component-codeworkspace) · [PrototypePreview](#component-prototypepreview) · [ToolWorkspace](#component-toolworkspace)

<a id="component-aidocumentdownloadmenu"></a>

#### AiDocumentDownloadMenu

将 Markdown 文档导出为 Word、PDF 或 Markdown。传入正文和标题，点开菜单即可选择格式。

![AiDocumentDownloadMenu 示例截图](../images/ui-component-aidocumentdownloadmenu.png)

```svelte
<AiDocumentDownloadMenu content={'# Weekly review'} title='Weekly review'
  showLabel showChevron iconOnly={false} />
```

<a id="component-aidocumenteditor"></a>

#### AiDocumentEditor

选择「可视化编辑」，在行首输入 `##` 和空格即可创建二级标题，输入 `**重点**` 即可加粗。「编辑表格」演示如何插表、编辑单元格和增删行列。`bind:content` 实时同步 Markdown 草稿。文档默认只读，保存由应用负责。

打开「斜杠命令」，在新行输入 `/表格` 后按 Enter。用 [工具栏与命令配置](../function/ui.md#editor-commands) 更换按钮或添加自定义命令。

输入 `/` 后前三项是表格、代码块和 Mermaid 图表。输入 `/代码` 或 `/图表`，按 Enter 后直接编辑源码。也可以在空白行连续输入三个反引号创建代码块。

在新行输入 `#`、`-`、`1.`、`>` 或 `---` 后按空格，分别创建标题、无序列表、有序列表、引用或分隔线。输入 `/图片` 插入图片，`/h1` 和 `/h3` 可筛选一级和三级标题。复制和下载位于同一操作栏。

![精简操作栏和斜杠命令](../images/ui-document-slash.png)

在「可视化编辑」中调节 `size`，比较按钮、表格和小地图。将较长的 Markdown 粘到内容框，拖动右侧小地图查看文档不同位置。

![文档小地图标出当前视口](../images/ui-document-minimap.png)

工具栏可复制或下载原文。`remoteImages={false}` 可阻止加载网络图片。根据[解析选项](../function/ui.md#markdown-parse-options)，单行 JSON 可缩进展示，长行可自动折行，原始代码保持不变。

![AiDocumentEditor 示例截图](../images/ui-component-aidocumenteditor.png)

在「代码与图表」中点「编辑源码」，把 Mermaid 的箭头从 `-->` 改成 `-.->`，预览会变为虚线。代码块可切换语言并复制。设置 `remoteImages={false}` 时只显示图源。

![编辑 Mermaid 并查看图表和代码高亮](../images/ui-document-blocks.png)

```svelte
<script lang="ts">
  import { AiDocumentEditor } from '@h-ai/ui'
  let markdown = $state('# 团队周报\n\n## 设计评审')
</script>

<AiDocumentEditor editable bind:content={markdown} sourceKind="document"
  showOutline showOutlineNumbering showToolbar remoteImages={false} />
```

<a id="component-aimindmapeditor"></a>

#### AiMindMapEditor

查看和编辑 `mind/v1` 脑图。把宿主校验后的 `mindMap` 和产物标识 `artifactId` 传入，节点变更会通过 `saveDraft` 交给宿主保存；更换标识会清理上个产物的编辑历史。

可选的顶层 `tags` 保存全图标签定义（`key`、`value`、`color`），节点的 `tags` 按 `key` 引用标签。可在工具栏管理标签，或给选中节点批量设置标签。在画布中用 Ctrl/Cmd + X、C、V 剪切、复制、粘贴分支，用 Ctrl/Cmd + D 在原位创建副本。移动保留节点 ID，复制会为整棵分支生成新 ID。

宿主保存时应保留顶层和节点两处的 `tags`。旧图无需补字段。自行调用 `ui.fromMindElixirData(snapshot, layout, previous)` 时传入上一次的 `mind/v1` 数据，才能按节点 ID 恢复标签。剪贴板仅在当前图内生效，粘贴时忽略已删除的标签。更换 `artifactKey` 或切到 `editable={false}` 会取消未提交的节点输入。若需先保存，请在切换前调用 `await editor.flushPendingChange()` 并等待宿主保存完成。

![AiMindMapEditor 示例截图](../images/ui-component-aimindmapeditor.png)

```svelte
<AiMindMapEditor data={mindMap} artifactKey={artifactId} title='Launch plan'
  onchange={({ data }) => saveDraft(data)} />
```

<a id="component-aitableeditor"></a>

#### AiTableEditor

编辑结构化表格并接收变更快照。`tableData` 由宿主提供，包含 `table_columns` 和 `table_rows`；单元格或行操作的 `nextData` 可交给宿主的 `saveDraft`。

![AiTableEditor 示例截图](../images/ui-component-aitableeditor.png)

```svelte
<AiTableEditor {tableData} title='Weekly orders' editable
  ontablechange={({ nextData }) => saveDraft(nextData)} />
```

<a id="component-markdownrenderer"></a>

#### MarkdownRenderer

在消息、评论或帮助页面中呈现 Markdown。此例把标题、加粗和列表渲染为只读内容。代码块按[解析选项](../function/ui.md#markdown-parse-options)展示：单行 JSON 展开缩进多行，长行折行。

![MarkdownRenderer 示例截图](../images/ui-component-markdownrenderer.png)

```svelte
<MarkdownRenderer content={'## Release notes\n\n**Ready to review**\n\n- CSV export\n- Search filters'} />
```

<a id="component-artifactworkspace"></a>

#### ArtifactWorkspace

在工作台中预览和编辑已选产物。宿主提供 `artifacts`、`readArtifact` 和 `saveArtifact`，保存时用 `baseVersion` 检测冲突并保留尚未保存的草稿。

![ArtifactWorkspace 示例截图](../images/ui-component-artifactworkspace.png)

```svelte
<ArtifactWorkspace {artifacts} onread={readArtifact} onsave={saveArtifact} />
```

<a id="component-codeworkspace"></a>

#### CodeWorkspace

在文件树中切换标签，搜索 `pageSize`，再用「批注定位」查看选区。通过 `theme` 和 `options` 调整编辑器配色、行号、小地图、面包屑与自动换行。

选中代码可复制或查找。右击可复制位置或跳行。选择「在工作区编辑 Markdown」，点击「查看文档」后输入 `/table` 并回车，再切回源码检查草稿。[菜单与编辑回调](../function/ui.md#code-menus)

![选中代码后就近复制或查找](../images/ui-code-selection.png)

![右击选区外的位置，保留原选区并提供复制位置等操作](../images/ui-code-context.png)

![在工作区编辑 README.md，复制和下载与格式按钮同栏](../images/ui-code-document.png)

在新行输入 `/图片`，填写图片地址和替代文字。工作区默认禁用远程图片，切回源码可检查保留的地址。

![在代码工作区用斜杠菜单插入图片、标题或列表](../images/ui-code-slash.png)

将 `CodeWorkspaceSearchHit` 传给 `target`，用 `node`、`ancestors`、`range` 从外部打开文件并定位。重复定位传入新对象，保持 `source` 稳定。首次传入 `target` 优先于 `initialFile`。版本不一致时跳过旧范围。`onlocationchange(file, range)` 回传活动文件和范围，取消选区时范围为 `null`。关闭全部标签时文件也为 `null`。

通过宿主的 `source` 浏览只读源码。实现 `listChildren` 和 `readFile` 加载目录与文件，并传入文件节点 `readme` 作为初始标签。

![CodeWorkspace 示例截图](../images/ui-component-codeworkspace.png)

```svelte
<CodeWorkspace {source} initialFile={readme} height='24rem' />
```

<a id="component-prototypepreview"></a>

#### PrototypePreview

只预览经过校验的布局、文本、按钮和输入框。页面由宿主选择，原型中的标签按纯文本显示。

```svelte
<PrototypePreview input={{
  version: 'ui/prototype/v1', catalog: 'hai-basic-1',
  pages: [{ id: 'home', root: 'title' }],
  nodes: [{ id: 'title', kind: 'text', text: '标题' }],
}} />
```

<a id="component-toolworkspace"></a>

#### ToolWorkspace

把宿主的 `tools` 目录显示为工具选择器和参数表单。`runTool` 接收所选工具、校验后的输入和本次提交的幂等键，返回供界面展示的运行回执。

![ToolWorkspace 示例截图](../images/ui-component-toolworkspace.png)

```svelte
<ToolWorkspace {tools} onrun={runTool} />
```

<a id="components-support"></a>

### 用户反馈和帮助

[FeedbackDetail](#component-feedbackdetail) · [FeedbackForm](#component-feedbackform) · [FeedbackList](#component-feedbacklist) · [FeedbackModal](#component-feedbackmodal) · [GuideHost](#component-guidehost) · [HelpCenter](#component-helpcenter)

<a id="component-feedbackdetail"></a>

#### FeedbackDetail

传入反馈 ID 和鉴权回调，查看对话、回复和附件。开启 `canProcess` 可处理状态或请求补充。

```svelte
<FeedbackDetail {id} {actions} />
```

<a id="component-feedbackform"></a>

#### FeedbackForm

在普通页面渲染正文、文件输入与提交按钮。调用方在 `onsubmit` 中发送本次输入。

```svelte
<FeedbackForm onsubmit={submitFeedback} />
```

<a id="component-feedbacklist"></a>

#### FeedbackList

传入本人的或管理端的 `actions.list` 回调，以及详情所需操作。可用 `initialId` 打开指定报告。

```svelte
<FeedbackList {actions} />
```

<a id="component-feedbackmodal"></a>

#### FeedbackModal

通过 `open` 打开首帖。登录后传入账号的 `captureKey`，让组件准备近期日志、操作回放、截图和录屏。使用 `onsubmit` 提交。 宿主通过 `getLimits` 回调读取服务端的 `GET /feedback/limits`。弹窗挂载后读取限额再开始缓冲，对话通过 `FeedbackViewActions.getLimits` 使用同一个读取函数。

```svelte
<FeedbackModal bind:open={open} captureKey={user.id} getLimits={getFeedbackLimits} onsubmit={submitFeedback} />
```

<a id="component-guidehost"></a>

#### GuideHost

「账号进度」用内存模拟用户资料。自动邀请前调用 `loadProgress`，完成、忽略、稍后提醒或重置后调用 `onProgressChange`。实际应用按 `scope` 与 `tourId` 隔离进度，切换账号时同步切换 `scope`。

挂载宿主用 `ui.createGuide` 创建的 `guide`，当 `autoStart` 的引导匹配当前用户时显示首次邀请，步骤使用与 `data-guide` 一致的目标名。

![GuideHost 示例截图](../images/ui-component-guidehost.png)

```svelte
<GuideHost {guide} locale='en-US' scope='atlas-user' autoStart='reports' />
<button type='button' data-guide='create-report'>New report</button>
```

<a id="component-helpcenter"></a>

#### HelpCenter

搜索和阅读应用提供的 Markdown 帮助文章，`articles` 由宿主定义，若文章关联导览可用 `onstart` 启动。

![HelpCenter 示例截图](../images/ui-component-helpcenter.png)

```svelte
<HelpCenter articles={[{
  id: 'reports', title: 'Create a report',
  content: 'Choose **New report** and enter a title.',
}]} selectedId='reports' locale='en-US' />
```

<a id="components-acp"></a>

### ACP 会话

<a id="component-acpcommandmenu"></a>

#### AcpCommandMenu

浏览和选择可用命令。

<a id="component-acpconfigoptions"></a>

#### AcpConfigOptions

切换会话配置项。

<a id="component-acpdiff"></a>

#### AcpDiff

对比文件修改前后的内容。

<a id="component-acpelicitation"></a>

#### AcpElicitation

在会话中补充结构化信息。

<a id="component-acppermission"></a>

#### AcpPermission

显示待确认的操作和可选授权范围。

<a id="component-acpplan"></a>

#### AcpPlan

按进度显示任务步骤。

<a id="component-acpsessionlist"></a>

#### AcpSessionList

从会话列表切换当前会话。

<a id="component-acpstopbutton"></a>

#### AcpStopButton

停止当前操作并显示等待状态。

<a id="component-acpterminal"></a>

#### AcpTerminal

展示终端输出。

<a id="component-acpthought"></a>

#### AcpThought

折叠或展开会话中的过程说明。

<a id="component-acptoolcard"></a>

#### AcpToolCard

展示工具执行状态和详情。
