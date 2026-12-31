# コンポーネント図鑑

<a id="components-primitives"></a>

### 基本コントロール

[Avatar](#component-avatar) · [Badge](#component-badge) · [BareButton](#component-barebutton) · [BareInput](#component-bareinput) · [Button](#component-button) · [Checkbox](#component-checkbox) · [IconButton](#component-iconbutton) · [Input](#component-input) · [Progress](#component-progress) · [Radio](#component-radio) · [Range](#component-range) · [Rating](#component-rating) · [Select](#component-select) · [Spinner](#component-spinner) · [Switch](#component-switch) · [Tag](#component-tag) · [Textarea](#component-textarea) · [ToggleCheckbox](#component-togglecheckbox) · [ToggleInput](#component-toggleinput) · [ToggleRadio](#component-toggleradio)

<a id="component-avatar"></a>

#### Avatar

ユーザーのアバターを表示します。画像には src と alt を渡し、name のみの場合はイニシャルを表示します。

![Avatar プレビュー](../images/ui-component-avatar.png)

```svelte
<script lang='ts'>
  import { Avatar } from '@h-ai/ui'
</script>

<Avatar name='Ada Lovelace' size='lg' />
```

<a id="component-badge"></a>

#### Badge

短い状態ラベルを表示します。variant で意味に合わせた色を選び、outline で枠線表示に切り替えます。

![Badge プレビュー](../images/ui-component-badge.png)

```svelte
<script lang='ts'>
  import { Badge } from '@h-ai/ui'
</script>

<Badge variant='success'>Published</Badge>
```

<a id="component-barebutton"></a>

#### BareButton

標準ボタンの操作を使い、見た目を class で指定します。type の既定値は button で、フォーム送信には submit を指定します。

ポップアップの起点には `ariaHasPopup` で内容の種類、`ariaExpanded` でホストが管理する開閉状態を指定します。型は Svelte 標準ボタンの ARIA 属性と共通です。未指定なら属性を生成せず、明示した `false` は保持します。ポップアップとフォーカスの管理はホストが行います。

![BareButton プレビュー](../images/ui-component-barebutton.png)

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

標準入力欄の見た目を自分で指定します。label を id に対応させ、bind:value で本文を読み取ります。

![BareInput プレビュー](../images/ui-component-bareinput.png)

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

操作を実行するボタンです。通常のクリックは onclick で扱い、フォーム送信には type=submit を指定します。loading で処理中を表示します。

![Button プレビュー](../images/ui-component-button.png)

```svelte
<script lang='ts'>
  import { Button } from '@h-ai/ui'

  let saved = $state(false)
</script>

<Button variant='primary' onclick={() => { saved = true }}>{saved ? 'Saved' : 'Save changes'}</Button>
```

<a id="component-checkbox"></a>

#### Checkbox

独立した選択状態を表示します。bind:checked で状態を保持し、部分的な選択には indeterminate を使います。

![Checkbox プレビュー](../images/ui-component-checkbox.png)

```svelte
<script lang='ts'>
  import { Checkbox } from '@h-ai/ui'

  let includeNotes = $state(true)
</script>

<Checkbox bind:checked={includeNotes} label='Include notes' />
```

<a id="component-iconbutton"></a>

#### IconButton

`ariaLabel` または `tooltip` で操作名を指定します。ホバー時やキーボードでフォーカスしたときはスクロール領域の外にもヒントが表示されます。Esc で閉じます。

![IconButton プレビュー](../images/ui-component-iconbutton.png)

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

1行の文字を入力します。value をバインドし、id と label を対応させます。type で標準の入力制約を指定できます。

![Input プレビュー](../images/ui-component-input.png)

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

作業の進捗を表示します。value は max に対する値で、showLabel を指定すると割合を表示します。

![Progress プレビュー](../images/ui-component-progress.png)

```svelte
<script lang='ts'>
  import { Progress } from '@h-ai/ui'
</script>

<Progress value={16} max={25} showLabel variant='primary' class='w-full' />
```

<a id="component-radio"></a>

#### Radio

一覧から1件を選択します。options に value と label を設定し、bind:value で選択値を取得します。

![Radio プレビュー](../images/ui-component-radio.png)

```svelte
<script lang='ts'>
  import { Radio } from '@h-ai/ui'

  let delivery = $state('standard')
</script>

<Radio name='delivery' options={[{ value: 'standard', label: 'Standard' }, { value: 'express', label: 'Express' }]} bind:value={delivery} />
```

<a id="component-range"></a>

#### Range

指定範囲の数値をスライダーで選びます。min、max、step と value を指定します。同名のブラウザー API と区別するため Range を明示的にインポートします。

![Range プレビュー](../images/ui-component-range.png)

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

星で評価を表示、入力します。value をバインドして選択値を受け取り、参照専用の表示には readonly を使います。

![Rating プレビュー](../images/ui-component-rating.png)

```svelte
<script lang='ts'>
  import { Rating } from '@h-ai/ui'

  let rating = $state(4)
</script>

<Rating bind:value={rating} max={5} />
```

<a id="component-select"></a>

#### Select

ドロップダウンから1件を選択します。options を渡し、filterable で文字入力による絞り込みを有効にします。矢印キーと Enter で選択できます。

![Select プレビュー](../images/ui-component-select.png)

```svelte
<script lang='ts'>
  import { Select } from '@h-ai/ui'

  let office = $state('ny')
</script>

<Select options={[{ value: 'ch' , label: 'Chicago' }, { value: 'ny', label: 'New York' }, { value: 'sf', label: 'San Francisco' }]} bind:value={office} filterable />
```

<a id="component-spinner"></a>

#### Spinner

処理中に動作インジケーターを表示します。近くのステータス領域に短い説明を置き、処理完了時に取り除きます。

![Spinner プレビュー](../images/ui-component-spinner.png)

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

すぐに反映する真偽値の設定を表示、変更します。bind:checked で現在値を保持します。

![Switch プレビュー](../images/ui-component-switch.png)

```svelte
<script lang='ts'>
  import { Switch } from '@h-ai/ui'

  let notifications = $state(true)
</script>

<Switch bind:checked={notifications} label='Desktop notifications' />
```

<a id="component-tag"></a>

#### Tag

カテゴリーや取り除ける絞り込み条件を表示します。closable で削除ボタンを表示し、onclose でホストの状態を更新します。

![Tag プレビュー](../images/ui-component-tag.png)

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

複数行の文を入力します。rows で初期行数を指定し、autoResize で内容に応じて高さを調整します。

![Textarea プレビュー](../images/ui-component-textarea.png)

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

独自レイアウトに標準チェックボックスを配置します。label を id に対応させ、checked をバインドします。

![ToggleCheckbox プレビュー](../images/ui-component-togglecheckbox.png)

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

独自の構造内で標準チェックボックスの状態を提供します。bind:checked を読み取り、周囲の表示を切り替えます。

![ToggleInput プレビュー](../images/ui-component-toggleinput.png)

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

独自レイアウトに標準ラジオ入力を配置します。同じグループでは name を共有し、それぞれにラベルを付けます。

![ToggleRadio プレビュー](../images/ui-component-toggleradio.png)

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

### フォーム・日付・スケジュール

[Calendar](#component-calendar) · [Combobox](#component-combobox) · [CronExpressionBuilder](#component-cronexpressionbuilder) · [DatePicker](#component-datepicker) · [Form](#component-form) · [FormField](#component-formfield) · [FormLayout](#component-formlayout) · [ScheduleInput](#component-scheduleinput) · [TagInput](#component-taginput)

<a id="component-calendar"></a>

#### Calendar

選択可能な月間カレンダーを表示し、`minValue` で最短の配送日を指定します。日付は `@internationalized/date` で作成し、選択すると `delivery` が更新されます。

![Calendar プレビュー](../images/ui-component-calendar.png)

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

複数選択で `maxVisibleTags={1}` を指定すると先頭の項目と残りの件数を表示します。`option(item, selected)` で候補を、`summary(items)` で選択内容の要約を変更できます。どちらの要約でも一括解除できます。

候補を検索して選択します。`multiple` を有効にすると、選択した配送業者の ID 配列が `carriers` に入ります。

![Combobox プレビュー](../images/ui-component-combobox.png)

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

入力欄でプリセットや周期を選ぶか、Cron 式を直接入力します。平日の 09:00 を選ぶと `expression` がすぐに更新されます。Esc でパネルを閉じ、入力欄に戻れます。

![CronExpressionBuilder プレビュー](../images/ui-component-cronexpressionbuilder.ja.png)

```svelte
<script lang='ts'>
  import { CronExpressionBuilder } from '@h-ai/ui'

  let expression = $state('0 9 * * 1-5')
  const presets = [
    { label: 'デザインレビュー', expression: '0 9 * * 1-5' },
    { label: 'リリース確認', expression: '0 18 * * 5' },
  ]
</script>

<CronExpressionBuilder bind:value={expression} presets={presets} />
```

<a id="component-datepicker"></a>

#### DatePicker

日付入力欄の余白や年月日の項目をクリックするとカレンダーが開き、右側のアイコンで開閉できます。年月日の項目をクリックすると、その項目にフォーカスが残り、キーボードで編集を続けられます。無効時は閉じたままです。Esc でカレンダーが閉じ、アイコンで開いた場合はアイコンにフォーカスが戻ります。

フォームで日付を選びます。`@internationalized/date` の日付値を使い、ポップアップカレンダーで日付を選ぶと `delivery` が更新されます。

![DatePicker プレビュー](../images/ui-component-datepicker.png)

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

フォームの入力欄をまとめ、`name` のある値を収集します。ブラウザーの検証を通過すると、`onsubmit` が名前を受け取ります。

![Form プレビュー](../images/ui-component-form.png)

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

インライン表示では入力欄の下に規則が表示され、修正後に説明が戻ります。

入力欄に関連付けられたラベルと補足を付けます。フィールドの `required` は必須マークを表示し、`Input` の `required` はブラウザーの検証を有効にします。

![FormField プレビュー](../images/ui-component-formfield.png)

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

広いコンテナーでは入力欄を 2 列に、狭いコンテナーでは 1 列に並べます。各フィールドはそれぞれの `name` で識別されます。

![FormLayout プレビュー](../images/ui-component-formlayout.png)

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

`modeLabels={{ datetime: '単発', cron: '繰り返し' }}` で表示ラベルのみ変更できます。`cronHint` は Cron の実行案内を置き換えます。実行済みレコードの編集では `allowPast` で過去の時刻を保持できます。新規作成や再有効化ではサーバー側で未来の時刻を検証してください。

タスクの実行日時を入力します。既定のタイムゾーンは北京時間で、将来の日時を選ぶとオフセット付きの分精度の文字列が得られ、`valid` が送信可否を示します。

この例では `allowCron` を有効にしています。Cron に切り替えて入力欄を押すと曜日や時刻を設定できます。Esc でパネルを閉じます。

![ScheduleInput プレビュー](../images/ui-component-scheduleinput.ja.png)

```svelte
<script lang='ts'>
  import { ScheduleInput } from '@h-ai/ui'

  const config = { kind: 'schedule', timezone: 'Asia/Shanghai', precision: 'minute', allowCron: true } as const
  let schedule = $state('0 9 * * 1-5')
  let valid = $state(false)
</script>

<ScheduleInput {config} name='dispatchAt' required bind:value={schedule} bind:valid />
<p class='mt-2 text-sm'>{valid ? schedule : '将来の時刻または有効な Cron 式を入力してください'}</p>
```

<a id="component-taginput"></a>

#### TagInput

注文のタグを編集します。入力して Enter を押すと追加し、タグの削除ボタンを押すと取り除きます。操作は `tags` に反映されます。 名前のあるフォーム項目では `FormData.getAll('tags')` で確定済みの値を取得できます。

![TagInput プレビュー](../images/ui-component-taginput.png)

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

### オーバーレイ・メニュー・通知

[ActionSheet](#component-actionsheet) · [Alert](#component-alert) · [Confirm](#component-confirm) · [Drawer](#component-drawer) · [Dropdown](#component-dropdown) · [MessageBoxContainer](#component-messageboxcontainer) · [MessageBoxDialog](#component-messageboxdialog) · [MessageContainer](#component-messagecontainer) · [Modal](#component-modal) · [Popover](#component-popover) · [ToastContainer](#component-toastcontainer) · [Tooltip](#component-tooltip)

<a id="component-actionsheet"></a>

#### ActionSheet

スマートフォンの画面下部に注文の操作を表示します。項目を押すと `onselect` が ID を受け取り、親が `onclose` で `open` を `false` にします。

![ActionSheet プレビュー](../images/ui-component-actionsheet.png)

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

関連する内容の近くに案内や成功メッセージを表示します。`variant='success'` で支払いの完了を示し、`dismissible` で閉じられるようにします。

![Alert プレビュー](../images/ui-component-alert.png)

```svelte
<script lang='ts'>
  import { Alert } from '@h-ai/ui'
</script>

<Alert variant='success' title='Payment received' dismissible>Order #42 is ready to be packed.</Alert>
```

<a id="component-confirm"></a>

#### Confirm

破壊的な操作の前に確認を求めます。コールバックが `false` を返すとダイアログが開いたままになり、成功すると閉じます。

![Confirm プレビュー](../images/ui-component-confirm.png)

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

「固定フッター」でウィンドウを低くすると、本文だけがスクロールします。`safeArea` は初期状態で有効です。

一覧の横に注文の詳細を表示します。`open` をバインドして表示を制御し、`position='right'` で右側から開きます。

![Drawer プレビュー](../images/ui-component-drawer.png)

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

`items[].suffix` に件数などの補足を指定できます。エクスポート時は絞り込み結果の全件数と選択件数を分けて計算します。

副次的な操作をメニューにまとめます。メニューを開いて操作を選ぶと、`onselect` が項目の `key` を受け取ります。

![Dropdown プレビュー](../images/ui-component-dropdown.png)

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

アプリのレイアウトに 1 回配置すると、`ui.messageBox.confirm` が作成したダイアログが表示されます。戻り値の真偽値で確認と取り消しを区別できます。

![MessageBoxContainer プレビュー](../images/ui-component-messageboxcontainer.png)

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

独自の表示領域で命令型ダイアログを 1 件描画します。`ui.messageBox.alert` で項目を作り、キューの `item` を対象のコンポーネントに渡します。

![MessageBoxDialog プレビュー](../images/ui-component-messageboxdialog.png)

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

`ui.message` の表示先を用意します。アプリのレイアウトに 1 回配置し、注文の操作から短いメッセージを送信します。

![MessageContainer プレビュー](../images/ui-component-messagecontainer.png)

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

現在のページの上に詳細ダイアログを開きます。`bind:open` で状態を同期し、閉じるボタンでバインド値が `false` になります。

![Modal プレビュー](../images/ui-component-modal.png)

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

`align` は `start`、`center`、`end` から選び、`panelClass` で幅と余白を指定します。`nativeTrigger` を使う場合は `triggerContent` に文字やアイコンのみを渡し、`triggerClass` でボタンを装飾し、`ariaLabel` でパネルに名前を付けます。内部には `Tabs` と検索欄を配置できます。Esc で閉じるとフォーカスが戻ります。

トリガーの近くに短い補足を表示します。ボタンを押して開き、Escape で閉じるとフォーカスがトリガーに戻ります。

![Popover プレビュー](../images/ui-component-popover.png)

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

アプリのルートにコンテナを一つ配置します。既定の表示位置は右下です。ボタンと通知の文言には、呼び出し元から翻訳済みの値を渡します。位置の切り替えはデモ用で、通常の操作ではアプリ共通の位置を使います。

ルートレイアウトに 1 回配置し、`ui.toast` のキューに入った通知を表示します。保存の完了後に成功メッセージを出すと、本文の上に重なって表示されます。

![ToastContainer プレビュー](../images/ui-component-toastcontainer.png)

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

ボタンに短い補足を付け、ホバーまたはキーボードフォーカスで表示します。スクロール領域で表示が切れる場合は `portal` を指定します。

![Tooltip プレビュー](../images/ui-component-tooltip.png)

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

### 一覧・ナビゲーション・状態表示

[Accordion](#component-accordion) · [Breadcrumb](#component-breadcrumb) · [Card](#component-card) · [DataTable](#component-datatable) · [Empty](#component-empty) · [FilterBar](#component-filterbar) · [JsonViewer](#component-jsonviewer) · [PageHeader](#component-pageheader) · [Pagination](#component-pagination) · [Result](#component-result) · [Skeleton](#component-skeleton) · [Steps](#component-steps) · [TableToolbar](#component-tabletoolbar) · [Tabs](#component-tabs) · [Timeline](#component-timeline) · [MasterDetail](#component-masterdetail) · [TreeView](#component-treeview) · [LogViewer](#component-logviewer)

<a id="component-accordion"></a>

#### Accordion

配送案内と返品案内を折りたたみ可能な項目に分けます。見出しを押すと、展開した項目の ID が `value` に入ります。

![Accordion プレビュー](../images/ui-component-accordion.png)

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

注文ページの場所を階層で示します。`href` のある上位項目をリンクにし、末尾に現在のページを表示します。

![Breadcrumb プレビュー](../images/ui-component-breadcrumb.png)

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

注文情報をカードにまとめます。`title` に見出し、本文に概要、フッターに詳細リンクを置きます。

![Card プレビュー](../images/ui-component-card.png)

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

レコードを列に分けて表示します。各行を一意の `id` で識別し、ソート可能な見出しを押すと渡したデータが並び替わります。

![DataTable プレビュー](../images/ui-component-datatable.png)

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

Customer を2回クリックして降順にします。見出し右端の「列の設定」をクリックし、ボタンの横に開くポップオーバーで Order のチェックを外して Status を1つ上に移動します。変更はすぐに反映されます。ポップオーバーの外側をクリックするか、「列の設定」をもう一度クリックするか、Esc キーを押すと閉じます。

再読み込みすると Status、Customer の順に表示され、先頭行は Delivered、Katherine Johnson になります。データ列は最低1列残り、操作列は右端に固定されます。「列を初期設定に戻す」で並べ替えを維持したまま、すべての列を元の順序で表示できます。

![列の設定で Order を非表示にし、Status を Customer の前に移動](../images/ui-component-datatable-columns.ja.png)

「親子テーブル」で担当者を開き、タスクを個別に並べ替えたりページ移動したりできます。完了操作は親行に反映されます。「全ページ選択」でページ内から全 6 件に広げると工数合計が 18 から 84 になります。「列の集計」では 5 種類の集計を確認できます。「1 万件のデータ」ではヘッダーで行間、下部で表示件数を変更できます。

![親行と独立して操作できるタスクの子テーブル](../images/ui-table-details.ja.png)

<a id="component-empty"></a>

#### Empty

注文が 0 件であることを伝え、`action` スニペットで最初の注文を作成する導線を置きます。

![Empty プレビュー](../images/ui-component-empty.png)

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

`filterSummary` には適用済みの条件や遷移元を、`resultCount` には該当件数を渡します。遷移元の条件を解除しても手入力の条件と未送信の下書きは維持します。

検索を常に表示し、任意の絞り込み条件を開閉可能な領域に入れます。ステータスが設定されていると `activeCount` は 1 になり、リセットで解除されます。

![FilterBar プレビュー](../images/ui-component-filterbar.png)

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

構造化データを展開できるツリーで確認します。初期深さを 2 にすると注文の内訳が見え、コピーボタンで JSON 全体をコピーできます。

![JsonViewer プレビュー](../images/ui-component-jsonviewer.png)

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

一覧ページにタイトルと説明を表示し、注文を作成するリンクを `actions` スニペットに置きます。

![PageHeader プレビュー](../images/ui-component-pageheader.png)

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

総件数と 1 ページあたりの件数からページを計算します。次へ進むか移動先を指定すると、取得対象の 1 始まりの `page` が更新されます。

![Pagination プレビュー](../images/ui-component-pagination.png)

```svelte
<script lang='ts'>
  import { Pagination } from '@h-ai/ui'

  let page = $state(2)
</script>

<Pagination bind:page total={42} pageSize={10} showJumper />
```

<a id="component-result"></a>

#### Result

送信が完了したことと次の手順を示します。`status='success'` で成功アイコンを表示し、`actions` スニペットに戻るリンクを置きます。

![Result プレビュー](../images/ui-component-result.png)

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

注文概要の読み込み中に見出しと本文の領域を確保します。データを受け取ったら、親がスケルトンを実際の内容に差し替えます。

![Skeleton プレビュー](../images/ui-component-skeleton.png)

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

`current` は実行中、`selected` は閲覧中の工程を 0 始まりで指定します。各項目には `status`（`completed`、`current`、`pending`、`failed`、`skipped`）、`description`、`disabled` を設定できます。`clickable` が有効なら Enter または Space で `onchange` が呼ばれます。閲覧位置と下書きはページ側で保持します。

購入手続きの進み具合を示します。`current=1` は 2 番目の手順を示し、他の手順を押すと `onchange` が 0 始まりの番号を受け取ります。

![Steps プレビュー](../images/ui-component-steps.png)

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

「複数選択フィルター」で `ldap` と `gitlab` を指定すると 3 件に絞り込まれます。ページを移動しても条件を保持します。「カスタム絞り込み」ではボタンで切り替えられます。

次のページへ移動し、条件で `postgresql` を選び、`reports` と入力して Enter を押します。先頭に戻り `reports` と `reports-backup` が表示されます。リセットするとサンプル 5 件に戻ります。

架空の ID を使います。`searchValue` と `filterValues` は下書きで、`onsearch` で確定して `resultCount` を更新します。実際の検索は [credential.list](../function/credential.ja.md#list) に条件を渡し、返された `items` を直接表示します。適用条件は `filterSummary`、ページをまたぐ選択数は `selectedCount`、一括操作は `batchActions`、選択解除は `onclearselection` で扱います。送信前に権限、状態、範囲を確認します。

![TableToolbar プレビュー](../images/ui-component-tabletoolbar.ja.png)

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
  const columns = [{ key: 'id', label: '認証情報 ID' }, { key: 'service', label: 'サービス' }]
  const filterFields = [{
    id: 'service', type: 'select', filterMultiple: true, label: 'サービス',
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

<TableToolbar bind:searchValue bind:filterValues {filterFields} searchPlaceholder='認証情報 ID を検索'
              resultCount={results.length} onsearch={submit} onclearfilters={reset} />
<DataTable {columns} keyField='id' data={results.slice((page - 1) * pageSize, page * pageSize)} density='compact' />
<Pagination {page} {pageSize} total={results.length} size='xs' showTotal={false} onchange={next => page = next} />
```

<a id="component-tabs"></a>

#### Tabs

注文の詳細と配送情報をタブに分けます。タブを選ぶと `active` が更新され、コンテンツスニペットが対応する内容を表示します。

![Tabs プレビュー](../images/ui-component-tabs.png)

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

注文の出来事を順番に表示します。`completed` で完了した項目を示し、未完了の項目には次の予定を記載できます。

![Timeline プレビュー](../images/ui-component-timeline.png)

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

現在の項目が結果に含まれる間だけ `active` を有効にします。コンテナ幅が 680 px 未満では 1 ペインずつ表示し、戻る操作で `onback` を呼びます。高さを指定すると左右を個別にスクロールできます。絞り込みで対象が消えたらキーを解除します。詳細を閉じても一覧は保持されます。分割時は `handlePosition` でハンドルの位置を変更し、`resizable={false}` で手動の幅調整を無効にできます。

![MasterDetail 一覧と詳細](../images/ui-component-masterdetail.png)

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

`TreeNode.icon` にアイコンのクラス名、または選択・展開状態を受け取る Svelte スニペットを指定できます。アイコンと名前で選択し、矢印で開閉します。方向キーで移動し、Enter または Space で選択します。名前と説明を検索でき、解除すると展開状態が戻ります。`id` はツリー内で一意にし、本文は `item` で変更できます。

![TreeView 階層ツリー](../images/ui-component-treeview.ja.png)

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

`LogEntry` は時刻順に追加します。`level` は空文字、`info`、`warning`、`error` です。上にスクロールすると追尾を停止します。直近のエラーに移動するときは必要な場合のみ絞り込みを解除します。`state` は `pending`、`waiting`、`ready`、`failed` に対応します。失敗時は既存ログを残し、`onretry` で再試行できます。本文はプレーンテキストです。購読、マスキング、保持件数はアプリ側で管理します。

![LogViewer 構造化ログ](../images/ui-component-logviewer.ja.png)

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

### モバイル操作

[AppBar](#component-appbar) · [BottomNav](#component-bottomnav) · [InfiniteScroll](#component-infinitescroll) · [PullRefresh](#component-pullrefresh) · [SafeArea](#component-safearea) · [SwipeCell](#component-swipecell)

<a id="component-appbar"></a>

#### AppBar

スマートフォン画面の上部にタイトルと戻るリンクを配置します。`leading` スニペットにリンクを置き、`fixed={false}` で通常のページフローに入れます。

![AppBar プレビュー](../images/ui-component-appbar.png)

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

スマートフォン画面の下部にナビゲーションを固定し、`active` で現在の項目を示します。`onchange` から選択した ID を受け取ります。

![BottomNav プレビュー](../images/ui-component-bottomnav.png)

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

ページまたはリストを末尾近くまでスクロールすると追加で読み込みます。この例ではメモリー上の注文を 1 件追加し、`hasMore` を `false` にして全件表示を知らせます。

![InfiniteScroll プレビュー](../images/ui-component-infinitescroll.png)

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

しきい値まで下に引いて指を離すと、非同期の `onrefresh` を実行します。この例ではメモリー上の注文を差し替え、処理が終わると更新表示が閉じます。

![PullRefresh プレビュー](../images/ui-component-pullrefresh.png)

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

画面の切り欠きやジェスチャー領域に内容が重ならないようにします。モバイル用 CSS を読み込み、`position='all'` で四辺の余白を適用します。プレビューでは余白を再現しています。

![SafeArea プレビュー](../images/ui-component-safearea.png)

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

タッチ端末で注文行を左にスワイプすると、右側に操作が表示されます。アーカイブを押すと `onaction` が `archive` を受け取り、操作領域が閉じます。

![SwipeCell プレビュー](../images/ui-component-swipecell.png)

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

### テーマ・言語・ワークスペース

[LanguageSwitch](#component-languageswitch) · [SettingsLayout](#component-settingslayout) · [SettingsModal](#component-settingsmodal) · [ThemeColorPicker](#component-themecolorpicker) · [ThemeSelector](#component-themeselector) · [ThemeToggle](#component-themetoggle) · [WorkspaceLayout](#component-workspacelayout) · [WorkspaceSidebar](#component-workspacesidebar) · [WorkspaceLink](#component-workspacelink)

<a id="component-languageswitch"></a>

#### LanguageSwitch

ツールバーにアプリの言語候補を表示します。ホストが `locale` を渡し、`setLocale` でアプリの言語状態を更新します。

![LanguageSwitch プレビュー](../images/ui-component-languageswitch.png)

```svelte
<LanguageSwitch currentLanguage={locale} onchange={setLocale} />
```

<a id="component-settingslayout"></a>

#### SettingsLayout

設定ページにタイトル、項目ナビゲーション、本文を配置します。ホストの `sections` を渡し、`setSection` で `activeSection` を更新して対応する設定を表示します。分割時は `handlePosition` でハンドルの位置を変更し、`resizable={false}` で手動の幅調整を無効にできます。

![SettingsLayout プレビュー](../images/ui-component-settingslayout.png)

```svelte
<SettingsLayout title='Workspace settings' {sections} active={activeSection}
  onselect={setSection}>
  <p>{activeSection === 'profile' ? 'Edit your profile.' : 'Manage notifications.'}</p>
</SettingsLayout>
```

<a id="component-settingsmodal"></a>

#### SettingsModal

言語とテーマの設定を一つのダイアログにまとめます。ホストで管理する `settingsOpen` をバインドし、`setLocale` と `setTheme` で選択を反映します。

![SettingsModal プレビュー](../images/ui-component-settingsmodal.png)

```svelte
<SettingsModal bind:open={settingsOpen} currentLanguage={locale} currentTheme={theme}
  themes={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
  onlanguagechange={setLocale} onthemechange={setTheme} />
```

<a id="component-themecolorpicker"></a>

#### ThemeColorPicker

プリセットまたはカスタムカラーを選択できます。現在の Hex 値を `accent` に保持し、`setAccent` が受け取った正規化済みの色をホストで適用します。

![ThemeColorPicker プレビュー](../images/ui-component-themecolorpicker.png)

```svelte
<ThemeColorPicker value={accent} onchange={setAccent} />
```

<a id="component-themeselector"></a>

#### ThemeSelector

指定した組み込みテーマを色のプレビュー付きで選べます。ホストの現在の `theme` を渡し、選択された ID を `setTheme` で適用します。

![ThemeSelector プレビュー](../images/ui-component-themeselector.png)

```svelte
<ThemeSelector currentTheme={theme} themeIds={['light', 'dark', 'corporate']}
  showPreview onchange={setTheme} />
```

<a id="component-themetoggle"></a>

#### ThemeToggle

ツールバーでライトとダークを切り替えます。ホストの `theme` に応じて次の操作を表示し、`setTheme` で選択を適用します。

![ThemeToggle プレビュー](../images/ui-component-themetoggle.png)

```svelte
<ThemeToggle currentTheme={theme} lightTheme='light' darkTheme='dark' onchange={setTheme} />
```

<a id="component-pagelayout"></a>

#### PageLayout

header、children、footer を個別に置き換え、mobile でアプリ用のスクロール領域を使えます。

```svelte
<script lang='ts'>
  import { PageLayout } from '@h-ai/ui'
</script>

<PageLayout>
  {#snippet header()}<header>ワークスペース</header>{/snippet}
  <section>Hai</section>
  {#snippet footer()}<footer>ヘルプ</footer>{/snippet}
</PageLayout>
```

<a id="component-splitpane"></a>

#### SplitPane

ドラッグまたは左右キーで幅を調整し、ダブルクリックで戻せます。各列を閉じても状態を保持します。`handlePosition` は `top`、`center`（既定）、`bottom`、`hidden` から選べます。ハンドルを隠しても幅を調整でき、閉じた列には復元用の矢印が残ります。`resizable` の既定値は `true` です。`false` にするとドラッグ、キー操作による幅調整とダブルクリックによるリセットが無効になります。折りたたみと狭い画面での表示は変わりません。

![SplitPane プレビュー](../images/ui-component-splitpane.png)

```svelte
<script lang='ts'>
  import { SplitPane } from '@h-ai/ui'

  let width = $state(240)
  let collapsed = $state<'none' | 'first' | 'second'>('none')
</script>

<SplitPane bind:width bind:collapsed handlePosition='top' minFirst={180} minSecond={320} breakpoint={680}>
  {#snippet first()}<aside>ナビゲーション</aside>{/snippet}
  <section>ワークスペース</section>
</SplitPane>
```

<a id="component-workspacelayout"></a>

#### WorkspaceLayout

高さを制限したコンテナで、タイトルと操作バーを表示したまま本文だけをスクロールできます。 `actions` と `footer` スニペットに操作と状態を配置します。

![WorkspaceLayout プレビュー](../images/ui-component-workspacelayout.png)

```svelte
<WorkspaceLayout title='Inventory'>
  {#snippet actions()}<button type='button'>Export</button>{/snippet}
  <p>Review stock totals by warehouse.</p>
  {#snippet footer()}Last updated today{/snippet}
</WorkspaceLayout>
```

<a id="component-workspacesidebar"></a>

#### WorkspaceNavigation

3 件、8 件、16 件を切り替え、上部のリンク、サイドバー、グループ検索を試せます。タスクを選び、画面を狭くしてドロワーで別のプロジェクトに移動し、戻って進捗を確認します。

![WorkspaceNavigation · グループ検索](../images/ui-component-workspacenavigation.ja.png)

```svelte
<script lang="ts">
  import { WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'

  const items = [
    { label: '注文', href: '/orders' },
    { label: '返品', href: '/returns' },
  ]
</script>

<WorkspaceNavigation label="取引" {items} current="/orders" mode="auto">
  {#snippet children(navigation)}
    <WorkspaceLayout title="注文" {navigation}>注文</WorkspaceLayout>
  {/snippet}
</WorkspaceNavigation>
```

#### WorkspaceSidebar

`WorkspaceSidebar` にメインメニューを配置します。メニューをスクロールしてもブランドと下部の操作は表示されます。現在のページには `aria-current="page"`、所属グループには `aria-current="true"` を指定します。

![WorkspaceSidebar プレビュー](../images/ui-component-workspacesidebar.ja.png)

```svelte
<div class="h-64 w-56">
  <WorkspaceSidebar>
    {#snippet header()}ワークスペース{/snippet}
    <nav aria-label="ワークスペース" class="space-y-1 p-3">
      <a href="/orders" aria-current="page">注文</a>
      <a href="/inventory">在庫</a>
    </nav>
  </WorkspaceSidebar>
</div>
```

<a id="component-workspacelink"></a>

#### WorkspaceLink

`WorkspaceLink` にアプリで解決した `href`、翻訳済みの `label`、必要に応じて `description` と `icon` を指定します。`layout="tile"` では広い画面でアイコンを上に、狭い画面で横に表示します。

![WorkspaceLink プレビュー](../images/ui-component-workspacelink.ja.png)

```svelte
<WorkspaceLink href="/orders" label="注文" description="顧客からの注文を確認" layout="tile">
  {#snippet icon()}<span class="icon-[tabler--receipt] size-6"></span>{/snippet}
</WorkspaceLink>
```

<a id="components-auth"></a>

### 認証と権限

[AuthPanel](#component-authpanel) · [AuthShell](#component-authshell) · [ChangePasswordForm](#component-changepasswordform) · [ForgotPasswordForm](#component-forgotpasswordform) · [LoginForm](#component-loginform) · [PasswordInput](#component-passwordinput) · [PermGuard](#component-permguard) · [ReauthenticationDialog](#component-reauthenticationdialog) · [RegisterForm](#component-registerform) · [ResetPasswordForm](#component-resetpasswordform) · [SensitiveOperationsForm](#component-sensitiveoperationsform) · [SessionRecoveryDialog](#component-sessionrecoverydialog) · [UserProfile](#component-userprofile)

<a id="component-authpanel"></a>

#### AuthPanel

IAM の公開エンドポイントから取得した `publicConfig` と、Kit または API クライアントが作成した `actions` を使って、ログイン・登録・パスワード復旧を切り替えます。

[操作例](https://framework.hai-infra.com/ui/ja/auth-panel/)で「組織アカウント」を選び、「社員ディレクトリ」から「取引先ディレクトリ」に切り替えます。`alex` と架空のパスワードを入力すると連携の確認画面が表示されます。キャンセルすると入力が消え、ログイン画面に戻ります。もう一度試して連携を確定すると、操作履歴に `bindExternal`、続いて `onauthenticated` が記録されます。ローカルのデモなので実際のパスワードは入力しないでください。

![AuthPanel プレビュー](../images/ui-component-authpanel.png)

```svelte
<AuthPanel config={publicConfig} {actions} initialMode='login' />
```

<a id="component-authshell"></a>

#### AuthShell

認証フォームをブランド付きの分割レイアウトまたは中央のカードに配置します。`submitLogin` はアプリが用意するログイン処理です。分割時は `handlePosition` でハンドルの位置を変更し、`resizable={false}` で手動の幅調整を無効にできます。分割表示では既定でハンドルが非表示です。レイアウト例と同じように折りたたみボタンを表示するには `handlePosition='center'` を指定します。ブランド名と説明文のみの場合はカード表示になります。分割表示にはブランド、イラスト、説明、ハイライトのいずれかのスニペットを渡すか、次のようにアプリの画像 URL を指定します。

![AuthShell プレビュー](../images/ui-component-authshell.png)

```svelte
<AuthShell variant='split' illustrationUrl='/images/welcome.webp' handlePosition='center' brandTitle='Atlas' title='Sign in'>
  <LoginForm onsubmit={submitLogin} />
</AuthShell>
```

<a id="component-changepasswordform"></a>

#### ChangePasswordForm

現在のパスワード、新しいパスワード、確認入力を受け取り、アプリの `changePassword` で検証して保存します。

![ChangePasswordForm プレビュー](../images/ui-component-changepasswordform.png)

```svelte
<ChangePasswordForm requireOldPassword minPasswordLength={12}
  onsubmit={changePassword} />
```

<a id="component-forgotpasswordform"></a>

#### ForgotPasswordForm

メールアドレスまたは電話番号を入力し、アプリの `requestReset` にパスワード復旧の申請を渡します。

![ForgotPasswordForm プレビュー](../images/ui-component-forgotpasswordform.png)

```svelte
<ForgotPasswordForm mode='email' showTitle onsubmit={requestReset} />
```

<a id="component-loginform"></a>

#### LoginForm

`methods` に対応するログイン欄を表示して入力をアプリの `submitLogin` に渡します。ワンタイムコードを使う場合は送信コールバックも指定します。

![LoginForm プレビュー](../images/ui-component-loginform.png)

```svelte
<LoginForm methods={['password']} onsubmit={submitLogin} />
```

<a id="component-passwordinput"></a>

#### PasswordInput

表示切り替えや強度表示付きでパスワードを入力します。`password` はアプリで `$state` を使って作る値です。

![PasswordInput プレビュー](../images/ui-component-passwordinput.png)

```svelte
<PasswordInput bind:value={password} autocomplete='new-password'
  showToggle showStrength minLength={12} />
```

<a id="component-permguard"></a>

#### PermGuard

レイアウトが `ui.setPermissionContext` で渡した権限に応じて内容または `fallback` を表示します。認可はサーバー側でも行います。

![PermGuard プレビュー](../images/ui-component-permguard.png)

```svelte
<PermGuard permission='reports:read'>
  {#snippet fallback()}<p>Report access is required.</p>{/snippet}
  <p>Quarterly report is available.</p>
</PermGuard>
```

<a id="component-reauthenticationdialog"></a>

#### ReauthenticationDialog

機密操作の前にアプリの `open` 状態でダイアログを開き、現在のパスワードを求めます。`verifyPassword` はサーバーでの再認証、`closeDialog` は閉じる処理です。

![ReauthenticationDialog プレビュー](../images/ui-component-reauthenticationdialog.png)

```svelte
<ReauthenticationDialog {open} onsubmit={verifyPassword} onclose={closeDialog} />
```

<a id="component-registerform"></a>

#### RegisterForm

`fields` に従って登録項目を入力し、パスワードの確認後にアプリの `submitRegistration` へ渡します。

![RegisterForm プレビュー](../images/ui-component-registerform.png)

```svelte
<RegisterForm fields={['username', 'email', 'password']}
  requireConfirmPassword onsubmit={submitRegistration} />
```

<a id="component-resetpasswordform"></a>

#### ResetPasswordForm

新しいパスワードと確認入力を受け取り、必要に応じてコードも表示します。アプリの `confirmReset` がトークンまたはコードを検証して再設定します。

![ResetPasswordForm プレビュー](../images/ui-component-resetpasswordform.png)

```svelte
<ResetPasswordForm showCode minPasswordLength={12} onsubmit={confirmReset} />
```

<a id="component-sensitiveoperationsform"></a>

#### SensitiveOperationsForm

機密操作 ID を1行ずつ編集します。重複を除いた一覧をアプリの `savePolicy` に渡し、成功時だけ `closeEditor` を呼び出します。

![SensitiveOperationsForm プレビュー](../images/ui-component-sensitiveoperationsform.png)

```svelte
<SensitiveOperationsForm operations={['reports.publish', 'reports.delete']}
  onsubmit={savePolicy} ondone={closeEditor} />
```

<a id="component-sessionrecoverydialog"></a>

#### SessionRecoveryDialog

`ui.createSessionRecovery()` で作成して現在のユーザーを設定した `recovery` と、アプリの認証クライアントの `actions` を使い、元のアカウントでの再ログインを現在のページで求めます。

![SessionRecoveryDialog プレビュー](../images/ui-component-sessionrecoverydialog.png)

```svelte
<SessionRecoveryDialog {recovery} {actions} />
```

<a id="component-userprofile"></a>

#### UserProfile

アプリが取得した `account` のプロフィールを表示・編集し、`saveProfile` が `true` を返したときだけ編集を終了します。

![UserProfile プレビュー](../images/ui-component-userprofile.png)

```svelte
<UserProfile user={account} editable fields={['displayName', 'email', 'bio']}
  onsubmit={saveProfile} />
```

<a id="components-files"></a>

### ファイルと暗号化の結果

[AvatarUpload](#component-avatarupload) · [FileList](#component-filelist) · [FileUpload](#component-fileupload) · [ImageUpload](#component-imageupload) · [EncryptedInput](#component-encryptedinput) · [HashDisplay](#component-hashdisplay) · [SignatureDisplay](#component-signaturedisplay)

<a id="component-avatarupload"></a>

#### AvatarUpload

アバターを選んでプレビューします。`avatarUrl` をアプリ側でバインドし、`uploadAvatar` で保存した画像の `{ url }` を返します。

![AvatarUpload プレビュー](../images/ui-component-avatarupload.png)

```svelte
<AvatarUpload bind:value={avatarUrl} fallback='AR' size='lg'
  uploadHandler={uploadAvatar} />
```

<a id="component-filelist"></a>

#### FileList

ファイルの一覧とプレビュー操作を表示します。例の URL はユーザーがアクセスを許可された PDF を指します。

![FileList プレビュー](../images/ui-component-filelist.png)

```svelte
<FileList files={[{
  id: 'q3', name: 'Q3 report.pdf', size: 48200,
  type: 'application/pdf', url: '/reports/q3.pdf',
}]} showDownload={false} showDelete={false} />
```

<a id="component-fileupload"></a>

#### FileUpload

種類・容量・件数の上限に従ってファイルを選択します。`uploadReport` はアプリが用意し、ファイルと中断シグナルを受け取って結果を返します。

![FileUpload プレビュー](../images/ui-component-fileupload.png)

```svelte
<FileUpload accept='.csv' multiple maxFiles={3} maxSize={1048576}
  uploadHandler={uploadReport} />
```

<a id="component-imageupload"></a>

#### ImageUpload

画像を選んでプレビューします。アプリで `coverUrl` をバインドし、`uploadCover` が返す `{ url }` でローカル表示を置き換えます。

![ImageUpload プレビュー](../images/ui-component-imageupload.png)

```svelte
<ImageUpload bind:value={coverUrl} accept='image/*' aspectRatio='16 / 9'
  width='320px' uploadHandler={uploadCover} />
```

<a id="component-encryptedinput"></a>

#### EncryptedInput

機密テキストを入力し、アプリの `encrypt` が返した暗号文を表示します。`text` と `ciphertext` をアプリの状態にバインドします。

![EncryptedInput プレビュー](../images/ui-component-encryptedinput.png)

```svelte
<EncryptedInput algorithm='SM4' bind:value={text}
  bind:encryptedValue={ciphertext} onencrypt={encrypt} showEncrypted />
```

<a id="component-hashdisplay"></a>

#### HashDisplay

アプリで計算済みの SM3 ダイジェスト `digest` を表示し、コピーできるようにします。

![HashDisplay プレビュー](../images/ui-component-hashdisplay.png)

```svelte
<HashDisplay value={digest} algorithm='SM3' label='Report checksum'
  copyable truncate truncateLength={24} />
```

<a id="component-signaturedisplay"></a>

#### SignatureDisplay

アプリの署名・検証処理から受け取った `signature` と `verified` を使い、署名や公開鍵、検証結果を表示します。

![SignatureDisplay プレビュー](../images/ui-component-signaturedisplay.png)

```svelte
<SignatureDisplay {signature} {verified} algorithm='SM2' copyable />
```

<a id="components-business"></a>

### CRUD・グラフ・エラーページ

[CrudDeleteConfirm](#component-cruddeleteconfirm) · [CrudDetailPanel](#component-cruddetailpanel) · [CrudEditPanel](#component-crudeditpanel) · [CrudFilterBar](#component-crudfilterbar) · [CrudPage](#component-crudpage) · [Chart](#component-chart) · [DashboardGrid](#component-dashboardgrid) · [MetricCard](#component-metriccard) · [ReportCard](#component-reportcard) · [ErrorPage](#component-errorpage)

<a id="component-cruddeleteconfirm"></a>

#### CrudDeleteConfirm

削除する対象を確認します。アプリで `open` をバインドし、`removeRecord` に削除処理を渡します。`false` を返すとダイアログが開いたままになります。

![CrudDeleteConfirm プレビュー](../images/ui-component-cruddeleteconfirm.png)

```svelte
<CrudDeleteConfirm bind:open title='Delete draft?'
  message='This permanently deletes the draft.' onconfirm={removeRecord} />
```

<a id="component-cruddetailpanel"></a>

#### CrudDetailPanel

選択したレコード `report` を、リソース定義の `detailFields` に従って読み取り専用で表示します。

![CrudDetailPanel プレビュー](../images/ui-component-cruddetailpanel.png)

```svelte
<CrudDetailPanel open variant='modal' title='Report details'
  item={report} fields={detailFields} />
```

<a id="component-crudeditpanel"></a>

#### CrudEditPanel

「アカウントのルール」で短いユーザー名、不完全なメールアドレス、短いパスワードを入力します。フォーカスを移すと項目ごとに規則が表示され、修正後は説明に戻ります。サンプルはローカルデータを使います。

![CrudEditPanel プレビュー](../images/ui-component-crudeditpanel.ja.png)

`hint` で入力例を示し、`validation.message` で制約を説明します。項目間の条件は `validation.validate(value, values)` で編集値を確認し、エラー文または `undefined` を返します。`form={{ errorDisplay: "inline", passwordPolicy: iamPublicConfig.password }}` を渡すと、フォーカス移動時や送信時に現在のパスワード規則を表示します。`CrudEditPanel` 単体では `errorDisplay` と `passwordPolicy` を直接指定します。サーバー側でも送信値を検証してください。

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

「カスタム絞り込み」では名前欄をそのまま使い、複数の状態を選択できます。リセットで全条件を消去できます。

検索語とフィルターの下書きをまとめ、送信時にアプリの `runQuery` で検索語とバインドした `filters` を読み取ります。

![CrudFilterBar プレビュー](../images/ui-component-crudfilterbar.ja.png)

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

「クイック絞り込みとカード」を選びます。`responsiveCards` が一覧の項目からカードを生成し、`tableCell` で状態をバッジにします。`quickFilter` で絞り込み、表示を切り替えて同じ人の詳細、編集、削除確認を試します。配置全体を変えるときは `card` を使います。「カードの項目を選択」では、表に名前、メール、状態、作成日時、更新日時が並びます。`cardFields` で先頭の 3 項目だけをカードに表示します。

![CrudPage クイック絞り込みとカード](../images/ui-crud-responsive.ja.png)

[5 項目と 14 項目のカード](../design/layouts.ja.md#cards)を切り替え、同じメンバーの詳細を開いて確認できます。

[自動生成カードでの一連の操作](../design/workflows.ja.md#members) と [名簿用のカスタムカード](../design/layouts.ja.md#work) を見比べてください。

絞り込みを開いて複数の状態を選ぶか、独自の入力例を試せます。検索、リセット、絞り込みの切り替えは右側に並びます。「日時と操作のヒント」で Tab を押し、先頭行の編集ボタンに移動します。

表形式は `selection`、`bind:selectedKeys`、`isRowSelectable`、`onselectionchange`、`batchActions` に対応します。`showResultCount` で件数を表示し、`filterSummary` で検索条件を示します。条件変更時に選択キーを保持するかはページ側で決めます。

`ui.defineCrud` で定義した `crud` から一覧、追加、編集、削除を表示します。検索とページ分割は `ui.createCrudController(crud)` で作成した `controller` が担当します。

![CrudPage プレビュー](../images/ui-component-crudpage.ja.png)

全画面の一覧では外枠を省き、広い画面では左右に 24px の余白を設けます。新規作成と検索欄を左に、検索、リセット、絞り込みを右にそろえます。件数が少ないときは最終行の直下にページ操作を置き、件数が多いときはヘッダーとページ操作を残して表内をスクロールします。既定では 2 ページ以上でページ入力、3 ページ以上で先頭と末尾のボタンが表示されます。`pagination.showJumper` と `pagination.showFirstLast` で個別に指定できます。

![CrudPage · 全画面の一覧](../images/ui-crud-full.ja.png)

「ダイアログで作成・編集」または「ドロワーで作成・編集」を選び、新規作成や各行の編集を試せます。見出し、項目の間隔、固定操作欄を共通化しています。長いフォームでは本文だけがスクロールし、入力エラーは各項目の下に表示されます。`form.variant` で `modal` または `drawer` を指定します。

![CrudPage · 作成ダイアログ](../images/ui-crud-create-modal.ja.png)

![CrudPage · 編集ドロワー](../images/ui-crud-edit-drawer.ja.png)

`CrudPage` で幅を指定しない `date` と `datetime` 列は 1 行で表示します。`DataTable` 単体の場合は列に `width: "max-content"` を設定します。狭い画面では表内を横にスクロールできます。先頭行の編集ボタンにマウスを合わせるか Tab で移動するとヒントが表示され、Esc で閉じます。

![入力規則と日時列](../images/ui-crud-time.ja.png)

```svelte
<CrudPage {crud} data={controller.data} nav={controller.nav}
  title={false} filtersExpanded showDelete={false}
  loading={controller.loading} loaded={controller.loaded}
  error={controller.error} onRetry={controller.reload} />
```

![ステータスの複数選択](../images/ui-crud-filter.ja.png)

`CrudPage`、`CrudFilterBar`、`TableToolbar` は `filterControl` を共有します。`field.id` で対象を選び、入力に `controlId` を設定します。`value` と `values` を参照し、単一の下書きは `setValue`、日付範囲などは `setValues` でまとめて変更します。検索時に適用します。リモート候補はアプリで取得します。他の項目は `{@render defaultControl()}` を使います。独立したツールバーでは `bind:expanded`、`bind:filterValues`、`onsearch` を使います。

![絞り込みとページ操作のカスタマイズ](../images/ui-crud-custom.ja.png)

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

`x` と `y` でデータの項目を座標に割り当てます。`monthlyOrders` にはアプリの `{ month, orders }` レコード配列を渡します。

![Chart プレビュー](../images/ui-component-chart.png)

```svelte
<Chart type='bar' title='Orders by month' data={monthlyOrders}
  x='month' y='orders' size='sm' />
```

<a id="component-dashboardgrid"></a>

#### DashboardGrid

指標カードやレポートカードをレスポンシブなグリッドに配置します。`columns` は広いコンテナの列数で、狭い場合は1列になります。

![DashboardGrid プレビュー](../images/ui-component-dashboardgrid.png)

```svelte
<DashboardGrid label='Operations metrics' columns={3}>
  <MetricCard title='Orders' value={82} />
  <MetricCard title='Backlog' value={13} />
  <MetricCard title='On time' value='96%' />
</DashboardGrid>
```

<a id="component-metriccard"></a>

#### MetricCard

`actions` でタイトル横にリンクやボタンを置き、条件と戻り先を渡せます。読み込み中は非表示になり、カード内のグラフは個別に操作できます。

主要指標と変化率を表示します。`trend={12.8}` は `+12.8%` になり、色は業務上の意味に合わせて指定します。

![MetricCard プレビュー](../images/ui-component-metriccard.png)

```svelte
<MetricCard title='Orders' value={82} trend={12.8}
  trendLabel='vs. last month' trendTone='success' />
```

<a id="component-reportcard"></a>

#### ReportCard

アプリのチャートスニペット `orderChart` を囲い、見出しや読み込み中・空の状態を表示します。

![ReportCard プレビュー](../images/ui-component-reportcard.png)

```svelte
<ReportCard title='Order activity' description='First half of the year'>
  {@render orderChart()}
</ReportCard>
```

<a id="component-errorpage"></a>

#### ErrorPage

ルートのステータスコードに対応するエラー画面を表示し、`homeUrl` で復帰先を指定します。

![ErrorPage プレビュー](../images/ui-component-errorpage.png)

```svelte
<ErrorPage status={404} homeUrl='/reports' showBack={false} />
```

<a id="components-workspaces"></a>

### AI コンテンツとツールワークスペース

[AiDocumentDownloadMenu](#component-aidocumentdownloadmenu) · [AiDocumentEditor](#component-aidocumenteditor) · [AiMindMapEditor](#component-aimindmapeditor) · [AiTableEditor](#component-aitableeditor) · [MarkdownRenderer](#component-markdownrenderer) · [ArtifactWorkspace](#component-artifactworkspace) · [CodeWorkspace](#component-codeworkspace) · [PrototypePreview](#component-prototypepreview) · [ToolWorkspace](#component-toolworkspace)

<a id="component-aidocumentdownloadmenu"></a>

#### AiDocumentDownloadMenu

Markdown 文書を Word、PDF、Markdown で書き出せます。本文とタイトルを渡し、メニューで形式を選びます。

![AiDocumentDownloadMenu プレビュー](../images/ui-component-aidocumentdownloadmenu.png)

```svelte
<AiDocumentDownloadMenu content={'# Weekly review'} title='Weekly review'
  showLabel showChevron iconOnly={false} />
```

<a id="component-aidocumenteditor"></a>

#### AiDocumentEditor

「ビジュアル編集」で行頭に `##` と半角スペースを入力すると見出し 2、`**重要**` と入力すると太字になります。「表を編集」では表の挿入、セル編集、行や列の追加と削除を試せます。`bind:content` で Markdown の下書きを随時同期します。初期状態は閲覧専用で、保存はアプリ側が行います。

「スラッシュコマンド」を選択し、新しい行で `/table` と入力して Enter を押します。[操作の設定](../function/ui.ja.md#editor-commands)でボタンの変更や追加ができます。

`/` を入力すると、先頭に表、コードブロック、Mermaid 図が並びます。`/code` または `/mermaid` と入力して Enter を押すと、ソースを編集できます。空の行でバッククォートを 3 つ入力してもコードブロックを作成できます。

行頭で `#`、`-`、`1.`、`>`、`---` に続けてスペースを押すと、それぞれ見出し、箇条書き、番号付きリスト、引用、区切り線を作成できます。`/画像` で画像を挿入し、`/h1` や `/h3` で見出しを検索できます。コピーとダウンロードは書式バーにあります。

![コンパクトなツールバーとスラッシュコマンド](../images/ui-document-slash.ja.png)

「ビジュアル編集」で `size` を変えてボタン、表、ミニマップを比較できます。内容欄に長い Markdown を貼り付けて、ミニマップをドラッグしてみてください。

![現在の表示範囲を示すミニマップ](../images/ui-document-minimap.ja.png)

ツールバーから原文をコピーまたはダウンロードできます。`remoteImages={false}` でネットワーク画像の読み込みを止めます。[解析オプション](../function/ui.ja.md#markdown-parse-options)で原文を変更せずに JSON のインデントや長い行の折り返しを設定できます。

![AiDocumentEditor プレビュー](../images/ui-component-aidocumenteditor.ja.png)

「コードと図」で「ソースを編集」を選び、Mermaid の `-->` を `-.->` に変えると矢印が点線になります。コードの言語を変更したり、原文をコピーしたりできます。`remoteImages={false}` では図のソースのみ表示します。

![Mermaid の編集とプレビュー、コードの構文強調表示](../images/ui-document-blocks.ja.png)

```svelte
<script lang="ts">
  import { AiDocumentEditor } from '@h-ai/ui'
  let markdown = $state('# チーム週報\n\n## デザインレビュー')
</script>

<AiDocumentEditor editable bind:content={markdown} sourceKind="document"
  showOutline showOutlineNumbering showToolbar remoteImages={false} />
```

<a id="component-aimindmapeditor"></a>

#### AiMindMapEditor

`mind/v1` のマインドマップを閲覧・編集します。ホストで検証済みの `mindMap` と `artifactId` を渡し、変更は `saveDraft` で保存します。ID を切り替えると前の成果物の編集履歴が消去されます。

任意のトップレベル配列 `tags` に各タグの `key`、`value`、`color` を定義し、ノードの `tags` からキーで参照します。ツールバーでタグを管理し、選択中のノードに一括で設定できます。キャンバス上では Ctrl/Cmd + X、C、V で枝を切り取り、コピー、貼り付けでき、Ctrl/Cmd + D でその場に複製できます。移動ではノード ID が維持され、複製では枝全体に新しい ID が生成されます。

保存時にはマップとノードの両方の `tags` を保持します。既存のマップには追加不要です。`ui.fromMindElixirData(snapshot, layout, previous)` を直接呼ぶ場合は、直前の `mind/v1` データを渡すとノード ID ごとにタグが復元されます。クリップボードは現在のマップ内でのみ有効で、削除済みのタグは貼り付け時に除外されます。`artifactKey` の変更や `editable={false}` への切り替えは未確定の入力を取り消します。入力を残すには、事前に `await editor.flushPendingChange()` を呼び、ホスト側の保存完了を待ってください。

![AiMindMapEditor プレビュー](../images/ui-component-aimindmapeditor.png)

```svelte
<AiMindMapEditor data={mindMap} artifactKey={artifactId} title='Launch plan'
  onchange={({ data }) => saveDraft(data)} />
```

<a id="component-aitableeditor"></a>

#### AiTableEditor

構造化テーブルを編集し、変更後のデータを受け取れます。ホストが `table_columns` と `table_rows` を含む `tableData` を渡し、セルや行の変更後の `nextData` を `saveDraft` で保存します。

![AiTableEditor プレビュー](../images/ui-component-aitableeditor.png)

```svelte
<AiTableEditor {tableData} title='Weekly orders' editable
  ontablechange={({ nextData }) => saveDraft(nextData)} />
```

<a id="component-markdownrenderer"></a>

#### MarkdownRenderer

メッセージ、コメント、ヘルプで Markdown を表示します。この例では見出し、太字、リストを読み取り専用で表示します。コードブロックは[解析オプション](../function/ui.ja.md#markdown-parse-options)に従い、単一行の JSON はインデント付き複数行へ展開、長い行は折り返し表示されます。

![MarkdownRenderer プレビュー](../images/ui-component-markdownrenderer.png)

```svelte
<MarkdownRenderer content={'## Release notes\n\n**Ready to review**\n\n- CSV export\n- Search filters'} />
```

<a id="component-artifactworkspace"></a>

#### ArtifactWorkspace

選択した成果物をプレビュー・編集します。ホストが `artifacts`、`readArtifact`、`saveArtifact` を提供し、保存時に `baseVersion` で競合を検知して未保存の下書きを保持します。

![ArtifactWorkspace プレビュー](../images/ui-component-artifactworkspace.png)

```svelte
<ArtifactWorkspace {artifacts} onread={readArtifact} onsave={saveArtifact} />
```

<a id="component-codeworkspace"></a>

#### CodeWorkspace

ファイルを開いて `pageSize` を検索し、「注釈へ移動」で選択範囲を確認できます。`theme` と `options` で配色、行番号、ミニマップ、パンくず、折り返しを変更できます。

選択したコードをコピー、検索できます。右クリックで位置をコピーし、行に移動できます。「ワークスペースで Markdown を編集」で「ドキュメントを表示」を押し、`/table` と Enter で表を挿入してからソースで下書きを確認します。[メニューと編集のコールバック](../function/ui.ja.md#code-menus)

![選択したコードのコピーと検索](../images/ui-code-selection.ja.png)

![選択範囲の外で右クリックしても選択テキストや位置をコピーできるメニュー](../images/ui-code-context.ja.png)

![README.md の編集時はコピーとダウンロードを書式バーに表示](../images/ui-code-document.ja.png)

新しい行で `/画像` を入力し、URL と代替テキストを指定します。標準では外部画像の読み込みが無効です。ソースに切り替えると保存された URL を確認できます。

![コードワークスペースのスラッシュメニューから画像、見出し、リストを挿入](../images/ui-code-slash.ja.png)

`target` に `CodeWorkspaceSearchHit` を渡し、`node`、`ancestors`、`range` で外部から移動します。同じ位置に再移動する場合は新しいオブジェクトを渡し、`source` は維持します。初回は `target` が `initialFile` より優先されます。バージョンが異なる場合は古い範囲を使いません。`onlocationchange(file, range)` は現在のファイルと範囲を返し、選択解除時は `null` を返します。すべてのタブを閉じるとファイルも `null` になります。

ホストが提供する `source` でソースコードを読み取り専用で閲覧します。`listChildren` と `readFile` でツリーとファイルを読み込み、ファイルノード `readme` を最初のタブに指定します。

![CodeWorkspace プレビュー](../images/ui-component-codeworkspace.png)

```svelte
<CodeWorkspace {source} initialFile={readme} height='24rem' />
```

<a id="component-prototypepreview"></a>

#### PrototypePreview

検証済みのレイアウト、テキスト、ボタンと入力欄を表示します。ページはホストが選択し、タグは文字列として表示します。

```svelte
<PrototypePreview input={{
  version: 'ui/prototype/v1', catalog: 'hai-basic-1',
  pages: [{ id: 'home', root: 'title' }],
  nodes: [{ id: 'title', kind: 'text', text: 'タイトル' }],
}} />
```

<a id="component-toolworkspace"></a>

#### ToolWorkspace

ホストの `tools` 一覧をツール選択と入力フォームで表示します。`runTool` は選択したツール、検証済みの入力、送信の冪等キーを受け取り、画面に表示する実行結果を返します。

![ToolWorkspace プレビュー](../images/ui-component-toolworkspace.png)

```svelte
<ToolWorkspace {tools} onrun={runTool} />
```

<a id="components-support"></a>

### フィードバックとヘルプ

[FeedbackDetail](#component-feedbackdetail) · [FeedbackForm](#component-feedbackform) · [FeedbackList](#component-feedbacklist) · [FeedbackModal](#component-feedbackmodal) · [GuideHost](#component-guidehost) · [HelpCenter](#component-helpcenter)

<a id="component-feedbackdetail"></a>

#### FeedbackDetail

問題票の ID と認証済みの操作を渡して、会話、返信、添付を扱います。`canProcess` で状態変更と資料の依頼を有効にします。

```svelte
<FeedbackDetail {id} {actions} />
```

<a id="component-feedbackform"></a>

#### FeedbackForm

ページ内に本文と添付の入力欄を表示します。`onsubmit` で入力を送信します。

```svelte
<FeedbackForm onsubmit={submitFeedback} />
```

<a id="component-feedbacklist"></a>

#### FeedbackList

`actions.list` と詳細に必要な操作を渡します。`initialId` で特定の問題票を開けます。

```svelte
<FeedbackList {actions} />
```

<a id="component-feedbackmodal"></a>

#### FeedbackModal

`open` で最初の投稿を開き、`onsubmit` で送信します。ログイン中のアカウントの `captureKey` を渡すと資料を収集します。 サーバーの `GET /feedback/limits` を読む関数を `getLimits` に渡すと、上限を取得してから資料を収集します。会話も `FeedbackViewActions.getLimits` で同じ関数を使います。

```svelte
<FeedbackModal bind:open={open} captureKey={user.id} getLimits={getFeedbackLimits} onsubmit={submitFeedback} />
```

<a id="component-guidehost"></a>

#### GuideHost

「アカウントの進捗」はメモリ内でユーザー設定を再現します。自動案内の前に `loadProgress`、完了、スキップ、延期、リセットで `onProgressChange` を呼びます。`scope` と `tourId` ごとに保存し、アカウント変更時に `scope` も切り替えます。

`ui.createGuide` で作成した `guide` を取り付け、対象ユーザーに `autoStart` のツアーを案内します。各ステップの対象名は `data-guide` と一致させます。

![GuideHost プレビュー](../images/ui-component-guidehost.png)

```svelte
<GuideHost {guide} locale='en-US' scope='atlas-user' autoStart='reports' />
<button type='button' data-guide='create-report'>New report</button>
```

<a id="component-helpcenter"></a>

#### HelpCenter

アプリが用意した `articles` の Markdown ヘルプを検索・閲覧し、関連ツアーがあれば `onstart` で開始します。

![HelpCenter プレビュー](../images/ui-component-helpcenter.png)

```svelte
<HelpCenter articles={[{
  id: 'reports', title: 'Create a report',
  content: 'Choose **New report** and enter a title.',
}]} selectedId='reports' locale='en-US' />
```

<a id="components-acp"></a>

### ACP セッション

<a id="component-acpcommandmenu"></a>

#### AcpCommandMenu

利用可能なコマンドを選びます。

<a id="component-acpconfigoptions"></a>

#### AcpConfigOptions

セッション設定を変更します。

<a id="component-acpdiff"></a>

#### AcpDiff

変更前後の内容を比較します。

<a id="component-acpelicitation"></a>

#### AcpElicitation

セッション中に追加情報を入力します。

<a id="component-acppermission"></a>

#### AcpPermission

操作内容と許可範囲を確認します。

<a id="component-acpplan"></a>

#### AcpPlan

作業手順と進捗を表示します。

<a id="component-acpsessionlist"></a>

#### AcpSessionList

現在のセッションを切り替えます。

<a id="component-acpstopbutton"></a>

#### AcpStopButton

実行中の操作を停止して待機状態を表示します。

<a id="component-acpterminal"></a>

#### AcpTerminal

端末の出力を表示します。

<a id="component-acpthought"></a>

#### AcpThought

セッションの補足説明を開閉します。

<a id="component-acptoolcard"></a>

#### AcpToolCard

ツールの状態と詳細を表示します。
