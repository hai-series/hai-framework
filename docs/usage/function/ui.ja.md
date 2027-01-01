# @h-ai/ui API リファレンス

[简体中文](ui.md) · [English](ui.en.md) · [日本語](ui.ja.md) · [README](../../../packages/ui/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/ui.ja.md) · [データ構造](../data/ui.ja.md)

[フォームとイベント](#forms) · [UI コンポーネント](#component-catalog) · [引数](#call-options) · [デザインの確認](#design-checks)

[UI コンポーネント](https://framework.hai-infra.com/ui/ja/) · [レイアウト](https://framework.hai-infra.com/ui/ja/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/ja/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/ja/page-layout/) · [設定の読み込み](../configuration/ui.ja.md#configuration-fields) · [ブラウザーの保存領域](../data/ui.ja.md#browser-storage)

`ui.notifyError` と `ToastContainer` はサーバーの 32 桁の小文字 16 進数 `traceId` を保持します。詳細を開いてコピーし、トレースを検索できます。 [OpenTelemetry でサービス間の要求を追跡する](../operations/tracing.ja.md)

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| `svelte` | Svelte 5 コンポーネントをコンパイルして描画 | UI コンポーネントの利用時に必須 | Svelte 5 プロジェクトでコンポーネントをインポート。マウントは Svelte が担当 |
| `tailwindcss` 4、`daisyui` 5 | コンポーネントのスタイルとテーマを生成 | 標準スタイルを使う場合 | ビルド前に [スタイルの導入例](#styles) に沿って CSS エントリーとコンポーネントのスキャンを設定 |
| `@tailwindcss/vite` | Vite のビルドで Tailwind CSS を処理 | Tailwind の Vite 統合を使う場合 | ビルド前に Vite の設定にプラグインを登録 |
| `@h-ai/core` | 組み込みメッセージと結果型を提供 | UI とともにインストール | コンポーネントをそのままインポート可能 |

<a id="quick-start"></a>

## クイックスタート

### 利用例

既存の Svelte 5 プロジェクトに UI をインストールします。[スタイルの組み込み](#styles)を設定してから、SvelteKit の `+page.svelte` に配置するか、通常の Svelte コンポーネントとしてマウントします。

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
<Card title='挨拶をプレビュー'>
  <label for='greeting-name'>名前</label>
  <!-- Bind the text input to name and pair it with the matching label. Typing updates name. -->
  <Input id='greeting-name' bind:value={name} />
  <!-- Disable preview for blank names. Clicking when enabled trims name and shows the greeting. -->
  <Button variant='primary' disabled={!name.trim()} onclick={() => { submittedName = name.trim() }}>
    プレビュー
  </Button>
  <p role='status'>
    {#if submittedName}こんにちは、{submittedName}さん。{/if}
  </p>
</Card>
```

`bind:value` は入力欄の文字列を `name` に入れます。`Ada` と入力して「プレビュー」を押すと「こんにちは、Adaさん。」と表示されます。この例ではページの状態だけを更新します。

自動インポートを設定すると、テンプレートで使うコンポーネントの import を省略できます。

```svelte
<!-- The configured preprocessor supplies Button. This renders the primary preview action. -->
<Button variant='primary'>プレビュー</Button>
```

> `Range` は DOM のコンストラクターと同名なので明示的にインポートします。型には `import type` を使います。通知には `@h-ai/ui/toast` から `ui` をインポートして `ui.toast` または `ui.notifyError` を使います。

```ts
import { Card } from '@h-ai/ui/components/compounds/index'
import { Button } from '@h-ai/ui/components/primitives/index'
import { THEMES, ui } from '@h-ai/ui/theme'
```

<a id="機能"></a>

<a id="api-reference"></a>

## API リファレンス

UI に init/close はありません。Svelte がマウントを管理します。各機能で入出力と例を示し、認可と保存はホストが担当します。

<a id="styles"></a>

### スタイルと自動インポート：`ui.autoImport`

ビルド時にスタイルを読み、自動インポートは実際のテンプレート部品を対象にします。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.autoImport()` | テンプレートで使う部品のインポートを追加 | 引数なし。返されたプリプロセッサーを Svelte に登録し、マークアップとファイル名を処理します。 | `PreprocessorGroup; synchronous { code }` | `ui.autoImport()` |

#### 利用例：スタイルと部品のインポートを設定する

Svelte のビルド設定で自動インポートを有効にし、アプリの CSS に共通スタイルを読み込みます。プリプロセッサはコンパイル時にインポートを追加します。CSS の読み込みとスキャン対象は[スタイルとテーマの設定](../configuration/ui.ja.md#style-configuration)を参照してください。

```js
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import { ui } from '@h-ai/ui/auto-import'

export default {
  preprocess: [vitePreprocess(), ui.autoImport()],
}
```

<a id="vite-client"></a>

#### Vite のクライアントビルドを設定する

既存のプラグインを残して `vite.config.ts` に以下の設定を追加します。開発時には共通の依存関係を事前にバンドルし、本番ではクライアントのコードを機能ごとに分割します。SvelteKit のサーバー側はアダプターの設定を維持します。`vitePreprocess()` の後に `ui.autoImport()` を実行し、変換済みのテンプレートを処理してください。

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

#### 利用例：テーマを読み込み必要に応じてモバイル領域を配置する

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

#### テーマと操作の既定値

`theme.css` は `design-tokens.css` を含みます。モバイルでは `mobile.css` を追加し、`@source` でインストール先の `@h-ai/ui/dist` を走査します。

- タッチ画面では `Checkbox`、`Radio`、`Switch` のラベルをタップして状態を切り替えられます。既定のタップ領域は 44 × 44 CSS ピクセル以上です。スタイルを調整する際は、コントロールの形を保つため、対応する `label` の領域を広げてください。
- ボタンと入力欄は `--radius-field` を使います。Card は `--hai-radius-lg`、`--hai-font-size-md`、`--hai-shadow-sm` を使います。bordered で枠線を追加し、`shadow={false}` で影を消せます。Modal の角丸は radius で個別に指定できます。
- ActionSheet と InfiniteScroll の既定の文言は UI 言語に従います。指定した文言が優先されます。Tab でシート内を移動し、Escape で閉じて元のボタンに戻ります。SwipeCell の操作はキーボードでも開き、フォーカスが離れると閉じます。スクロールできない場合は追加読み込みボタンを使い、失敗した場合は再試行します。
- CrudPage の並べ替えとページ移動は確定済みの条件を使い、入力途中の検索語を保持します。該当なしの場合は絞り込みを解除できます。同期の `nav.navigate` の後は refresh を呼びます。Promise を返す場合、読み込みや移動の中止はホストが処理します。


```svelte
<div class='hai-mobile-viewport'>
  <div class='hai-mobile-shell max-w-lg'>

    <AppBar title='Home' fixed={false} safeArea />
    <main class='hai-mobile-main'>...</main>

    <BottomNav items={items} active='home' centered maxWidth='lg' safeArea />
  </div>
</div>
```

#### 利用例：Tailwind に Tabler アイコンを追加する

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

### 入力と送信：フォーム部品

`Form`、`FormLayout`、`FormField` は `errorDisplay="inline"` と既定の `"toast"` に対応し、項目の指定を優先します。CRUD は `form={{ errorDisplay: "inline" }}` で設定します。項目の下にエラーを表示して読み上げ対象にし、修正するとヒントに戻します。保存ボタンを隠さないようにルートに `<ToastContainer position="top-right" />` を配置できます。個別の通知の位置指定を優先します。

値をページの状態に保存し、バインディングで更新します。検証後の送信はアプリのコールバックが処理します。

#### インターフェース一覧

[Button](https://framework.hai-infra.com/ui/ja/button/) · [IconButton](https://framework.hai-infra.com/ui/ja/icon-button/) · [BareButton](https://framework.hai-infra.com/ui/ja/bare-button/) · [Input](https://framework.hai-infra.com/ui/ja/input/) · [BareInput](https://framework.hai-infra.com/ui/ja/bare-input/) · [Textarea](https://framework.hai-infra.com/ui/ja/textarea/) · [Select](https://framework.hai-infra.com/ui/ja/select/) · [Checkbox](https://framework.hai-infra.com/ui/ja/checkbox/) · [Switch](https://framework.hai-infra.com/ui/ja/switch/) · [Radio](https://framework.hai-infra.com/ui/ja/radio/) · [ToggleCheckbox](https://framework.hai-infra.com/ui/ja/toggle-checkbox/) · [ToggleInput](https://framework.hai-infra.com/ui/ja/toggle-input/) · [ToggleRadio](https://framework.hai-infra.com/ui/ja/toggle-radio/) · [Range](https://framework.hai-infra.com/ui/ja/range/) · [Rating](https://framework.hai-infra.com/ui/ja/rating/) · [Badge](https://framework.hai-infra.com/ui/ja/badge/) · [Avatar](https://framework.hai-infra.com/ui/ja/avatar/) · [Tag](https://framework.hai-infra.com/ui/ja/tag/) · [Spinner](https://framework.hai-infra.com/ui/ja/spinner/) · [Progress](https://framework.hai-infra.com/ui/ja/progress/) · [Form](https://framework.hai-infra.com/ui/ja/form/) · [FormField](https://framework.hai-infra.com/ui/ja/form-field/) · [FormLayout](https://framework.hai-infra.com/ui/ja/form-layout/) · [TagInput](https://framework.hai-infra.com/ui/ja/tag-input/) · [Combobox](https://framework.hai-infra.com/ui/ja/combobox/) · [Calendar](https://framework.hai-infra.com/ui/ja/calendar/) · [DatePicker](https://framework.hai-infra.com/ui/ja/date-picker/) · [ScheduleInput](https://framework.hai-infra.com/ui/ja/schedule-input/) · [CronExpressionBuilder](https://framework.hai-infra.com/ui/ja/cron-expression-builder/)

<a id="status-labels"></a>

一覧の状態には `<Badge size="sm" variant="success">有効</Badge>` を、解除できる絞り込み条件には `closable` を指定した `Tag` を使います。`@h-ai/ui/styles/theme.css` を読み込むと、テーマの状態色に合わせて背景を淡くし、文字とのコントラストを確保します。`outline` では枠線だけを残します。背景色を指定する場合は文字色も指定し、ライトとダークの両方で確認してください。

`Avatar` は画像がない場合に `placeholder` を表示し、省略時はイニシャルを使います。`ring` で枠を表示します。`Breadcrumb` では `separator="/"` で既定の矢印を変更できます。

`<Progress value={67} step={10} striped showLabel />` の表示は 60% で、完了時には 100% になります。`animated` でストライプが動きます。システムの動きを減らす設定にも従います。

`<FormField name="email"><Input /></FormField>` の送信名は `email` です。内側の UI コントロールで指定した `name` が優先されます。ネイティブ要素には直接 `name` を指定してください。

`Radio` と `Rating` は選択した値を送信します。サイズ `xs` と星 3 つを選ぶと、各項目の値は `"xs"` と `"3"` になります。無効な `CronExpressionBuilder` は送信対象外です。`TagInput` を `<FormField name="tags">` に入れ、`new FormData(form).getAll('tags')` で確定したタグを読み取ります。入力途中の文字は送信せず、上限に達した後も全件取得できます。

`Range.step` には有限の正数を指定します。無効な値のときは刻み幅を 1 にして目盛りを隠します。目盛りが 101 個を超えるときは指定した刻み幅を保ち、目盛りだけを隠します。

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.normalizeScheduleInputConfig(value)` | 調度スキーマを判定 | `value` は `x-hai-input` の値です。`kind: 'schedule'`、有効な IANA `timezone`、`precision: 'minute'` を指定します。`allowCron` は省略できます。 | 正規化した `ScheduleInputConfig`。無効な値は `undefined` | `ui.normalizeScheduleInputConfig(rawMetadata)` |
| `ui.createDefaultCronBuilderState()` | 初期状態を生成 | 引数なし。 | 毎日 10:00 の `CronBuilderState` | `ui.createDefaultCronBuilderState()` |
| `ui.cronExpressionToBuilderState(expression)` | 編集状態へ変換 | `expression` に Cron 文字列を渡します。 | `CronBuilderState`。複雑または無効な値は手入力状態に保持 | `ui.cronExpressionToBuilderState('0 10 * * *')` |
| `ui.cronBuilderStateToExpression(state)` | 編集状態を式へ変換 | `state` に現在の `CronBuilderState` を渡します。 | ビジュアルモードは5フィールド、手入力モードは入力したテキスト | `ui.cronBuilderStateToExpression(state)` |
| `ui.isCronExpressionValid(expression)` | Cron 構文を検証 | `expression` に検証する文字列を渡します。ホストはフィールド数を制限できます。 | `boolean` | `ui.isCronExpressionValid('0 10 * * *')` |
| `CRON_BUILDER_WEEKDAY_ORDER` | 曜日の並びを取得 | 引数なし。 | 月曜から日曜の数字文字列。日曜は `'0'` | `[...CRON_BUILDER_WEEKDAY_ORDER]` |

#### 利用例：バッチの進捗を表示する

[Progress のデモ](https://framework.hai-infra.com/ui/ja/progress/)で再暗号化をプレビューし、確定します。デモでは、ブラウザ内で 230 件の版を 100 件、100 件、30 件に分けて処理します。最初の確定後は `value` が 100、`max` が 230 になり、`showLabel` で 43% と表示されます。停止、再プレビュー、リセットも試せます。

[認証情報の管理画面](credential.ja.md#console-keys)では、確定時の対象件数を `max` に設定し、成功した各バッチの `processed` を `value` に加算します。通信が中断した場合は残り件数を再取得します。

<a id="choice-options"></a>

#### 選択肢のフィールド

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `value` | `T` | 必須 | 選択したときにバインドに書き込む値。 |
| `label` | `string` | 必須 | 利用者に表示する選択肢の名前。 |
| `disabled` | `boolean` | 未設定（選択可） | `true` でこの項目を選択できなくします。 |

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

Done を選ぶと `done` が表示されます。Archived は選択不可で、`status` は変化しません。

#### 利用例：二つの入力で同じ日付を選ぶ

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

#### シナリオ：実行日時を選択して Cron を編集する

入力欄でプリセットや周期を選ぶか、Cron 式を直接入力します。平日の 09:00 を選ぶと `schedule` がすぐに更新されます。Esc でパネルを閉じ、入力欄に戻れます。

ホストのスキーマから `x-hai-input` を取得し、正規化した設定をコントロールへ渡します。コンポーネントの既定値は北京時間と分精度です。`allowCron` を省略すると `false` になります。時（00–23）と分（00–59）はドロップダウンで選択します。この例ではロサンゼルス時間の日時と5フィールドの Cron を選べます。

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

2030年7月22日10:05を選ぶと、`2030-07-22T10:05:00-07:00` が送信されます。夏時間で存在しない分は修正が必要です。重複する分は早い方を選び、既存値の有効なオフセットは保持します。期限切れの時刻を送信すると表示中の入力へフォーカスが戻ります。Cron の実行方法はホストが決めます。

Node のスキーマ処理では、正規化関数と型を `@h-ai/ui/components/compounds/schedule-input` から取得できます。この入口は Svelte を読み込みません。

#### 利用例：幅 390 px で入力検証と保存失敗を試す

```svelte
<script lang='ts'>
  import { Button, Form, FormField, Input, Textarea } from '@h-ai/ui'
  let name = $state('')
  let notes = $state('')
  let submitted = $state<Record<string, unknown>>({})
  const m = { name: () => '氏名', notes: () => '備考', save: () => '確認' }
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
  const m = { userName: () => '氏名' }
</script>

<FormLayout columns={2} labelPosition="left" labelWidth="6rem">

  <FormField label={() => m.userName()} for="name">

    <Input id="name" bind:value={name} required />
  </FormField>
</FormLayout>
```

<a id="overlays"></a>

### ダイアログとメニュー：オーバーレイ

open 状態でダイアログ、ドロワー、確認操作を制御し、ページのボタンにメニューやヒントを付けます。

#### インターフェース一覧

[Modal](https://framework.hai-infra.com/ui/ja/modal/) · [Drawer](https://framework.hai-infra.com/ui/ja/drawer/) · [Confirm](https://framework.hai-infra.com/ui/ja/confirm/) · [Popover](https://framework.hai-infra.com/ui/ja/popover/) · [Dropdown](https://framework.hai-infra.com/ui/ja/dropdown/) · [Tooltip](https://framework.hai-infra.com/ui/ja/tooltip/)

`Drawer` の `children` は独立してスクロールし、`footer` は下部に固定されます。送信ボタンの `form` 属性には本文内のフォーム ID を指定します。`safeArea` は既定で有効です。外側で余白を確保する場合は `false` にできます。

#### 利用例：注文詳細を開いて閉じる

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

送信中に Modal/Drawer 内のフォーカス中の操作要素が無効化、非表示、削除された場合、利用可能な操作要素へフォーカスを移します。操作要素がなければパネルに保持し、Tab と Shift+Tab は背景へ移動しません。操作要素が復帰するとキーボードで再び操作できます。入れ子では最前面のダイアログだけがフォーカスを修復し、F8 で Toast へ移動して戻る操作も利用できます。

#### 利用例：通知の表示位置を統一する

通知コンテナはアプリごとに一つだけ有効にします。既定は右下です。位置を変更する場合はルートで統一し、message には翻訳済みの文言を渡します。

```ts
import { ui } from '@h-ai/ui/toast'

export function showSaved(message: string) {
  return ui.toast.add({ message, variant: 'success' })
}

export function showNotice(message: string) {
  return ui.toast.add({ message })
}
```

#### 利用例：共通の確認画面とエラーページを用意する

```svelte
<script lang='ts'>
  import { Button, MessageBoxContainer, ui } from '@h-ai/ui'

  let accepted = $state<boolean | undefined>(undefined)

  async function ask() {
    accepted = await ui.messageBox.confirm({ message: '保存しますか？' })
  }
</script>

<MessageBoxContainer />
<Button onclick={ask}>保存</Button>
{#if accepted !== undefined}
  <p>{accepted ? '確認済み' : '取消済み'}</p>
{/if}
```

```ts
import { ui } from '@h-ai/ui'

const preset = ui.resolveErrorPreset(503)
const fallback = ui.resolveErrorPreset(undefined)
```

<a id="tables"></a>

### データ表示と移動：表示部品

読み込み済みの記録と列定義を渡します。ページ、並び順、タブの変更時はアプリのコールバックが必要なデータを読み込みます。

#### インターフェース一覧

[Card](https://framework.hai-infra.com/ui/ja/card/) · [JsonViewer](https://framework.hai-infra.com/ui/ja/json-viewer/) · [DataTable](https://framework.hai-infra.com/ui/ja/data-table/) · [Accordion](https://framework.hai-infra.com/ui/ja/accordion/) · [MasterDetail](https://framework.hai-infra.com/ui/ja/master-detail/) · [TreeView](https://framework.hai-infra.com/ui/ja/tree-view/) · [LogViewer](https://framework.hai-infra.com/ui/ja/log-viewer/) · [Timeline](https://framework.hai-infra.com/ui/ja/timeline/) · [Tabs](https://framework.hai-infra.com/ui/ja/tabs/) · [Pagination](https://framework.hai-infra.com/ui/ja/pagination/) · [Breadcrumb](https://framework.hai-infra.com/ui/ja/breadcrumb/) · [Steps](https://framework.hai-infra.com/ui/ja/steps/) · [Skeleton](https://framework.hai-infra.com/ui/ja/skeleton/) · [Empty](https://framework.hai-infra.com/ui/ja/empty/) · [Result](https://framework.hai-infra.com/ui/ja/result/) · [PageHeader](https://framework.hai-infra.com/ui/ja/page-header/)

<a id="datatable-options"></a>

#### データテーブルの列と並べ替え

キーが `At` または `_at` で終わる数値は、時刻を表すミリ秒値として表示します。その他の数値は受け取った値を表示します。独自の書式には列の `render` を使います。

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `columns[].key` | `keyof T` / `string` | 必須 | 表示と並べ替えに使うフィールド。 |
| `columns[].label` | `string` | 必須 | 列見出しに表示する文言。 |
| `columns[].width` | `string` | 自動 | `8rem` などの CSS 幅を指定。 |
| `columns[].align` | `left` / `center` / `right` | テーブルのスタイルを継承 | セルの水平方向の配置。 |
| `columns[].sortable` | `boolean` | 無効 | 列見出しのクリックで並べ替えを有効にします。`onsort` がなければ現在の `data` だけを並べ替えます。 |
| `columns[].render` | `(item: T) => string` | フィールドの値 | 行全体を受け取りセルの文言を整形します。`cell` スニペットがある場合はそちらで描画します。 |
| `columns[].onclick` | `(item: T) => void` | 未設定 | この列のセルをクリックすると対象行を受け取ります。 |
| `selection` | `single` / `multiple` | 無効 | 左端に単一または複数選択列を追加します。見出しは現在のページの選択可能な行のみを切り替え、一部選択にも対応します。 |
| `selectedKeys` | `(string \| number)[]` | `[]` | `bind:selectedKeys` で別ページのキーも保持します。`keyField` は一意で安定した文字列または数値にします。行選択は表の設定に保存されません。 |
| `isRowSelectable` | `(row: T) => boolean` | すべて選択可能 | `false` を返すとその行を無効にし、一括選択から除外します。 |
| `onselectionchange` | `(keys) => void` | 省略可 | 変更のたびに選択キーの全件を受け取ります。チェック操作では `onrowclick` は発生しません。 |
| `preferencesKey` | `string` | 省略または空文字で無効 | 表ごとに固定のキーを指定すると、見出しの「列の設定」が有効になり、並べ替え、列順、表示・非表示をブラウザーに保存します。[保存例](../data/ui.ja.md#table-preferences) |
| `sortKey / sortDir` | `string` / `asc` / `desc` / `null` | 未設定 | `onsort` がある場合に現在の並べ替えを制御します。 |
| `onsort` | `(key, dir) => void` | コンポーネントが現在のデータを並べ替え | 指定するとホストが並べ替え要求を受け取り、新しいデータを渡します。コンポーネントはその順序を保持します。 |

クライアントでのマウント時とキーの変更時に設定を復元します。列の `key` は文字列に変換した後も一意になるようにします。削除済みの列は無視し、新しい列は定義順に末尾へ追加します。ブラウザーが保存を拒否した場合も、その画面内では変更が反映されます。

制御モードではホストが渡す `sortKey` と `sortDir` が優先されます。`sortKey` が未指定で、保存された列が引き続き並べ替え可能な場合、復元のために `onsort(key, dir)` が一度呼ばれます。追加の検索が発生することがあります。

<a id="table-sort-storage"></a>

#### 初回のリクエストで並べ替えを復元する

サーバーでページ分割するユーザー一覧では、最初のリクエストの前にクライアントで保存済みの並べ替えを読み取ります。明示的な指定があれば優先します。リクエストと表の `sortKey`、`sortDir` に同じ列と方向を渡し、`DataTable` には読み取りと同じ `preferencesKey` を指定します。

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.readTableSort` | 並べ替えを読み取る | 表のキーと並べ替え可能な列の配列。どちらも必須 | 有効な場合は `{ key, dir }`。未設定、不正な値、対象外の列、読み取り不可の場合は `undefined` | `ui.readTableSort('users', ['username', 'createdAt'])` |
| `ui.clearTableSort` | 並べ替えだけを解除する | 表のキー。必須 | 書き込みに成功すると `true`。空のキーまたは書き込み失敗時は `false` | `ui.clearTableSort('users')` |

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

リセット時は戻り値で先頭ページを再取得し、表の見出しも更新します。保存できない場合も現在の検索には既定の並べ替えを適用できます。並べ替えを解除しても列順と表示設定は残ります。列の初期化では並べ替えが残ります。[保存例](../data/ui.ja.md#table-preferences)も参照してください。

<a id="table-details"></a>

#### 親子テーブルと列の集計

親表と各子表で `data` と `loadPage` を個別に選べます。配列と `pagination` を渡すとソート後にページを切り出します。`loadPage({ page, pageSize, sortKey, sortDir, signal })` を指定するとこちらが優先され、`Promise<{ items, total }>` を返します。`total` は絞り込み後の総件数です。関数の参照を固定し、要求に `signal` を渡し、サーバー側で権限とソート項目を検証します。展開時に子表をマウントし、閉じると要求を中止します。失敗時は表ごとに再試行でき、古い応答は無視されます。

非同期では内蔵ページャーが既定で有効です。`bind:page` は 1 から始まり、`bind:pageSize` は既定で 10 件です。並び順または件数の変更で先頭に戻ります。`pagination` には `showTotal`、`showPageInfo`、`showFirstLast`、`showJumper`、`showSizeChanger`、`pageSizeOptions`、`labels` を指定できます。外部分頁の場合は `pagination={false}` にします。子表は明示的に指定しない限り親の `density` を継承します。`compact / normal / comfortable` に応じてボタン、文字、件数選択、ページ入力が `xs / sm / md` となり、件数は変わりません。

`defaultExpanded` と `showExpandAll` の既定値は `false` です。前者は初めて表示する対象行を開きます。空配列を含む明示的な `expandedKeys` を優先します。後者の二重矢印は `isRowExpandable` を尊重し、現在のページの対象行だけを開閉します。同じ表では手動で閉じた状態を並べ替えやページ移動後も維持します。子表の破棄後もページや並び順を保つには親キーごとに値を保持します。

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

`rowDetail(row)` に子テーブルとページ送りを配置します。親行ごとに一意の文字列または数値キーを使い、子テーブルのページ、並べ替え、読み込み状態をキー別に保持します。`bind:expandedKeys` で展開行を指定し、`isRowExpandable` で明細のない行を除外します。`onexpandedchange` は展開中の全キーを返すので、新しく開いた行のデータを取得できます。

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
  columns={[{ key: 'id', label: '注文', aggregate: 'count' }]}
  isRowExpandable={order => order.items.length > 0}>
  {#snippet rowDetail(order)}
    {const page = $derived(pages[order.id] ?? 1)}
    <DataTable keyField="sku" data={order.items.slice((page - 1) * 2, page * 2)}
      columns={[{ key: 'sku', label: '商品' },
        { key: 'qty', label: '数量', sortable: true, aggregate: ['sum', 'avg'] }]}>
      {#snippet actions(item)}
        <Button onclick={() => onview(item.sku)}>表示</Button>
      {/snippet}
    </DataTable>
    <Pagination {page} pageSize={2} total={order.items.length}
      onchange={next => pages[order.id] = next} />
  {/snippet}
</DataTable>
```

`striped` は既定で有効です。交互の背景色は親行だけで決まり、明細、子テーブル、集計行の影響を受けません。`striped={false}` で無効にできます。

`columns[].aggregate` には集計方法を一つまたは配列で指定できます。`page` では `data` の表示列の元の値を集計します。`count` は null、undefined、空白文字列、非有限数を除き、ゼロと真偽値も数えます。`sum`、`avg`、`min`、`max` は有限数のみを対象とし、該当する数値がなければ「—」を表示します。

![工数とポイントのページ集計](../images/ui-table-aggregates.ja.png)

大きなテーブルは `maxHeight="23rem"` で高さを制限すると、スクロール中もヘッダーと集計行を確認できます。`showDensity` でヘッダーに行間メニューを表示し、`bind:density` で `compact`、`normal`、`comfortable` を取得します。`Pagination` でページと件数を管理し、件数変更時は先頭ページに戻します。`data` には現在のページ分だけを渡します。

![1 万件のうち 25 件ずつ表示](../images/ui-table-large.ja.png)

<a id="table-selection"></a>

#### ページをまたぐ選択と一括操作

ヘッダーの既定の選択範囲は現在のページです。絞り込み結果の選択可能な全キーを `allSelectableKeys` に渡します。1 ページを全選択して「全 6 件を選択」を押すか、ヘッダーメニューで操作できます。「このページを解除」では他のページの選択が残ります。全解除は現在の検索結果のキーだけが対象です。

サーバーでページ分割する場合、ページ変更時は `data` を更新して `selectedKeys` を保持します。条件や権限の変更時は対象キーを更新し、他のページの選択不可の行も除外します。`isRowSelectable` は渡された行を確認します。全キーが取得できない場合は現在のページだけを対象にします。一括操作と権限の確認はアプリ側で行います。

![2 ページにわたる 6 件の選択](../images/ui-component-table-selection.ja.png)

ヘッダーと集計行は `bind:selectionScope` を共有します。集計行で範囲を変更しても選択行は変わりません。個々のチェックに関係なく、現在のページ（`page`）か検索結果全体（`all`）を集計します。選択機能を使わず `loadAggregates` のみを指定することもできます。

`all` では `loadAggregates({ columns, signal })` に表示中の集計列（例 `[{ key: "hours", methods: ["sum", "avg"] }]`）が渡されます。条件、列、中止シグナルをアプリの API に渡します。一覧と同じ権限と検索条件でページ指定なしで集計し、`{ hours: { sum: 84, avg: 14 } }` の形で返します。条件、アカウント、データの変更時は `aggregateKey` を更新し、ページ移動時は維持します。再取得やページ内への切り替えで古いリクエストを中止します。失敗時は再試行でき、未設定時は案内、欠損値は「—」を表示します。次の例では 6 件のデータで非同期 API を再現します。

```svelte
<script lang='ts'>
  import { DataTable, Pagination } from '@h-ai/ui'
  const rows = [4, 6, 8, 12, 24, 30].map((hours, id) => ({ id, hours }))
  let page = $state(1)
  let selectedKeys = $state<(number | string)[]>([])
  let selectionScope = $state<'page' | 'all'>('page')
</script>

<DataTable data={rows.slice((page - 1) * 3, page * 3)} keyField="id"
  columns={[{ key: 'id', label: 'ID' }, { key: 'hours', label: '工数', align: 'right', aggregate: ['sum', 'avg'] }]}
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

#### 管理画面でのコンポーネントの組み合わせ

`TreeNode.icon` にアイコンのクラス名、または選択・展開状態を受け取る Svelte スニペットを指定できます。アイコンと名前で選択し、矢印で開閉します。方向キーで移動し、Enter または Space で選択します。名前と説明を検索でき、解除すると展開状態が戻ります。`id` はツリー内で一意にし、本文は `item` で変更できます。

- **ダッシュボードと権限の集計** ダッシュボードの `MetricCard` には件数を表示し、権限があれば一覧へのリンクを付けます。権限画面では該当総数とページ内の件数を分け、`Popover` に現在のページのリソース別、操作別の内訳を表示します。
- **ロールと権限** ロールの詳細で `TreeView` を使って権限を検索します。`MasterDetail` には選んだグループの権限が表示されます。グループを切り替えても付与済みの権限は変わりません。
- **ユーザーと監査記録** `filterSummary` に適用済みの条件とその出所を、`resultCount` に該当件数を表示します。条件を一つ解除しても、ほかの入力内容は次の検索まで保持します。
- **ログの閲覧** `DataTable` で現在のページの行を選択し、`Drawer` 内の `LogViewer` で古い順に読みます。検索結果の更新時には選択を解除します。概要には詳細の原文、リソースのクエリ文字列、フラグメントを含めません。

![中国語版管理画面の権限ディレクトリとロールの詳細](../images/ui-admin-roles.png)

<a id="pagination-options"></a>

#### ページ移動欄のフィールド

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `page / total` | `number` | 呼び出し元が指定 | 現在のページ番号と該当する全件数。ページ番号は 1 から始まります。 |
| `pageSize` | `number` | `10` | ページ数の計算に使います。 |
| `showTotal / showPageInfo / showFirstLast` | `boolean` | `true` | 総件数、ページ情報、先頭・最終ページボタンをそれぞれ表示します。 |
| `showJumper / showSizeChanger` | `boolean` | `false` | ページ移動用の入力欄とページサイズセレクターをそれぞれ表示します。 |
| `pageSizeOptions` | `number[]` | `[10, 20, 50, 100]` | ページサイズセレクターが表示される場合だけ選択肢に使います。 |
| `labels` | `PaginationProps["labels"]` | 現在のコンポーネントの翻訳 | ページ移動欄の文言を上書きします。`total` に `{count}`、`pageSize` に `{size}`、`pageInfo` に `{page}` と `{total}` を使えます。 |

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

表の初期表示は Bex、Ada です。Name を一度クリックすると Ada、Bex の順になります。全 5 ページで、3 ページ目に移動すると `3` が表示されます。

#### 利用例：記録を表示してページを切り替える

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

ACP コントロールとフィードバックコンポーネントにも `data-*` 属性を渡せます。`AcpStopButton` はボタン、`FeedbackForm` はフォーム、`FeedbackModal` は `dialog` 要素に属性を引き継ぎます。

<a id="mobile"></a>

### モバイル操作：モバイル部品

移動、操作シート、更新ジェスチャー、ページ分割された一覧をモバイル画面に組み込みます。

#### インターフェース一覧

[ActionSheet](https://framework.hai-infra.com/ui/ja/action-sheet/) · [AppBar](https://framework.hai-infra.com/ui/ja/app-bar/) · [BottomNav](https://framework.hai-infra.com/ui/ja/bottom-nav/) · [InfiniteScroll](https://framework.hai-infra.com/ui/ja/infinite-scroll/) · [PullRefresh](https://framework.hai-infra.com/ui/ja/pull-refresh/) · [SafeArea](https://framework.hai-infra.com/ui/ja/safe-area/) · [SwipeCell](https://framework.hai-infra.com/ui/ja/swipe-cell/)

#### 利用例：モバイルの移動・更新・読み込みを処理する

移動、操作シート、スワイプ操作の項目はアプリが提供します。`loadMore` は次ページを一覧に追加し、最終ページを取得したら `hasMore` を `false` にします。`refresh` は最初のページを取得し直します。ページ全体と独立した一覧のどちらでも、末尾付近で追加取得が始まります。

<a id="workspace"></a>

### ワークスペースと設定：レイアウト

見出し、操作、内容をワークスペースに配置し、検索条件はページの状態として保持します。

#### インターフェース一覧

[SettingsModal](https://framework.hai-infra.com/ui/ja/settings-modal/) · [SettingsLayout](https://framework.hai-infra.com/ui/ja/settings-layout/) · [WorkspaceLayout](https://framework.hai-infra.com/ui/ja/workspace-layout/) · [FilterBar](https://framework.hai-infra.com/ui/ja/filter-bar/) · [TableToolbar](https://framework.hai-infra.com/ui/ja/table-toolbar/) · [WorkspaceSidebar](https://framework.hai-infra.com/ui/ja/workspace-sidebar/) · [WorkspaceLink](https://framework.hai-infra.com/ui/ja/workspace-link/) · [WorkspaceNavigation](https://framework.hai-infra.com/ui/ja/workspace-navigation/)

<a id="workspace-navigation"></a>

#### 業務アプリにワークスペースのナビゲーションを追加する

`WorkspaceSidebar` の `header`、`children`、`footer` にブランド、ナビゲーション、固定操作を配置します。`nav` 直下のリンクには現在のページを示す `aria-current="page"` または現在のグループを示す `aria-current="true"` を設定します。幅と折りたたみはアプリと `SplitPane` で管理します。狭い画面では同じメニューを `Drawer` で利用できます。

コンテンツを `WorkspaceNavigation` で囲み、`children(navigation)` の引数を `WorkspaceLayout` に渡します。権限の確認と URL の解決はアプリで行い、上位リンクは最初の許可済みページに向けます。既存の `WorkspaceLayout.navigation` も利用できます。`WorkspaceLink` には `href`、`label`、任意の `description`、`icon`、`layout="tile"` を指定できます。

| 入力 | 使い方 |
| --- | --- |
| `items: readonly WorkspaceNavigationItem[]` | ページは `{ label, href }`、グループは `{ label, children }` です。URL と同階層のグループ名は一意にします。空グループは除外されます。 |
| `label: string`、`current?: string` | セクション名と現在の URL。必要なクエリやハッシュを含む `href` と一致した場合に現在地を示します。 |
| `mode?` | 既定の `auto` は権限、階層、実測幅で決まります。`horizontal` はグループ名を含めて横並び、`vertical` は縦並び、`tree` は開閉と検索に対応します。[選び方](../design/README.ja.md#navigation) |
| `children?`、`footer?` | コンテンツ付きの場合はサイドバーを開閉・リサイズでき、コンテナ幅が 640 CSS px 未満ならドロワーを使います。省略時はメニューのみです。既存ドロワー内で `vertical` または `tree` を使えます。`footer` はサイドバー下部に表示します。 |
| `onselect?: (href: string) => void` | 外部ドロワーを閉じるときに使います。移動はリンクが担当します。`class` は外枠、`data-*` はナビゲーション、各ページの属性はリンクに渡します。 |

例は注文ページです。実際にはルートから `current` を求め、ラベルを翻訳します。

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

#### 利用例：絞り込みと一覧をワークスペースに配置する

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

### 操作結果の通知：`toast`、`messageBox`

操作結果、エラー、確認を共通の表示領域に渡します。返された ID で個別の通知を削除できます。

#### インターフェース一覧

[Alert](https://framework.hai-infra.com/ui/ja/alert/) · [ToastContainer](https://framework.hai-infra.com/ui/ja/toast-container/) · [ErrorPage](https://framework.hai-infra.com/ui/ja/error-page/)

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.useToastFeedback(message, variant?)` | 状態の変化を共通通知領域に表示 | `message` は翻訳済みの文言または空値を返す関数です。`variant` の既定値は `error`。 | `void; source-owned toast lifecycle` | `ui.useToastFeedback(() => ui.errorMessage(error))` |
| `ui.notifySuccess(message, duration?)` | 成功した操作を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `toast ID string` | `ui.notifySuccess(m.saved())` |
| `ui.notifyInfo(message, duration?)` | 情報を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `toast ID string` | `ui.notifyInfo(m.loading())` |
| `ui.notifyWarning(message, duration?)` | 対応が必要な注意を通知 | `message` は翻訳済みの警告です。`duration` は閉じるまでのミリ秒数で、既定は 5000、0 なら表示を保持します。 | `toast ID string` | `ui.notifyWarning(m.warning())` |
| `ui.notifyError(error, fallback?, duration?)` | 安全なエラーメッセージを表示 | `error` から表示可能な文言と追跡 ID を抽出します。`fallback` は表示可能な文言がない場合の翻訳済みテキストです。`duration` の既定は 5000 ms で、0 なら表示を保持します。 | `toast ID string; internal exception text hidden` | `ui.notifyError(error, m.retry())` |
| `ui.errorMessage(error, fallback?)` | 利用者に表示できるメッセージを取得 | `error` は表示できる文言を取り出すエラー、`fallback` は取り出せない場合の翻訳済みテキストです。 | `safe localized string` | `ui.errorMessage(error, m.retry())` |
| `ui.toast.add(props)` | 通知を追加 | `props` は本文、種類、表示時間、位置、閉じ方を指定します。[通知のフィールド](#toast-options)を参照。 | `string item ID` | `ui.toast.add({ message: m.saved(), variant: "success" })` |
| `ui.toast.success(message, duration?)` | 成功を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.toast.success(m.result())` |
| `ui.toast.info(message, duration?)` | 情報を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.toast.info(m.result())` |
| `ui.toast.warning(message, duration?)` | 注意を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.toast.warning(m.result())` |
| `ui.toast.error(message, duration?)` | 安全なエラーを通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.toast.error(m.result())` |
| `ui.toast.remove(id)` | ID で通知を削除 | `id` は通知の作成時に返る識別子で、操作対象の通知を指定します。 | `void` | `ui.toast.remove(id)` |
| `ui.toast.clear()` | すべての通知を削除 | 引数はありません。 | `void` | `ui.toast.clear()` |
| `ui.message.add(options)` | 通知を追加 | `options` は翻訳済み本文、または本文、種類、表示時間、閉じ方を指定するオブジェクトです。[メッセージのフィールド](#message-options)を参照。 | `string item ID` | `ui.message.add({ message: m.saved(), type: "success" })` |
| `ui.message.success(message, duration?)` | 成功を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.message.success(m.result())` |
| `ui.message.info(message, duration?)` | 情報を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.message.info(m.result())` |
| `ui.message.warning(message, duration?)` | 注意を通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.message.warning(m.result())` |
| `ui.message.error(message, duration?)` | 安全なエラーを通知 | `message` は表示する翻訳済み本文です。`duration` は自動で閉じるまでのミリ秒数で、既定は 3000、0 なら表示を保持します。 | `string item ID` | `ui.message.error(m.result())` |
| `ui.message.remove(id)` | ID で通知を削除 | `id` は通知の作成時に返る識別子で、操作対象の通知を指定します。 | `void` | `ui.message.remove(id)` |
| `ui.message.clear()` | すべての通知を削除 | 引数はありません。 | `void` | `ui.message.clear()` |
| `ui.toast.pause(id)` | 自動消去を一時停止 | `id` は通知の作成時に返る識別子で、操作対象の通知を指定します。 | `void` | `ui.toast.pause(id)` |
| `ui.toast.resume(id)` | 自動消去を再開 | `id` は通知の作成時に返る識別子で、操作対象の通知を指定します。 | `void` | `ui.toast.resume(id)` |
| `ui.messageBox.confirm(options)` | 確認またはキャンセルを待つ | `options` は翻訳済み本文、またはタイトル、ボタン、閉じ方を設定するオブジェクトです。[ダイアログのフィールド](#message-box-options)を参照。 | `Promise<boolean>; host handles confirmation/cancellation` | `ui.messageBox.confirm({ message: m.confirm() })` |
| `ui.messageBox.alert(options)` | 確認操作を待つ | `options` は翻訳済み本文、またはタイトル、ボタン、閉じ方を設定するオブジェクトです。[ダイアログのフィールド](#message-box-options)を参照。 | `Promise<boolean>; host handles confirmation/cancellation` | `ui.messageBox.alert({ message: m.confirm() })` |

<a id="toast-options"></a>

##### 通知の設定

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `message` | `string` | 必須 | 通知に表示する翻訳済み本文。 |
| `variant` | `Variant` | `info` | 通知の見た目を指定します。 |
| `duration` | `number` | `3000` ms | 表示時から計測します。0 は自動で閉じません。 |
| `position` | `top-right` / `top-center` / `top-left` / `bottom-right` / `bottom-center` / `bottom-left` | `bottom-right` | 通知の位置を上下・左中右の組み合わせから選びます。キューは共通です。 |
| `dismissible` | `boolean` | `true` | 手動で閉じるボタンの表示を切り替えます。 |
| `traceId` | `string` | 未設定 | 公開可能な追跡 ID があると、利用者が展開して ID を確認できます。 |

<a id="message-options"></a>

##### メッセージのフィールド

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `message` | `string` | 必須 | 表示する翻訳済みメッセージ。文字列を直接渡すと本文になります。 |
| `type` | `info` / `success` / `warning` / `error` | `info` | 共通キュー内のこのメッセージの見た目を選びます。 |
| `duration` | `number` | `3000` ms | 自動で閉じるまでのミリ秒数。0 は自動で閉じません。 |
| `closable` | `boolean` | `true` | 手動で閉じるボタンの表示を切り替えます。 |

<a id="message-box-options"></a>

##### 確認ダイアログのフィールド

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `message` | `string` | 必須 | ダイアログ本文。文字列を直接渡すと本文になり、HTML タグも文字として表示します。 |
| `title` | `string` | 現在の言語のタイトル | タイトルを上書きします。 |
| `type` | `confirm` / `alert` | メソッドで設定 | メソッドで選んだモードを上書きします。キャンセルボタンの表示は `showCancel` で指定します。 |
| `iconType` | `info` / `success` / `warning` / `error` | 確認は `warning`、通知は `info` | 本文の横に表示するアイコンを上書きします。 |
| `confirmText` | `string` | 現在の言語の確認ラベル | 確認ボタンのラベルを上書きします。 |
| `cancelText` | `string` | 現在の言語のキャンセルラベル | キャンセルボタンが表示される場合に使います。 |
| `confirmVariant` | `default` / `primary` / `warning` / `error` | `primary` | 確認ボタンの見た目を指定します。 |
| `showCancel` | `boolean` | 確認は `true`、通知は `false` | キャンセルボタンの表示を切り替えます。 |
| `closeOnClickModal` | `boolean` | `true` | 背景のクリックで閉じる操作を開始するか指定します。 |
| `showClose` | `boolean` | `true` | 右上の閉じるボタンを表示するか指定します。 |
| `beforeClose` | `MessageBoxOptions["beforeClose"]` | 未設定 | 確認・キャンセル・閉じる操作と、読み込み状態を変更できるインスタンスを受け取ります。`false` を返すか非同期に解決すると表示を継続します。 |

#### 利用例：操作結果を表示して通知を管理する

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

#### 利用例：警告を閉じるまで表示する

```ts
import { ui } from '@h-ai/ui/toast'

export function warn(message: string) {
  return ui.toast.add({ message, variant: 'warning', duration: 0 })
}
```

警告はアプリで指定した位置に表示され、手動で閉じるまで残ります。

#### 利用例：保存後に短い通知を表示する

```ts
import { ui } from '@h-ai/ui'

const id = ui.message.add({ message: '2 件を保存しました', type: 'success', duration: 2000 })
```

通知 ID が返り、成功メッセージが 2 秒で消えます。

#### 利用例：利用者に確認する

例の実行前に、ルートレイアウトに `MessageBoxContainer` を配置します。

```ts
import { ui } from '@h-ai/ui'

const accepted = await ui.messageBox.confirm({
  message: '下書き 2 件を送信しますか？',
  closeOnClickModal: false,
})
```

背景をクリックしても開いたままです。確認を押すと `accepted` は `true`、キャンセルでは `false` になります。

<a id="auth"></a>

### ログインと権限 UI：認証部品

フォームは資格情報を集め、ホストの認証処理を呼び出します。公開ポリシーで選択肢を表示し、サーバーで認証します。

#### インターフェース一覧

[AuthPanel](https://framework.hai-infra.com/ui/ja/auth-panel/) · [AuthShell](https://framework.hai-infra.com/ui/ja/auth-shell/) · [LoginForm](https://framework.hai-infra.com/ui/ja/login-form/) · [RegisterForm](https://framework.hai-infra.com/ui/ja/register-form/) · [ForgotPasswordForm](https://framework.hai-infra.com/ui/ja/forgot-password-form/) · [ResetPasswordForm](https://framework.hai-infra.com/ui/ja/reset-password-form/) · [ChangePasswordForm](https://framework.hai-infra.com/ui/ja/change-password-form/) · [PasswordInput](https://framework.hai-infra.com/ui/ja/password-input/) · [ReauthenticationDialog](https://framework.hai-infra.com/ui/ja/reauthentication-dialog/) · [PermGuard](https://framework.hai-infra.com/ui/ja/perm-guard/) · [UserProfile](https://framework.hai-infra.com/ui/ja/user-profile/) · [SessionRecoveryDialog](https://framework.hai-infra.com/ui/ja/session-recovery-dialog/) · [SensitiveOperationsForm](https://framework.hai-infra.com/ui/ja/sensitive-operations-form/)

ログインエラーは `@h-ai/ui/i18n` の `ui.authErrorMessage(error)` で表示します。未登録、認証情報の誤り、無効なアカウントには共通で「ユーザー名またはパスワードが正しくないか、アカウントを利用できません。」と表示します。

登録時に `USER_ALREADY_EXISTS`（HTTP 409）と `error.ext.field` が返ると、`AuthPanel` は対象のユーザー名、メールアドレス、電話番号の入力欄に翻訳済みの案内と追跡 ID を表示します。対象の指定がない場合や画面にない項目の場合は共通の案内を表示します。

`UserProfile.onsubmit` は全項目が任意の `UserProfileSubmitData` を受け取ります。表示中の項目のうち変更した値だけが含まれ、空文字列は値の消去を表します。変更がなければ呼び出されません。保存できたら `true` を返して編集を終了します。`false` を返すか例外が発生すると下書きが残り、例外の場合は通知も表示されます。キャンセルすると `user` の保存済みの値に戻ります。

`UserProfile` は画像選択時に `onavatarchange(file)` を呼びます。`avatarUploadUrl` を指定すると `onavatarchange(file, avatarUploadUrl)` を呼びます。ファイルと送信先の検証、アップロードはアプリが担当します。

`LoginForm` は再送可能時刻までの残り秒数を表示し、期限到達時またはアンマウント時にタイマーを止めます。再送の可否はサーバーが判定します。

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.matchPermission(required, userPermissions)` | 表示用の権限を照合 | `required` は画面操作に必要な権限、`userPermissions` は現在の利用者に付与された権限キーの一覧です。 | `boolean; not server authorization` | `ui.matchPermission("orders:read", ["orders:*"])` |
| `ui.setPermissionContext(getPermissions)` | 子部品に現在の権限を提供 | `getPermissions` は現在の権限キーを返す関数です。コンポーネントの初期化時に設定します。 | `void` | `ui.setPermissionContext(() => user.permissions)` |
| `ui.usePermission()` | 現在の権限コンテキストを取得 | `none; component initialization only` | `PermissionContext with hasPerm/hasAnyPerm/hasAllPerms` | `ui.usePermission()` |
| `ui.createSensitiveActions(options)` | 指定した重要操作の再認証を要求 | `options` には追加認証を行う `reauthenticate` と、公開ポリシーを読み取る任意の `publicConfig` を渡します。 | `SensitiveActions: configure/authorize/submit/cancel` | `ui.createSensitiveActions(actions)` |
| `ui.createSessionRecovery()` | 同じ利用者の再ログインを管理 | `none; configure public config and current user afterward` | `SessionRecovery controller` | `ui.createSessionRecovery()` |

<a id="external-login"></a>

OAuth2 のみでもログイン失敗を通知します。複数方式の場合はログインフォームが通知を担当します。[AuthPanel の操作例](https://framework.hai-infra.com/ui/ja/auth-panel/)で架空のアカウントを使い、ディレクトリの選択、連携、キャンセルを試せます。

#### 利用例：ログイン画面で社内ディレクトリまたは GitLab を選ぶ

[IAM 公開設定](../data/iam.ja.md#response-public-config)と [API Client の認証操作](api-client.ja.md#auth-actions)を `AuthPanel` に渡します。`config.externalProviders` から名前と ID を取得します。ディレクトリを選ぶと `actions.login` に `method: 'ldap'` と `providerId` を渡します。GitLab では `actions.startOAuth2` を呼び、検証値を現在のタブに保存して移動します。戻ったら検証値を読み取って削除し、`actions.loginWithOAuth2` を呼びます。

`bindingRequired` が返ると同名アカウントのパスワード入力欄を表示します。`actions.bindExternal` の成功後にログイン完了を通知します。 [外部ログインと同名アカウント連携](iam.ja.md#external-login)

#### 利用例：公開ポリシーと認証処理をページに接続する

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

#### 利用例：公開認証設定から規約を表示する

```yaml
agreements:
  showOnRegister: true
  showOnLogin: false
  userAgreementMarkdown: |

    **利用規約**

    - 認証情報を大切に管理してください。
  privacyPolicyMarkdown: |

    登録情報は管理に、セッションは認証に使用します。
  # userAgreementUrl: https://example.com/terms
  # privacyPolicyUrl: https://example.com/privacy
```

#### 利用例：パスワードの値をバインドする

```svelte
<script>
  import { PasswordInput } from '@h-ai/ui'

  let password = $state('')
</script>

<PasswordInput
  value={password}
  oninput={(e) => { password = e.currentTarget.value }}
  placeholder='パスワードを入力'
  showStrength
/>
```

#### 利用例：任意の追加認証を組み込む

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

### ファイル選択とアップロード：ストレージ部品

ファイル選択後に uploadHandler を呼び、画像部品は成功時に URL を更新します。保存先はアプリが管理します。

#### インターフェース一覧

[FileUpload](https://framework.hai-infra.com/ui/ja/file-upload/) · [ImageUpload](https://framework.hai-infra.com/ui/ja/image-upload/) · [AvatarUpload](https://framework.hai-infra.com/ui/ja/avatar-upload/) · [FileList](https://framework.hai-infra.com/ui/ja/file-list/)

#### 利用例：ファイルを選んでアップロード処理に渡す

`FileUpload` では `onchange` で選択済みのファイルを受け取ります。フォームに空のファイルは送信されません。`uploadHandler(file, { signal, onProgress })` から実際のリクエストに `signal` を渡し、`{ url?, response? }` を返します。画像とアバターには表示可能な `url` が必要です。ハンドラーを省略するとファイルは選択のみとなり、画像はローカルでプレビューされます。[ブラウザーからのアップロード例](storage.ja.md#browser-files)

転送の失敗やハンドラーによる中断後は `FileUpload` で再試行できます。サイズや形式が合わない場合は選び直してください。一覧の消去、項目の削除、アンマウント時に該当する待機中と実行中のリクエストを取り消します。画像とアバターは最新の有効な結果だけを反映します。

転送完了後に `onupload` が失敗してもアップロード済みの状態は維持され、`onerror` に後続処理の失敗が通知されます。保存済みの結果を使ってアプリ側の処理だけを再試行できます。

<a id="file-preview"></a>

#### 利用例：閲覧権限のある PDF をプレビューする

`FileList` に `type: 'application/pdf'` とファイル URL を含む認可済みのレコードを渡します。組み込みプレビューは同一オリジンの HTTP(S)、CORS で読み取れる URL、同一オリジンの Blob URL に対応します。応答には `application/pdf` と有効な PDF ヘッダーが必要です。ファイルの上限は 20 MiB です。ファイルを直接返す URL を指定します。ページを順にキャンバスに描画し、閉じると取得処理と描画リソースを解放します。取得や描画に失敗した場合はプレビューを再試行できます。アプリ独自のプレビューで表示する場合は `onpreview(file)` を使います。

<a id="crypto"></a>

### 暗号化結果の表示：暗号部品

実際の計算結果を表示し、部品は鍵を保持せず署名検証もしません。

#### インターフェース一覧

[EncryptedInput](https://framework.hai-infra.com/ui/ja/encrypted-input/) · [HashDisplay](https://framework.hai-infra.com/ui/ja/hash-display/) · [SignatureDisplay](https://framework.hai-infra.com/ui/ja/signature-display/)

#### 利用例：実際の暗号文・要約・検証結果を表示する

アプリが計算した暗号文、要約、検証結果を表示します。EncryptedInput の暗号化処理は onencrypt で渡します。

<a id="documents"></a>

### 文書の閲覧・編集・保存：AI コンテンツ

ブラウザーでは長い Markdown の解析と強調表示を Web Worker に渡し、ストリーミング更新をまとめます。複数ページ PDF は DOM を撮影し、OffscreenCanvas を利用できる場合は Worker が改ページ位置を調べて各ページの PNG を作ります。

テキスト、Markdown、表、文書データを表示し、必要に応じて編集、ダウンロード、引用操作に接続します。

#### インターフェース一覧

[MarkdownRenderer](https://framework.hai-infra.com/ui/ja/markdown-renderer/) · [AiDocumentDownloadMenu](https://framework.hai-infra.com/ui/ja/ai-document-download-menu/) · [AiDocumentEditor](https://framework.hai-infra.com/ui/ja/ai-document-editor/) · [AiTableEditor](https://framework.hai-infra.com/ui/ja/ai-table-editor/)

`AiDocumentEditor` のツールバーで `eyebrow` と `metaText` に補足情報、`statusText` に文書の状態、`saveState` に保存結果を表示できます。`onhistory` がある場合は履歴ボタンが表示され、`historyActionLabel`、`versionActionLabel`、既定の翻訳の順に表示名が決まります。

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.parseMarkdown(content, options?)` | Markdown を表示用の安全な HTML に変換 | `content: string` は Markdown 原文です。省略可能な `options: MarkdownParseOptions` は[解析オプション](#markdown-parse-options)を参照。 | `HTML string; raw HTML escaped or allowlisted` | `ui.parseMarkdown("# Hello", { allowHtmlTags: false })` |
| `ui.renderMarkdownDocument(content, options?)` | 本文・見出し・コード情報を解析 | `content: string` は Markdown 原文です。省略可能な `options: MarkdownDocumentParseOptions` は[解析オプション](#markdown-parse-options)を参照。 | `MarkdownRenderResult with outline/codeBlocks/blocks` | `ui.renderMarkdownDocument("# Report", { allowHtmlTags: false })` |
| `ui.isLanguageSupported(lang)` | 構文強調が対応する言語か確認 | `lang` は `typescript` など、確認する言語 ID です。 | `boolean` | `ui.isLanguageSupported("typescript")` |
| `ui.highlightCode(text, lang)` | ソースをエスケープして構文を強調 | `text` はコードの原文、`lang` は強調表示に使う言語規則です。 | `escaped/highlighted HTML string` | `ui.highlightCode("const total = 1", "typescript")` |
| `ui.resolveDocumentMarkdownContent(value, kind?, language?)` | 文書内容を Markdown に整形 | `value` は元の本文です。`kind` の既定は `markdown` で、`code` のときにフェンスで囲み、`language` を言語ラベルに使います。 | `Markdown string with a safe fence length` | `ui.resolveDocumentMarkdownContent("const x = 1", "code", "ts")` |
| `ui.resolveDocumentDownloadActions(actions?)` | 文書のダウンロード選択肢を解決 | `actions` はダウンロードメニューに表示する項目です。省略か空配列の場合は Word、PDF、Markdown を表示します。[ダウンロードのフィールド](#document-download-options)を参照。 | `AiDocumentResolvedDownloadAction[]` | `ui.resolveDocumentDownloadActions([{ id: "markdown", label: "Markdown" }])` |
| `ui.downloadAiDocument(request)` | 選択した形式で文書をダウンロード | `request` はダウンロード操作、本文、ファイル名、元データの形式を指定します。[ダウンロードのフィールド](#document-download-options)を参照。 | `Promise<void>; browser failure rejects, SSR does nothing` | `ui.downloadAiDocument({ actionId: "markdown", content: "# Report", filename: "report.md" })` |

<a id="document-download-options"></a>

#### ダウンロードメニューと出力のフィールド

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `actions[].id` | `string` | 必須 | 組み込みの `word`、`pdf`、`markdown`、またはホスト独自の操作を選びます。 |
| `actions[].label` | `string` | 組み込み名または ID | メニューの表示名を上書きします。 |
| `actions[].badgeLabel` | `string` | 組み込み略称または ID 先頭 4 文字を大文字化 | 短いバッジラベルを上書きします。 |
| `request.actionId` | `string` | 必須 | 直接ダウンロードに使う組み込みエクスポーターを選びます。 |
| `request.content` | `string` | 必須 | ファイルに書き込む Markdown、文書本文、またはコードです。 |
| `request.title` | `string` | 未設定 | ファイル名を省略した場合の名前や、出力メタデータに使います。 |
| `request.filename` | `string` | 未設定 | タイトルから生成されるファイル名を上書きします。 |
| `request.sourceKind` | `MarkdownSourceKind` | `markdown` | 元データがコードなら `code` を指定します。出力前に Markdown のフェンスで囲みます。 |
| `request.codeLanguage` | `string` | 未設定 | `sourceKind: "code"` の場合にフェンスの言語ラベルになります。 |

```ts
import { ui } from '@h-ai/ui'

const menu = ui.resolveDocumentDownloadActions([{ id: 'raw', label: 'Source' }])
// [{ id: 'raw', label: 'Source', badgeLabel: 'RAW' }]

const markdown = ui.resolveDocumentMarkdownContent('const count = 42', 'code', 'typescript')
// '```typescript\nconst count = 42\n```'
```

独自の操作は `RAW` バッジ付きの 1 項目になり、コードは出力前に言語付きの Markdown コードブロックになります。

<a id="markdown-parse-options"></a>

##### Markdown の解析オプション

どちらのパーサーも `options` を省略でき、必要な項目だけ変更できます。

| 項目 | 既定値 | 動作 |
| --- | --- | --- |
| `enableHighlight` | `true` | コードブロックを強調表示します。 |
| `showCopyButton` | `true` | コードブロックにコピーボタンを表示します。 |
| `breaks` | `true` | 通常の改行に `<br>` を使います。`false` で Markdown の段落規則に従います。 |
| `allowHtmlTags` | `false` | 有効時も許可リスト内の生 HTML のみを表示します。 |
| `showRunButton` | `false` | 文書モードのみ。実行用の入口を表示します。実行はホストが許可します。 |
| `showCodePreviewToggle` | `false` | 文書モードのみ。コードとプレビューの切り替えを表示します。 |
| `codeViewCodeLabel / codeViewPreviewLabel` | `Code / Preview` | 文書モードのみ。切り替えが有効な場合の 2 つのラベルです。 |
| `codePreviewHint` | `''` | 文書モードのみ。言語ラベル横の任意のテキストです。 |

単一行の `json` コードブロックは表示とコピーの際に 2 スペースでインデントします。入力が 65,536 UTF-16 コード単位、ネストが 64 階層、整形後が 262,144 コード単位のいずれかを超える場合や、整形でリテラルやキーが変わる場合は原文を保持します。長いコード行は折り返します。`codeBlocks`、ソースタブ、実行、書き換え位置の特定には常に原文を使います。

#### 利用例：文書を解析してプレビューする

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

#### 利用例：販売数を編集する

販売数の列と1件のレコードを渡します。最初の行の販売数を42から43に変更すると、`ontablechange` に更新後の表全体が渡されます。ホストはそのデータを保存サービスに渡せます。

```svelte
<script lang='ts'>
  import { AiTableEditor, type AiTableData, type AiTableEditorChangePayload } from '@h-ai/ui'

  let tableData = $state<AiTableData>({
    table_columns: [{ key: 'sales', label: '販売数', type: 'number' }],
    table_rows: [{ row_id: 'row-1', sales: 42 }],
  })

  function updateTable({ nextData }: AiTableEditorChangePayload) {
    tableData = nextData
  }
</script>

<AiTableEditor {tableData} editable ontablechange={updateTable} />
```

<a id="private-document-media"></a>

#### 利用例：画像を制限して Markdown 原文の範囲を取得する

非公開文書で `remoteImages={false}` を指定すると本文のレイアウトを保ち、通信が必要な画像を代替テキストで表示します。インラインデータ画像は表示でき、HTML 実行プレビューと Mermaid はソース表示になります。既定値ではネットワーク画像を許可します。

```svelte
<!-- 非公開 Markdown のレイアウトを保ち、通信が必要な画像は代替テキストに置き換えます。 -->
<AiDocumentEditor content={markdown} remoteImages={false} onrewrite={handleRewrite} />
```

書き換えコールバックの `sourceRange` は現在の `content` で確認できる選択範囲です。UTF-16 の開始位置と終了位置、および元テキストを含みます。`**同じ** / **同じ**` の二つ目の語は `[11, 13)` です。アプリは書き換え前に版と元の文字列を再確認します。

<a id="visual-document-edit"></a>

#### 利用例：Markdown を表示し文書を編集する

`editable` を有効にすると `bind:content` で Markdown を随時同期し、文字入力の変換中もカーソルを保持します。`onpreviewinput` と `onpreviewblur` で入力とフォーカス移動を取得できます。生の HTML、追加のメタデータを含むコードフェンス、複雑な構造はソースで編集します。安全に変換できない場合は原文を保持します。保存はアプリ側で行い、[ArtifactWorkspace](#tool-workspaces) でソースとプレビューを切り替えられます。

ツールバーで元に戻す、やり直し、段落の書式、太字、斜体、取り消し線、インラインコード、リスト、引用、リンクを操作できます。「表を挿入」でグリッドから選ぶか、見出しを含む行数と列数を入力します。セルを選ぶと上下に行、左右に列を追加できます。Tab と Shift+Tab でセルを移動し、Esc で本文に戻ります。狭い画面では段落メニューでリストと引用を選び、ごみ箱アイコンから削除メニューを開きます。見出し行と最後の列は保護され、表全体の削除には確認が必要です。Ctrl/Cmd+Z で元に戻し、Ctrl/Cmd+Shift+Z でやり直します。

セルを選んで表の左のメニューから行を、上のメニューから列を操作します。下の「+」で末尾に行を、右の「+」で末尾に列を追加できます。

「コードまたは図を挿入」でブロックを追加するか、既存の標準コードフェンスで「ソースを編集」を選びます。言語の選択と原文のコピーができ、編集を終えると構文が強調表示されます。コードは実行されません。Mermaid のプレビューは入力に合わせて更新され、構文エラーでもソースを保持します。Esc で編集を終了します。変更は下書きに反映されています。`remoteImages={false}` では図を描画せずにソースを編集できます。

```svelte

<MarkdownRenderer content={markdown} fontSize='1.125rem' allowHtmlTags />

<AiDocumentEditor
  title='提案書'
  editable
  bind:content={documentMarkdown}
  fontSize={18}
  allowHtmlTags
  showToolbar
  showOutline={false}
/>
```

<a id="editor-commands"></a>

#### 利用例：ツールバーとスラッシュコマンドの設定

コンポーネントに `size="sm"` を一度指定すると、ツールバー、メニュー、表、ミニマップがすべてコンパクトになります。両コンポーネントで `xs`、`sm`、`md`、`lg`、`xl`、`2xl`、`3xl`、`4xl` を使えます。表では文字サイズ、余白、行の高さが変わります。段落とコードの文字サイズは変わりません。省略時は従来の配置を維持します。ツールバー、コンテキストメニュー、選択メニューを個別に調整する場合は、それぞれ `toolbarSize`、`contextMenuSize`、`selectionMenuSize` を指定します。

単独の文書ではミニマップは標準でオフです。`minimap` を指定すると、1 画面を超える文書の右側に表示範囲を示します。クリック、ドラッグのほか、フォーカス時は上下キー、Page Up、Page Down、Home、End で移動できます。狭い画面では幅を制限します。

編集時は書式バーの末尾にコピーとダウンロードのアイコンが表示されます。タイトル、目次ボタン、ホストの操作は必要に応じて上部に表示されます。読み取り専用のときは上部からコピーやダウンロードができます。独自の配置では `editToolbarActions` に `copy` と `download` を指定し、`toolbarActions={[]}` でタイトル行を非表示にします。

`showToolbar={false}` で両方のバーを非表示にします。`toolbarActions` と `editToolbarActions` でボタンを並べ替え、`[]` で個別に非表示にできます。省略すると標準の配置になります。ヘッダーは `undo`、`redo`、`copy`、`download`、`history`、`close` に対応します。元に戻す、やり直し、履歴、閉じるには対応するコールバックが必要です。書式バーでは `undo`、`redo`、`copy`、`download`、`style`、`bold`、`italic`、`strike`、`code`、`link`、`bulletList`、`orderedList`、`quote`、`block`、`table` を指定できます。

編集可能な本文の行頭または空白の後で `/` を入力し、名前、ID、キーワードで絞り込みます。上下キーで選択し、Enter で実行、Esc で入力を残して閉じます。`/table` と Enter で見出しを含む 3 行 3 列の表を挿入します。標準で `heading1` から `heading4`、`paragraph`、`bulletList`、`orderedList`、`quote`、`codeBlock`、`mermaid`、`image`、`divider` も使えます。コード、リンク、セルの中や IME の変換中は表示しません。`slashActions={[]}` で無効になります。

`/h1` から `/h4` で見出しのレベルを絞り込めます。`/画像` または `/image` で画像の URL と代替テキストを入力し、確定すると Markdown に挿入されます。キャンセルするとコマンドが残ります。`remoteImages={false}` の場合、外部画像は代替テキストで表示し、URL はソースに保持します。

段落の先頭で次の記号を入力してスペースを押します。Ctrl/⌘+Z で記号に戻せます。貼り付けた文字列はそのまま残り、IME の変換中は確定を待ちます。

| 記号 | 結果 |
| --- | --- |
| `#` から `######` | レベル 1 から 6 の見出し |
| `-`、`*`、`+` | 箇条書き |
| `1.`、`7.` | 指定番号から始まる番号付きリスト |
| `>` | 引用 |
| `---` | 区切り線を挿入し、次の段落にカーソルを移動 |

標準メニューの先頭には表、コードブロック、Mermaid 図が並びます。`/code` または `/mermaid` と Enter でソースを編集できます。空の行でバッククォートを 3 つ入力すると、すぐにコードブロックが作成され、ソース欄にフォーカスが移ります。言語を選択でき、Ctrl/⌘+Z で元に戻せます。段落の途中、表、リンク、既存のコードブロック、貼り付け、IME の変換中には実行されません。

どの配列でも組み込み ID と `MarkdownEditorAction` を併用できます。配列内で一意の ID、CSS クラスまたは Svelte スニペットの `icon`、翻訳済みの `label` を指定します。コールバックは現在の Markdown、選択したテキスト、利用可能な場合は `insertText` を受け取ります。次の例ではボタンまたは `/date` で日付をプレーンテキストとして挿入します。

```svelte
<script lang="ts">
  import { AiDocumentEditor, type MarkdownEditorAction } from '@h-ai/ui'
  let content = $state('# README')
  const date: MarkdownEditorAction = {
    id: 'date',
    label: '日付を挿入',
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

### AG-UI メッセージの検証

`@h-ai/ui/ag-ui` から `AssistantMessage` と `ActivityMessage` 型をインポートできます。`ActivitySnapshotEventSchema.safeParse(input)` で Activity スナップショットを検証します。成功時は `data` を使用し、失敗時も表示可能なテキストは残します。`content` はアプリのカタログで検証します。

<a id="acp-controls"></a>

### ACP セッションの表示と操作

11 個のコンポーネントと型を `@h-ai/ui/acp` または従来のパスから読み込めます。`writeOnly` の文字列はマスクされ既定値を使いません。認証情報は外部認証で扱います。`AcpElicitation` は認証情報のない HTTPS URL に限定し、`validateUrl(href)` でさらに制限できます。`onopenurl(href)` が false を返すか例外になると承認しません。

`AcpToolCard` は展開時に `onexpand` を呼び、`statusBadge` と `meta` を受け取ります。`AcpPlan` は `actions` に対応します。`AcpPermission` の既定値は `pending` です。`approved`、`denied`、`expired`、`cancelled` では状態、`resolvedSummary`、`details` を読み取り専用で表示します。

`@h-ai/ui/components/scenes/ai/index` からインポートします。ストリーミング応答には `MarkdownRenderer` を使い、`remoteImages={false}` で外部画像を代替テキストとして表示できます。`AcpThought`、`AcpToolCard`、`AcpDiff`、`AcpTerminal`、`AcpPlan` はそれぞれ思考、ツールの状態、差分、端末出力、計画を表示します。

`AcpPermission`、`AcpElicitation`、`AcpConfigOptions`、`AcpCommandMenu`、`AcpSessionList`、`AcpStopButton` はユーザー操作をホストのコールバックに渡します。ホストは協議済みの機能と受信したイベントに基づいてデータを渡し、セッションとリクエストの ID を照合して操作を検証し、サーバー応答に合わせて画面を更新します。 [引数と利用例（中国語）](../../../packages/cli/templates/skills/hai-ui/reference.md#acp-交互控件) · [エージェントの対応状況](../development/ai-acp.ja.md#agent-compatibility)

<a id="prototype"></a>

### 部分編集と読み取り専用プレビュー `ui.patchPrototype` / `PrototypePreview`

表示するコンポーネントとページはホストが選択します。変更すると新しいスナップショットが返ります。ホストは書き込みを認可し、保存時にリビジョンを確認します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.prototypeCatalog` | 一覧取得 | なし | バージョン、属性と上限を含む読み取り専用の `DesignSystemCatalog` | `ui.prototypeCatalog.components` |
| `ui.validatePrototype(input, allowed?)` | 全ページの検証 | `input: unknown`。`allowed` 省略時は一覧内の全種類を許可 | 独立した `UiPrototype` のコピー。失敗時は `null` | `ui.validatePrototype(input, ['text'])` |
| `ui.patchPrototype(current, patch, allowed?)` | ID で一括変更 | `current: { revision, document }`、`patch: UiPrototypePatch`、任意の許可リスト `allowed` | `UiPrototypePatchResult`。成功時は新しいスナップショットが返り、失敗時は原稿が維持されます | `ui.patchPrototype(current, patch)` |
| `<PrototypePreview {input} {allowed} pageId="home" />` | 静的ページ表示 | `PrototypePreviewProps`。同じ `allowed` を渡し、`pageId` 省略時は先頭ページ | 再検証に失敗した場合やページがない場合は非表示 | `<PrototypePreview {input} />` |

各ページの `root` は独立したツリーを参照します。ノード ID は一意で英小文字から始まり、英数字とハイフン、下線を合わせて 64 字以内です。最大 8 ページ、128 ノード、12 階層で、`row` または `column` の子は 32 件までです。本文は 2000 字、ボタンと入力ヒントは 120 字までです。共有、循環、参照切れ、到達不能なノードを拒否します。タグは文字列として表示し、追加属性、イベントとインポートは許可しません。ボタンと入力は無効です。

1 回に 1〜272 件の操作を順番に適用します。`addNode` と `replaceNode` には完全な `node`、`addPage` と `replacePage` には完全な `page`、`removeNode` と `removePage` には `id` を渡します。追加には未使用の ID、置換と削除には既存の ID を指定します。置換は位置を維持し、追加は末尾に入ります。配置順を変えるには `children` を並べ替えて `stack` を置換します。

同じ一括変更の中では、参照先を後から追加できます。最後にツリー全体を検証し、途中で失敗した場合は変更をすべて破棄します。同じ原稿、カタログ、操作からは同じ結果が得られます。`@h-ai/ui/prototype` の `ui` は Svelte を読み込みません。`UiPrototypeSchema` と `UiPrototypePatchSchema` はツールの入力構造を定義します。参照と権限は `ui.validatePrototype` または `ui.patchPrototype` で検証してください。

#### 利用例：保存前に 2 ページの下書きを確認する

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
      { id: 'name', kind: 'input', placeholder: '名前' },
      { id: 'send', kind: 'button', label: '送信' },
      { id: 'result', kind: 'text', text: '送信済み' },
    ],
  }, allowed)
</script>

{#if draft}
  <PrototypePreview input={draft} {allowed} pageId="home" />
  <PrototypePreview input={draft} {allowed} pageId="done" />
{/if}
```

#### 送信ボタンだけを変更する

```ts
import { ui, type UiPrototypePatch } from '@h-ai/ui/prototype'

const document = {
  version: ui.prototypeCatalog.version,
  catalog: ui.prototypeCatalog.id,
  pages: [{ id: 'home', root: 'send' }],
  nodes: [{ id: 'send', kind: 'button', label: '送信' }],
}
const patch: UiPrototypePatch = {
  catalog: document.catalog,
  baseRevision: 7,
  operations: [{ op: 'replaceNode', node: { id: 'send', kind: 'button', label: '送信を確定' } }],
}
const result = ui.patchPrototype({ revision: 7, document }, patch, ['button'])
const preview = result.success ? result.data.document : null
```

成功時は `preview` を `PrototypePreview` に渡してリビジョン 8 を表示できます。古い変更をリビジョン 8 に適用すると `conflict` が返ります。再読み込みして変更を確認してください。`invalid` は文書、操作、カタログ、上限のいずれかが不正な場合です。保存は[プロトタイプの条件付き書き込み](tools.ja.md#prototype-tools)を参照してください。

<a id="tool-workspaces"></a>

### ツール実行と成果物編集：ワークスペース

ホストがツール一覧、送信処理、アクセス可能な成果物を渡し、ワークスペースが進行状況と結果を表示します。

保存の応答を待つ間にも、取得済みの書き換え案を適用できます。応答で保存済みバージョンが進み、その間の変更は未保存の下書きとして残ります。取消リクエストの処理中は手動の再照会を一時停止します。処理後も実行中なら、再照会や再度の取消ができます。

#### インターフェース一覧

[ArtifactWorkspace](https://framework.hai-infra.com/ui/ja/artifact-workspace/) · [ToolWorkspace](https://framework.hai-infra.com/ui/ja/tool-workspace/)

#### 利用例：ツールを実行して成果物を編集する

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

#### 利用例：一覧、実行、進捗を接続する

```svelte
<script lang="ts">
  import { ToolWorkspace, type ToolCatalogItem, type ToolRun, type ToolRunRequest } from '@h-ai/ui/components/scenes/tools/index'
  const catalog: ToolCatalogItem[] = [{
    name: 'sum', description: '二つの数値の合計',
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

### 指標とグラフの表示：チャート

グラフにはデータと項目を渡し、指標カードには計算済みの値を渡します。部品が業務サービスを検索することはありません。

#### インターフェース一覧

[Chart](https://framework.hai-infra.com/ui/ja/chart/) · [DashboardGrid](https://framework.hai-infra.com/ui/ja/dashboard-grid/) · [MetricCard](https://framework.hai-infra.com/ui/ja/metric-card/) · [ReportCard](https://framework.hai-infra.com/ui/ja/report-card/)

#### 利用例：業務データをグラフと指標で表示する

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

#### 利用例：時系列を描く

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

### 照会と編集フロー：`CrudPage`

リソース定義で検索、作成、更新、削除を接続し、コントローラーで読み込み、移動、編集状態を管理します。

`CrudPage` は編集時に変更した書き込み可能な項目だけを、新規作成時にすべての書き込み可能な項目を送信します。`UserProfile` は表示項目の変更分だけを送信します。どちらも明示的なクリアを送信し、変更がなければ保存しません。更新処理では省略された値を保持してください。複数選択は集合として、日時はコントロールの表示精度で比較します。

編集時の組み込み形式チェックは変更項目だけが対象です。CRUD のカスタム検証では項目間の制約も確認できます。`UserProfile` は下書きの比較時と送信時に前後の空白を除きます。

#### インターフェース一覧

[CrudPage](https://framework.hai-infra.com/ui/ja/crud-page/) · [CrudFilterBar](https://framework.hai-infra.com/ui/ja/crud-filter-bar/) · [CrudDetailPanel](https://framework.hai-infra.com/ui/ja/crud-detail-panel/) · [CrudEditPanel](https://framework.hai-infra.com/ui/ja/crud-edit-panel/) · [CrudDeleteConfirm](https://framework.hai-infra.com/ui/ja/crud-delete-confirm/)

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.defineCrud(resource)` | フィールドと CRUD 処理をリソースとして定義 | `resource` にはリソース名、フィールド、画面での検索・書き込み用コールバックを定義します。 [フィールド表](#crud-resource-options) | `CrudDef for CrudPage` | `ui.defineCrud(resourceDefinition)` |
| `ui.createCrudController(crud, options?)` | 記録の読み込み・移動・検索状態を管理 | `crud` は `ui.defineCrud` の戻り値です。`options` は初回読み込み、既存データの保持、URL の同期を設定します。[コントローラーのフィールド](#crud-controller-options)を参照。 | `controller data/nav/loading/loaded/error/load/reload` | `ui.createCrudController(crud, { autoLoad: false })` |
| `ui.mapPaginated(result, map)` | ページ情報を保って各要素を変換 | `result` は元のページです。`map` は各項目とその位置を受け取り、`items` を変換します。 | `PaginatedResult<R> retaining total/page/pageSize` | `ui.mapPaginated(page, item => ({ ...item, selected: false }))` |
| `ui.createBrowserNavAdapter()` | CRUD の状態をブラウザー移動に接続 | 引数はありません。 | `NavAdapter` | `ui.createBrowserNavAdapter()` |

<a id="responsive-records"></a>

#### クイック絞り込みとカードの操作を共用する

既存の `crud`、`data`、`nav`、`permissions` と共に `quickFilter` を渡します。`key` は `data.filters` の適用済み項目、`label` はボタングループ名です。`options` の各項目に固有の文字列 `value` と翻訳した `label` を指定します。空文字列で条件を解除します。切り替えると適用済みの検索、他の条件、並び順、ページサイズを維持して先頭ページに戻ります。ホスト側で入力を検証し、適用済みの条件と件数を返します。

**フィールドからカードを生成する**

通常の一覧は表で表示します。`responsiveCards` を有効にすると表示を切り替えられます。幅 48rem 未満ではカードが初期表示となり、手動の選択は現在のインスタンス内で維持されます。検索条件、ページ送り、行操作、権限は両方で共通です。`selection` が有効な場合は表を維持します。

```svelte
<CrudPage {crud} {data} {nav} {permissions} {quickFilter} responsiveCards />
```

1. 標準では一覧のフィールドを `order` 順に読み、`inList: false` と `password` を除きます。表の列順や非表示の設定はカードに影響しません。表示できる項目がなければ表を維持します。サーバーからは閲覧を許可したデータだけを返します。
2. 先頭はタイトルです。2 番目の型が `email`、`tel`、`url` のいずれかならタイトルの下に表示します。残りはラベルと値を並べます。メンバーの状態も表示するには名前、メール、状態の順に定義します。
3. 個別の表示にはフィールドの `render` を使います。標準では選択肢、日付、真偽値、欠損値に詳細と共通の書式を使います。`tableCell` を指定すると表と自動生成カードの全項目で優先されます。`detailColumns` に含めた項目から詳細を開けます。

**カードの項目だけを選択する**

[メンバーのカード例](../design/layouts.ja.md#cards) は表と詳細に 14 項目を残し、カードには 5 項目を表示します。`cardFields` にフィールド ID の配列（`readonly string[]`）を表示順に渡します。名前とメールの下に部署、職種、状態が並びます。

```svelte
<CrudPage {crud} {data} {nav} {permissions} responsiveCards
  cardFields={['name', 'email', 'team', 'role', 'status']} />
```

- `cardFields` を省略すると一覧の項目を使用します。明示した場合は `inList: false` の定義済み項目も選べます。表には `inList`、詳細には `inDetail` が引き続き適用されます。閲覧権限はサーバー側で確認します。
- パスワードと未定義の ID は除外し、重複した ID は最初のものだけを使います。空の配列や有効な項目がない場合は表を維持します。`card` がある場合はスニペットを優先します。
- 「カードの項目を選択」で表の 5 項目とカードの 3 項目を試せます。項目が多い場合は 4～6 項目を目安にし、残りは詳細で確認できるようにします。

**配置を変更する**

カード全体の配置を変えるときは `card` で上書きします。`card` だけを渡すと常にカードを表示します。

`card(item, actions, openDetail)` で `{@render actions()}` を呼ぶと、行操作、権限、編集、削除確認を共用できます。`rowClickDetail` または `detailColumns` で詳細を有効にすると `openDetail` が渡されます。次の例では親ページからデータとナビゲーションを受け取ります。

```svelte
<script lang="ts">
  import type { ComponentProps } from 'svelte'
  import { CrudPage } from '@h-ai/ui'

  const { crud, data, nav, permissions }: Pick<
    ComponentProps<typeof CrudPage>, 'crud' | 'data' | 'nav' | 'permissions'
  > = $props()
  const quickFilter = {
    key: 'status',
    label: '状態',
    options: [
      { value: '', label: 'すべて' },
      { value: 'pending', label: '処理待ち' },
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

#### 絞り込みとページ操作のカスタマイズ

`title` の既定値はリソース名です。`false` で非表示にできます。`description` を省略すると説明行は表示されません。`showCreate`、`showEdit`、`showDelete`、`rowClickDetail` で操作を選びます。更新系操作には権限と対応 API が必要です。操作だけならツールバーに移し、空のヘッダーや操作列は省略します。列設定は最後のデータ列から開けます。

`filterable: true, filterMultiple: true` を指定すると編集時の単一選択を保ちながら検索時に複数選択できます。開閉は `bind:filtersExpanded` で制御します。検索は先頭ページから開始し、並べ替えやページ移動には適用済み条件を使います。リセットで下書きを消去します。サーバーでは `?status=open&status=closed` を `getAll("status")` で読み、配列を検証します。コントローラーは選択肢の型に合わせて 0、false、カンマを含む値も復元し、選択肢がない場合は文字列の配列で返します。

`CrudPage`、`CrudFilterBar`、`TableToolbar` は `filterControl` を共有します。`field.id` で対象を選び、入力に `controlId` を設定します。`value` と `values` を参照し、単一の下書きは `setValue`、日付範囲などは `setValues` でまとめて変更します。検索時に適用します。リモート候補はアプリで取得します。他の項目は `{@render defaultControl()}` を使います。独立したツールバーでは `bind:expanded`、`bind:filterValues`、`onsearch` を使います。

全画面の一覧では外枠を省き、広い画面では左右に 24px の余白を設けます。新規作成と検索欄を左に、検索、リセット、絞り込みを右にそろえます。件数が少ないときは最終行の直下にページ操作を置き、件数が多いときはヘッダーとページ操作を残して表内をスクロールします。既定では 2 ページ以上でページ入力、3 ページ以上で先頭と末尾のボタンが表示されます。`pagination.showJumper` と `pagination.showFirstLast` で個別に指定できます。

「ダイアログで作成・編集」または「ドロワーで作成・編集」を選び、新規作成や各行の編集を試せます。見出し、項目の間隔、固定操作欄を共通化しています。長いフォームでは本文だけがスクロールし、入力エラーは各項目の下に表示されます。`form.variant` で `modal` または `drawer` を指定します。

<a id="crud-field-rules"></a>

#### 入力規則と日時列

`hint` で入力例を示し、`validation.message` で制約を説明します。項目間の条件は `validation.validate(value, values)` で編集値を確認し、エラー文または `undefined` を返します。`form={{ errorDisplay: "inline", passwordPolicy: iamPublicConfig.password }}` を渡すと、フォーカス移動時や送信時に現在のパスワード規則を表示します。`CrudEditPanel` 単体では `errorDisplay` と `passwordPolicy` を直接指定します。サーバー側でも送信値を検証してください。

`CrudPage` で幅を指定しない `date` と `datetime` 列は 1 行で表示します。`DataTable` 単体の場合は列に `width: "max-content"` を設定します。狭い画面では表内を横にスクロールできます。先頭行の編集ボタンにマウスを合わせるか Tab で移動するとヒントが表示され、Esc で閉じます。

<a id="crud-resource-options"></a>

#### リソース定義のフィールド

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `name / label` | `string` / `CrudText` | 必須 | 業務リソースの識別名と画面タイトル。 |
| `keyField` | `string` | `id` | 一覧の行、詳細、書き込み対象を識別するフィールド。 |
| `fields` | `CrudFieldDef[]` | 必須 | 表示・絞り込み・編集用のフィールドを定義します。`id` はレコードのキー、`label` は表示名、`type` は入力の種類です。 |
| `defaultPageSize` | `number` | `10` | 初回検索のページサイズ。 |
| `searchable` | `boolean` | `true` | テキスト検索欄の表示を切り替えます。 |
| `searchPlaceholder` | `CrudText` | 現在のコンポーネントの翻訳 | 検索欄を表示する場合のプレースホルダーを上書きします。 |
| `api.list` | `CrudApi["list"]` | 必須 | 検索条件と任意のキャンセルシグナルを受け取り、`items`、`total`、`page`、`pageSize` を返します。 |
| `api.get / create / update / remove` | `CrudApi` | 未設定 | 単件取得、作成、更新、削除が必要な場合は対応するコールバックを指定します。 |

下のコントローラー例では `name: "jobs"` と、ジョブ `j1` だけを返す `api.list` を指定します。

<a id="crud-controller-options"></a>

#### 一覧コントローラーのオプション

| フィールド | 型 | 既定値 | 用途と適用条件 |
| --- | --- | --- | --- |
| `autoLoad` | `boolean` | `true` | コントローラーの作成直後に検索します。遅延タブでは `false` を指定し、開いたときに `load()` を呼びます。 |
| `keepPreviousData` | `boolean` | `true` | 再取得中や失敗時に一覧を保持します。`false` なら再取得の開始時に空にします。 |
| `syncUrl` | `boolean` | `true` | 検索パラメーターをブラウザーのアドレスバーと同期し、パスとフラグメントは保持します。 |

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

作成時に検索しません。`load()` 後の `controller.data.items` は `[{ id: "j1" }]` で、ブラウザーの URL は変わりません。

#### 利用例：リソース定義から一覧・編集画面を作る

CrudPage と createCrudController の検索です。コンポーネントが状態を表示し、controller がアプリのデータサービスを呼びます。

クライアントコントローラーは日付範囲の両端を検索に渡し、取得後に絞り込みと並べ替えを画面に反映します。リソースのページサイズを省略すると、最初の取得は10件です。20件を選択すると、取得とページ表示の両方に20件を使います。削除前チェックはその確認操作に対して行われ、待機中に取り消すと結果を破棄します。削除リクエストが失敗した場合、確認ダイアログから再試行できます。

`CrudPage` の表形式の一覧は、既定で `crud.resource.name` ごとに設定を保存します。同じリソースに複数の画面がある場合は、別々の `tablePreferencesKey` を指定できます。空文字で列の設定と保存を無効にできます。並べ替えは `sortableColumns` に指定した列だけで有効です。確定済みの `data.filters.sortBy` が優先されます。検索条件をリセットすると、保存済みの並べ替えだけが解除され、列の配置は残ります。カード表示では表の設定を使いません。

![CRUD 一覧：検索・前回データ・最新応答](../images/function-ui-crud-loading.ja.svg)

条件の編集中は検索せず、検索／Enter で確定します。ページ・並べ替えは確定済み条件を使い、最新の応答だけを反映します。初回失敗は再試行を表示し、更新失敗では既存データを保持します。空表示は loaded かつ total=0 の時だけです。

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

デモの list は Ada を1件返し、HTTP 通信や永続化は行いません。createCrudController は既定で読み込みを開始します。遅延タブでは autoLoad: false にし、初めて開くときに load を呼びます。

#### 利用例：宣言的な CRUD 画面を Kit と接続する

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
    { key: 'createdAt', label: '作成日時' },
  ]}
  {nav}
/>
```

<a id="code"></a>

### ソースコードの閲覧：`CodeWorkspace`

ファイル一覧と必要時の読み込み処理でコードを表示します。アクセス権と書き込みはホストが管理します。

#### インターフェース一覧

[CodeWorkspace](https://framework.hai-infra.com/ui/ja/code-workspace/)

#### 利用例：ファイルとコードを閲覧する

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

#### 利用例：コードの操作とタブ内での Markdown 編集

ワークスペースのミニマップは標準でオンです。表示設定で切り替えるか、`options={{ minimap: false }}` で最初からオフにできます。コード、プレーンテキスト、埋め込み Markdown でこの設定を共有します。埋め込み編集では重複するタイトル行を省き、全文コピーとダウンロードを書式バーにまとめます。明示した操作リストを優先します。

`size` で[共通サイズ](#editor-commands)を設定します。`toolbarSize` はワークスペースとファイルの操作、`contextMenuSize` は右クリックメニュー、`selectionMenuSize` は標準の選択メニューに適用します。独自の `selectionActions` のサイズはホスト側で調整します。埋め込み文書はワークスペースの設定を継承します。文書の個別設定、`markdown.size`、ワークスペースの個別設定、ワークスペースの `size` の順に優先します。

コードを選択するとコピーと検索が表示されます。`selectionMenu` で変更できます。`selectionActions` スニペットがある場合はそちらを優先します。Alt+Shift+Enter でメニューに移動します。右クリックまたは Shift+F10 で `contextMenu` を開きます。標準操作は `copy`（選択範囲または現在行）、`copyPosition`（ファイル ID、行、列）、`find`、`goto`、`selectAll` です。空配列で各メニューを無効にできます。独自項目には一意の ID、アイコン、名前、コールバックを指定します。

選択メニューの `selection` は空になりません。右クリックの `position.line` と `position.column` は 1 始まりの行と UTF-16 の列です。`clientX` と `clientY` はビューポート内の CSS ピクセル座標です。選択範囲外を右クリックしても元の `selection.text` と `selection.range` を渡し、未選択時は `null` を渡します。どちらのメニューでも `file`、`reveal(range)`、`openInspector()` が使えます。

拡張子が `.md`、`.markdown` または言語が `markdown` のファイルは読み取り専用のソースで開きます。「ドキュメントを表示」で同じタブ内で切り替え、行への移動時はソースに戻ります。`markdown={false}` で切り替えを無効にできます。文書の既定は読み取り専用で外部画像は無効です。`showOutline`、`remoteImages` と[編集操作](#editor-commands)を設定できます。`markdown.onchange(file, content)` を渡すと編集でき、読み込み時のファイルと最新の Markdown を受け取ります。下書きはファイル ID とバージョン別に保持し、タブを閉じるかデータソースを変更すると破棄します。ソースにも下書きが反映され、変更後は元の行注釈を非表示にします。保存、認可、検索インデックスはホストが管理します。

上の `source` を使用します。右クリックで位置と選択範囲を確認でき、文書を編集すると下に最新の下書きが表示されます。

```svelte
<script lang="ts">
  import { CodeWorkspace, type CodeWorkspaceSource, type CodeWorkspaceMenuAction } from '@h-ai/ui'
  const { source }: { source: CodeWorkspaceSource } = $props()
  let details = $state('')
  const inspect: CodeWorkspaceMenuAction = {
    id: 'inspect',
    label: '位置を確認',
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

### ガイドとヘルプ：`ui.createGuide`

`ui.createGuide` の `loadProgress({ scope, tourId, version, signal })` は初回案内前にアカウントの `GuideProgress` または `null` を返します。`onProgressChange({ scope, tourId, progress })` で完了、非表示、後で見る状態を保存します。リセット時は `null` です。`GuideHost` はアカウント切り替え時に前の要求を取り消します。取得失敗時はローカルの記録を使い、書き込みの再試行はアプリが担当します。手動確認は `await guide.startIfNeeded(id)` を使います。

手順、対象、記事をアプリで定義し、コントローラーで開始、次の手順、終了、完了記録を管理します。

#### インターフェース一覧

[GuideHost](https://framework.hai-infra.com/ui/ja/guide-host/) · [HelpCenter](https://framework.hai-infra.com/ui/ja/help-center/)

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.createGuide(options)` | 導覧とヘルプのコントローラーを作成 | 必須の `options: GuideOptions` でツアー、ナビゲーション、進捗保存を設定します。[呼び出し引数](#call-options)を参照。 | `GuideController; no init/close` | `ui.createGuide({ tours: [], persistence: "memory" })` |
| `ui.resolveGuideText(text?)` | 固定値または遅延翻訳の案内文を取得 | 任意の `text` は表示する文字列、または現在の言語の翻訳を取得する関数です。 | `string` | `ui.resolveGuideText(() => m.help())` |

#### 利用例：ガイドを開始してヘルプ記事を開く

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

### テーマ切替：`@h-ai/ui/theme`

最初の表示前に信頼済みの既定テーマを適用し、ページの選択部品で設定を読み取り、更新します。

#### インターフェース一覧

[ThemeColorPicker](https://framework.hai-infra.com/ui/ja/theme-color-picker/) · [ThemeSelector](https://framework.hai-infra.com/ui/ja/theme-selector/) · [ThemeToggle](https://framework.hai-infra.com/ui/ja/theme-toggle/)

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.getThemeInfo(themeId)` | 対応テーマの情報を取得 | `themeId` は属性やライト・ダークの分類を取得するテーマを指定します。 | `ThemeInfo or undefined` | `ui.getThemeInfo("light")` |
| `ui.isDarkTheme(themeId)` | ダーク配色のテーマか確認 | `themeId` は属性やライト・ダークの分類を取得するテーマを指定します。 | `boolean` | `ui.isDarkTheme("dark")` |
| `ui.normalizeThemeId(themeId, fallbackThemeId?)` | 対応テーマまたは代替テーマを選択 | `themeId` は設定などから読み取った候補です。無効なときは `fallbackThemeId` を使い、既定は `light` です。 | `supported theme ID` | `ui.normalizeThemeId("unknown", "light")` |
| `ui.normalizeHexColor(value)` | 対応する16進色を正規化 | `value` はテーマ設定から取得した 16 進色の候補で、null や undefined も指定できます。 | `six-digit lowercase hex string or null` | `ui.normalizeHexColor("#5765F0")` |
| `ui.resolveThemeTone(themeId)` | テーマの明暗を取得 | `themeId` は属性やライト・ダークの分類を取得するテーマを指定します。 | `light or dark` | `ui.resolveThemeTone("light")` |
| `ui.createThemeBootstrapScript(options)` | 初回表示前に信頼済みテーマを適用 | 必須の `options: ThemeBootstrapScriptOptions` は信頼できるホストの設定から渡します。[呼び出し引数](#call-options)を参照。 | `script string for the application HTML shell` | `ui.createThemeBootstrapScript({ storageKey: "theme", defaultThemeId: "light" })` |
| `ui.getThemeInitScript()` | 既定テーマ初期化スクリプトを取得 | 引数はありません。 | `script string` | `ui.getThemeInitScript()` |
| `ui.applyTheme(theme, persist?)` | テーマを適用し、必要に応じて設定を保存 | `theme` はページに適用するテーマです。`persist` の既定は `true` で、次回の訪問に備えて選択を保存します。 | `void; updates DOM/browser preference` | `ui.applyTheme("dark")` |
| `ui.getCurrentTheme()` | ページに適用中のテーマを取得 | 引数はありません。 | `theme ID string` | `ui.getCurrentTheme()` |
| `ui.getSavedTheme(fallbackTheme?)` | 保存されたテーマ設定を取得 | `fallbackTheme` は有効な設定を読み取れない場合に返すテーマで、既定は `light` です。 | `theme ID string` | `ui.getSavedTheme("light")` |

#### 利用例：設定を読み込んでテーマを切り替える

`@h-ai/ui/styles/theme.css` を読み込むと、`light` では白地に藍色、`dark` では濃紺の背景に淡い藍色を使います。`ThemeSelector` の 2 色の見本は `THEMES` の値を使います。`ui.getThemeInfo(id)` の戻り値が `undefined` でないことを確認し、`bgColor` と `primaryColor` を参照してください。これらは組み込みテーマの `--color-base-100` と `--color-primary` に対応します。アプリ側で CSS 変数を上書きしても、見本には元の色が表示されます。

`ThemeSelector` または `LanguageSwitch` にフォーカスを合わせ、↑ または ↓ を押すと、一覧が開いて現在の選択肢にフォーカスが移ります。上下キーで選択肢を循環し、Home で先頭、End で末尾に移動できます。Enter またはスペースキーで選択します。Esc を押すと一覧が閉じ、フォーカスが元のボタンに戻ります。

共有スタイルの `@h-ai/ui/styles/theme.css` には、半透明の面を使った明るいテーマ `liquid-glass` が含まれます。ダイアログやドロワーは背後のレイヤーをぼかし、メニューは重なる領域だけをぼかします。前面のコンテンツはくっきりと表示され、縁では光が屈折します。コントロールのハイライトはマウスに追従し、モーションを減らす設定では静止します。テーマセレクターで「リキッドガラス」を選ぶと、再読み込み後も選択が維持されます。UI のある CLI プロジェクトでは、標準でリキッドガラスを選べます。Fullstack プロジェクトで `fullstack.theme.themes` を明示的に設定する場合は、一覧に `liquid-glass` を追加してください。`ThemeSelector` の `themeIds` で組み込みテーマの候補を絞り込めます。省略するとすべての組み込みテーマを表示します。

```ts
import { THEME_GROUPS, THEMES, ui } from '@h-ai/ui/theme'
```

#### 利用例：初回描画の前にテーマを設定する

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

### 言語切替とリクエスト分離：`@h-ai/ui/i18n`

ブラウザーではページの言語を保持し、サーバーではリクエストごとに言語を設定して他の利用者と混在させません。

#### インターフェース一覧

[LanguageSwitch](https://framework.hai-infra.com/ui/ja/language-switch/)

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.createLocaleStore(options?)` | ブラウザーページの言語を管理 | `options` は省略可能です。既定の言語、対応言語、ブラウザーでの判定、保存キーを指定できます。[呼び出し引数](#call-options)を参照。 | `locale store with current/set/isSupported` | `ui.createLocaleStore({ defaultLocale: "zh-CN", detectBrowser: false })` |
| `ui.getGlobalLocale()` | 現在のコンテキストの言語を取得 | 引数はありません。 | `locale string from current context` | `ui.getGlobalLocale()` |
| `ui.setGlobalLocale(locale)` | ブラウザーの UI 言語を設定 | `locale` は内蔵 UI メッセージに適用する言語タグです。 | `void`。SSR では処理を行いません | `ui.setGlobalLocale("en-US")` |
| `ui.detectBrowserLocale(supportedLocales?)` | ブラウザーから対応言語を選択 | `supportedLocales` は受け付けるブラウザー言語の一覧で、省略するとフレームワークの対応一覧を使います。 | `supported locale or null` | `ui.detectBrowserLocale()` |
| `ui.isLocaleSupported(locale, supportedLocales?)` | 有効な言語か確認 | `locale` は確認する言語です。`supportedLocales` は照合対象を限定し、既定ではフレームワークの対応一覧を使います。 | `boolean` | `ui.isLocaleSupported("ja-JP")` |
| `ui.resolveLocale(locale, supportedLocales?, defaultLocale?)` | 対応言語または代替言語を取得 | `locale` は候補、`supportedLocales` は許可される言語一覧です。`defaultLocale` は候補が一致しない場合に優先し、省略時はフレームワークの既定言語を使います。 | `supported locale` | `ui.resolveLocale("en")` |
| `ui.interpolate(template, params?)` | メッセージ中の名前付き変数を置換 | `template` はプレースホルダーを含む文字列です。`params` はキー別の置換値を指定し、省略時は元の文字列を返します。 | `string` | `ui.interpolate("Hello {name}", { name: "Ada" })` |

#### 利用例：ページの言語を選んで文言を整える

サーバーでは `core.i18n.runWithLocale(locale, render)` で描画を囲みます。コールバックとその非同期処理で同じリクエストの言語を使います。`core.i18n.setGlobalLocale(locale)` は起動時にはプロセスの既定値を、リクエスト内ではそのリクエストの言語を設定します。UI の設定関数はブラウザーで使います。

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

#### 利用例：言語ユーティリティを読み込む

```ts
import { DEFAULT_LOCALE, DEFAULT_LOCALES, ui } from '@h-ai/ui/i18n'
```

<a id="feedback"></a>

### フィードバックの提出、参照、処理

ホストから認証済みの操作を渡します。利用者は送信するファイルを自分で選びます。一覧では自分の問題票または管理対象を表示し、詳細で会話や添付を開きます。

#### インターフェース一覧

[FeedbackDetail](https://framework.hai-infra.com/ui/ja/feedback-detail/) · [FeedbackForm](https://framework.hai-infra.com/ui/ja/feedback-form/) · [FeedbackList](https://framework.hai-infra.com/ui/ja/feedback-list/) · [FeedbackModal](https://framework.hai-infra.com/ui/ja/feedback-modal/)

[@h-ai/feedback](feedback.ja.md#feedback-steps)

<a id="utilities"></a>

### クラス・端末・クリップボード：UI ツール

クラス名、画面用 ID、端末別スタイルを作ります。クリップボードと portal は対応するブラウザー機能を使います。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ui.registerClipboardHostWriter(writer)` | WebView のコピー処理を登録・解除 | `writer` は文字列を受け取り、ホストでの書き込み成功を非同期で返します。`null` で登録を解除します。 | `void` | `ui.registerClipboardHostWriter(null)` |
| `ui.writeTextToClipboard(text)` | テキストをコピーし成否を返す | `text` はクリップボードに書き込む文字列です。 | `Promise<boolean>; true only when write succeeds` | `ui.writeTextToClipboard("trace-001")` |
| `ui.cn(...classes)` | 条件付きのクラス名を結合 | `classes` は順に連結する可変個のクラス名です。偽値は無視します。 | `string` | `ui.cn("flex", active && "text-primary")` |
| `ui.getDataAttributes(props)` | data-* 属性だけを引き継ぐ | `props` は `data-*` 属性の抽出元となるコンポーネント属性です。 | `ForwardedDataAttributes` | `ui.getDataAttributes({ "data-testid": "save" })` |
| `ui.generateId(prefix?)` | 画面要素用の識別子を作成 | `prefix` は生成する DOM ID の接頭辞です。省略時は UI ライブラリの既定値を使います。 | `string` | `ui.generateId("field")` |
| `ui.portal(node, target?)` | マウント済みノードを指定先へ移動 | `node` は移動する DOM 要素です。`target` は移動先の要素またはセレクターで、既定は `document.body` です。 | `ノードを取り除くクリーンアップ関数` | `{@attach ui.portal}` |
| `ui.detectPlatform()` | 現在の端末種別を検出 | 引数はありません。 | `Platform` | `ui.detectPlatform()` |
| `ui.isMobile()` | モバイル端末か確認 | 引数はありません。 | `boolean` | `ui.isMobile()` |
| `ui.isNativeApp()` | ネイティブアプリ内で動作しているか確認 | 引数はありません。 | `boolean` | `ui.isNativeApp()` |
| `ui.usePlatform()` | 端末情報をリアクティブに取得 | `none; component initialization` | `{ current, isMobile, isApp }` | `ui.usePlatform()` |
| `ui.getVariantClass(variant, prefix?)` | 表示種別を部品のクラス名へ変換 | `variant` は外観の種類、`prefix` はクラスの接頭辞で、既定は `btn` です。 | `string class name` | `ui.getVariantClass("primary", "btn")` |
| `ui.getSizeClass(size, prefix?)` | サイズを部品のクラス名へ変換 | `size` はコンポーネントのサイズ、`prefix` はクラスの接頭辞で、既定は `btn` です。 | `string class name` | `ui.getSizeClass("sm", "btn")` |
| `ui.getInputSizeClass(size)` | 入力部品のサイズクラスを取得 | `size` は CSS クラスに変換するコンポーネントのサイズです。 | `string class name` | `ui.getInputSizeClass("sm")` |
| `ui.getBadgeVariantClass(variant)` | バッジの配色クラスを取得 | `variant` は CSS クラスに変換する表示状態です。 | `string class name` | `ui.getBadgeVariantClass("info")` |
| `ui.getBadgeSizeClass(size)` | バッジのサイズクラスを取得 | `size` は CSS クラスに変換するコンポーネントのサイズです。 | `string class name` | `ui.getBadgeSizeClass("sm")` |
| `ui.getAlertVariantClass(variant)` | 通知の配色クラスを取得 | `variant` は CSS クラスに変換する表示状態です。 | `string class name` | `ui.getAlertVariantClass("info")` |
| `ui.getProgressVariantClass(variant)` | 進捗表示の配色クラスを取得 | `variant` は CSS クラスに変換する表示状態です。 | `string class name` | `ui.getProgressVariantClass("primary")` |

#### 利用例：スタイルを組み立てて診断番号をコピーする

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

#### 利用例：部品の型と UI ヘルパーを読み込む

```ts
import type { ButtonProps, InputProps, ModalProps } from '@h-ai/ui'
```

```ts
import { ui } from '@h-ai/ui'
```

<a id="component-catalog"></a>

## UI コンポーネント

コンポーネントごとにプロパティを調整し、イベントと全設定を確認できます。認証、管理画面、設定、モバイル、一覧と詳細、ポータルの例があります。

[UI コンポーネント](https://framework.hai-infra.com/ui/ja/) · [レイアウト](https://framework.hai-infra.com/ui/ja/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/ja/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/ja/page-layout/)

<a id="admin-layout"></a>

[管理画面のレイアウト例を開く](https://framework.hai-infra.com/ui/ja/layouts/#admin)。広い画面で設定を選ぶと、左からメインメニュー、サブメニュー、残りの幅を使うコンテンツが並びます。2 本の境界線は幅の調整専用で、折りたたみ用の矢印は表示しません。チームメンバーに切り替えるとサブメニューが消え、`CrudPage` でメンバーを検索できます。スマートフォンでは両方のメニューを `Drawer` にまとめます。

CLI で生成した `admin` では `/admin/settings?section=language` から言語を設定できます。`fullstack` の ID 管理には権限のあるユーザー画面とロール画面だけが表示されます。`#/settings` のプロフィールから `#/settings?section=preferences` や `#/settings?section=password` に切り替えても未送信の入力が残ります。

各パラメーターには、ページの言語に合わせた名前とコード上の名前が並びます。設定一覧で各項目の用途を確認できます。オブジェクトを展開すると、子項目の説明も読めます。

表示例を選ぶか、設定一覧で調整アイコンの付いた項目をクリックすると、プレビューとコードが連動します。テーマの変更はこのブラウザーの UI カタログだけに適用され、個別にリセットできます。

選択肢はページの言語で表示され、コピーしたコードには元の値と型が残ります。設定一覧の再生アイコンで表示例を試し、コードアイコンでパラメーターの組み込み例を確認できます。

`SplitPane`、`MasterDetail`、`SettingsLayout`、分割表示の `AuthShell` では、次の 2 つのオプションが使えます。`handlePosition` は `top`、`center`、`bottom`、`hidden` から選べます。分割表示の `AuthShell` は既定でハンドルを隠し、ほかの 3 つは中央に表示します。ハンドルを隠しても幅を調整でき、閉じた列には復元用の矢印が残ります。`resizable` の既定値は `true` です。`false` にするとドラッグ、キー操作による幅調整とダブルクリックによるリセットが無効になります。折りたたみと狭い画面での表示は変わりません。

<a id="call-options"></a>

## 呼び出し引数

| 項目 | 既定値または必須条件 |
| --- | --- |
| `createLocaleStore: defaultLocale, supportedLocales` | 既定値は `zh-CN` と組み込み言語一覧です。対応言語には `code` と `label` を指定します。 |
| `createLocaleStore: detectBrowser, persistKey` | 既定値は `true` と `hai-locale`。`false` にするとブラウザーの言語設定を調べません。 |
| `createGuide: tours, articles, nav` | `tours` 配列は必須です。ヘルプ記事 `articles` とナビゲーション `nav` は任意です。 |
| `createGuide: persistence, persistKey, waitTimeout` | 既定値は `cookie`、`hai-guide`、対象要素ごとに 3000 ミリ秒です。`memory` では再読み込み時に進捗を失います。 |
| `createThemeBootstrapScript: storageKey, defaultThemeId, defaultThemeColor` | `storageKey` は必須。テーマの既定値は `light` です。色を省略すると初期のカスタム色は設定されません。 |
| `createThemeBootstrapScript: colorCssVar, toneDatasetKey, locale` | CSS 色と明暗属性の出力キーは任意。言語も初期化する場合は `key`、`defaultValue`、`supportedValues` を指定します。 |

#### 利用例：レイアウトでテーマ、言語、ガイドの設定を共有する

```ts
import { ui } from '@h-ai/ui'

ui.applyTheme('light')
const locale = ui.createLocaleStore({ defaultLocale: 'zh-CN', persistKey: 'orders-locale' })
const guide = ui.createGuide({ tours: [], persistence: 'memory' })
```

<a id="form-layout-guide"></a>

## フォーム配置

画面で入力値と検証結果を管理します。ラベルとエラーを入力欄に関連付け、保存失敗時にも値を保持します。[フォーム例](#forms)をキーボードと幅 390 px で確認します。

<a id="theme-locale-guide"></a>

## テーマと言語

初回描画前にテーマを適用し、SSR の言語は要求ごとに管理します。異なる言語の同時要求を試します。[テーマ](#theme) · [言語](#locale)

<a id="design-checks"></a>

## デザインと操作の確認

[設計ガイド](../design/README.ja.md)で方針を選び、[レイアウト例](../design/layouts.ja.md)と[操作例](../design/interactions.ja.md)を使って検証します。生成したプロジェクトには同じ規範を含む[設計スキル](../../../packages/cli/templates/skills/hai-ui-design/SKILL.md)が入ります。[コンポーネント一覧](#component-catalog)でタブや行のキー操作、ページの外部変更、長い警告の折り返しを確認します。

<a id="errors"></a>

## エラー処理

読み込みと失敗の状態はホストから渡し、業務データの参照前に `success` を確認します。通知には翻訳した説明を表示し、調査には `error.traceId` を使います。サーバー側で応答前に `core.error.toPublic(error, traceId)` を適用できます。
