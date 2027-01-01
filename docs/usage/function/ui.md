# @h-ai/ui 功能说明

[简体中文](ui.md) · [English](ui.en.md) · [日本語](ui.ja.md) · [README](../../../packages/ui/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/ui.md) · [数据结构](../data/ui.md)

[表单与事件](#forms) · [UI 组件](#component-catalog) · [参数](#call-options) · [设计与验收](#design-checks)

在 Svelte 5 组件里导入表单、表格和其他界面组件，通过属性和事件连接页面数据。主题、样式、语言状态和自动导入器有专用导入路径，按下文各节选用。

[UI 接入](../development/frontend-backend.md#ui)

[UI 组件](https://framework.hai-infra.com/ui/) · [布局模板](https://framework.hai-infra.com/ui/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/page-layout/) · [配置入口](../configuration/ui.md#configuration-fields) · [浏览器存储](../data/ui.md#browser-storage)

`ui.notifyError` 与 `ToastContainer` 保留服务端的 32 位小写十六进制 `traceId`，用户可展开并复制它来查询整条链路。 [用 OpenTelemetry 追踪跨服务请求](../operations/tracing.md)

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| `svelte` | 编译和渲染 Svelte 5 组件 | 使用 UI 组件时必需 | 在 Svelte 5 项目中导入组件，由 Svelte 挂载 |
| `tailwindcss` 4、`daisyui` 5 | 生成组件样式和主题 | 使用预置样式时 | 构建前按[样式接入示例](#styles)配置 CSS 入口及组件扫描 |
| `@tailwindcss/vite` | 在 Vite 构建中处理 Tailwind CSS | 使用 Tailwind 的 Vite 集成时 | 构建前在 Vite 配置中注册插件 |
| `@h-ai/core` | 提供内置文案和结果类型 | 随 UI 安装 | 组件可直接导入 |

<a id="最小接入示例"></a>
<a id="quick-start"></a>

## 快速开始

### 接入示例

在已有的 Svelte 5 项目中安装 UI。按[样式接入](#styles)配置样式入口后，把代码放进 SvelteKit 页面的 `+page.svelte`，或保存成普通 Svelte 组件并挂载。

```sh
pnpm add @h-ai/ui
```

```svelte
<script lang='ts'>
  import { Button, Card, Input } from '@h-ai/ui'

  let name = $state('')
  let submittedName = $state('')
</script>

<!-- Give the greeting preview a card title. The card renders the name form and status as its contents. -->
<Card title='预览问候语'>
  <label for='greeting-name'>姓名</label>
  <!-- Bind the text input to name and associate it with the greeting-name label. Typing updates name. -->
  <Input id='greeting-name' bind:value={name} />
  <!-- Disable the primary button for blank names. An enabled click trims the name and updates the greeting below. -->
  <Button variant='primary' disabled={!name.trim()} onclick={() => { submittedName = name.trim() }}>
    预览
  </Button>
  <p role='status'>
    {#if submittedName}你好，{submittedName}。{/if}
  </p>
</Card>
```

`bind:value` 把输入框的文本写入 `name`。例如输入 `Ada` 后点击“预览”，页面会显示“你好，Ada。”。示例只更新页面状态。

启用自动导入后可直接在模板中使用，无需逐个 import：

```svelte
<Button variant='primary'>提交</Button>
```

> `Range` 与 DOM 构造器同名，请显式导入。类型使用 `import type`。消息提示从 `@h-ai/ui/toast` 导入 `ui`，再调用 `ui.toast` 或 `ui.notifyError`。

管理后台等只使用部分组件的页面，可直接使用公开组件目录入口；主题工具通过轻量 `@h-ai/ui/theme` 导入，避免主题消费加载根入口中的 AI、图表等组件。状态层的语言工具使用 `@h-ai/ui/i18n`，不加载组件与引导 CSS。组件路径以已安装版本的 exports 为准，不导入包内 `src/` 或 `dist/`。

自动导入器只为模板 AST 中实际使用的组件注入导入，注释、textarea 和脚本字符串中的示例不触发导入；脚本声明以及 each、await、snippet 等模板局部绑定优先。无分号、跨行及带别名的真实导入按语法树识别，已绑定的运行时组件名称不会重复注入。根入口 `@h-ai/ui` 的仅类型组件绑定按需提升为值；外部模块的同名类型无法安全合并时，构建错误会列出文件和组件名，请为类型设置别名，或用其他本地名显式导入组件。

```ts
import { Card } from '@h-ai/ui/components/compounds/index'
import { Button } from '@h-ai/ui/components/primitives/index'
import { THEMES, ui } from '@h-ai/ui/theme'
```

<a id="功能说明"></a>

<a id="api-reference"></a>

## 接口参考

UI 没有 init/close。组件由 Svelte 管理挂载和销毁；函数与控制器按实际返回类型使用。接口表中的应用变量由所属场景说明，服务端继续负责授权、校验和持久化。

<a id="styles"></a>

### 接入样式与自动导入：`ui.autoImport`

样式在应用构建时引入，自动导入器只处理实际模板组件。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.autoImport()` | 自动导入 | 无参数。向 Svelte 预处理器注册后处理模板源码及文件名。 | `PreprocessorGroup; synchronous { code }` | `ui.autoImport()` |

#### 场景：在构建时自动导入组件

在项目的 Svelte 配置里注册预处理器；输入是页面模板，输出是在模板实际使用 Button 等组件时补入对应 import。随后组件可直接用于模板，未使用的组件不会因自动导入而加载。

```js
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import { ui } from '@h-ai/ui/auto-import'

export default {
  preprocess: [vitePreprocess(), ui.autoImport()],
}
```

<a id="vite-client"></a>

#### 配置 Vite 客户端构建

在 `vite.config.ts` 中合并以下配置，保留项目已有的插件。开发时预打包常用依赖，生产构建按功能拆分客户端代码。SvelteKit 的服务端构建继续使用适配器设置。先执行 `vitePreprocess()`，再用 `ui.autoImport()` 处理转换后的模板。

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

#### 场景：样式依赖

组件使用 Tailwind CSS 4 和 DaisyUI 5。以下示例在 `src/app.css` 中配置了多个主题。`@source` 相对于 CSS 文件解析，在 monorepo 中按实际安装位置调整。[构建样式和选择主题](../configuration/ui.md#style-configuration)

```css
/* 必须 */
@import 'tailwindcss';
@import '@h-ai/ui/styles/global.css'; /* 基础重置、滚动条、焦点样式 */
@import '@h-ai/ui/styles/theme.css'; /* Tailwind v4 @theme Token（品牌色/阴影/动效） */

/* 移动端项目追加（可选） */
@import '@h-ai/ui/styles/mobile.css'; /* 安全区域/触摸优化 */

@source '../node_modules/@h-ai/ui/dist';

/* DaisyUI 主题 */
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

#### 主题与交互约定

`theme.css` 已引入 `design-tokens.css`。移动端追加 `mobile.css`。用 `@source` 扫描实际安装的 `@h-ai/ui/dist`。

- 触屏上可点按 `Checkbox`、`Radio` 和 `Switch` 的文字切换状态。默认触控区至少为 44 × 44 CSS 像素。自定义样式时用关联的 `label` 扩大触控区，让勾选框、单选框和开关保持原有比例。
- 按钮和输入框使用 `--radius-field`。Card 默认取 `--hai-radius-lg`、`--hai-font-size-md` 和 `--hai-shadow-sm`，传入 bordered 添加边框，`shadow={false}` 关闭阴影。Modal 默认取容器圆角，单个弹窗可传 radius。
- ActionSheet 和 InfiniteScroll 的内置文案跟随 UI 语言，传入文案优先。操作面板支持 Tab 循环、Escape 关闭和焦点归还。SwipeCell 可用键盘展开操作，离开时收起。列表未铺满时可点击“加载更多”，加载失败后可重试。
- CrudPage 排序和翻页沿用已提交的条件，保留未提交的搜索词。无匹配时可清除筛选。同步 `nav.navigate` 只更新参数，由组件调用 refresh 取数。返回 Promise 的宿主负责加载数据或取消跳转。


- `global.css`：基础 HTML 重置、滚动条美化、表单焦点环
- `theme.css`：Tailwind v4 `@theme` 块，包含品牌色、阴影层级、动效曲线、字体特性
- `mobile.css`：安全区域 padding、momentum 滚动、虚拟键盘适配、移动端 App 壳布局工具（`hai-mobile-viewport` / `hai-mobile-shell` / `hai-mobile-main`）

移动端页面推荐让 `BottomNav` 与页面壳宽度一致，避免桌面预览时底栏横跨整个视口：

```svelte
<div class='hai-mobile-viewport'>
  <div class='hai-mobile-shell max-w-lg'>
    <!-- Render the Home bar inline and include the top safe-area inset. -->
    <AppBar title='Home' fixed={false} safeArea />
    <main class='hai-mobile-main'>...</main>
    <!-- Render the provided destinations and mark home as active. The centered bottom bar includes the bottom safe area. -->
    <BottomNav items={items} active='home' centered maxWidth='lg' safeArea />
  </div>
</div>
```

`BottomNav` 的导航按钮与 `ThemeSelector` 的主题按钮在客户端挂载后启用，确保点击时事件已绑定。

#### 场景：图标

组件使用 Iconify (Tabler Icons)：

```bash
npm install -D @iconify/tailwind4 @iconify-json/tabler
```

```css
/* app.css 中追加 */
@plugin "@iconify/tailwind4" {
  prefixes: tabler;
}
```

<a id="detailed-workflow"></a>

<a id="forms"></a>

### 输入与提交表单：基础组件

`Form`、`FormLayout` 和 `FormField` 支持 `errorDisplay="inline"` 或默认的 `"toast"`。字段配置优先。CRUD 可用 `form={{ errorDisplay: "inline" }}`。行内错误显示在字段下方，关联读屏说明，修正后恢复辅助文字。在根布局挂载 `<ToastContainer position="top-right" />` 可避开保存按钮。单条提示的 `position` 优先。

把输入值保存在页面状态中，控件通过绑定更新它；表单提交交给应用回调。

#### 接口清单

[Button](https://framework.hai-infra.com/ui/button/) · [IconButton](https://framework.hai-infra.com/ui/icon-button/) · [BareButton](https://framework.hai-infra.com/ui/bare-button/) · [Input](https://framework.hai-infra.com/ui/input/) · [BareInput](https://framework.hai-infra.com/ui/bare-input/) · [Textarea](https://framework.hai-infra.com/ui/textarea/) · [Select](https://framework.hai-infra.com/ui/select/) · [Checkbox](https://framework.hai-infra.com/ui/checkbox/) · [Switch](https://framework.hai-infra.com/ui/switch/) · [Radio](https://framework.hai-infra.com/ui/radio/) · [ToggleCheckbox](https://framework.hai-infra.com/ui/toggle-checkbox/) · [ToggleInput](https://framework.hai-infra.com/ui/toggle-input/) · [ToggleRadio](https://framework.hai-infra.com/ui/toggle-radio/) · [Range](https://framework.hai-infra.com/ui/range/) · [Rating](https://framework.hai-infra.com/ui/rating/) · [Badge](https://framework.hai-infra.com/ui/badge/) · [Avatar](https://framework.hai-infra.com/ui/avatar/) · [Tag](https://framework.hai-infra.com/ui/tag/) · [Spinner](https://framework.hai-infra.com/ui/spinner/) · [Progress](https://framework.hai-infra.com/ui/progress/) · [Form](https://framework.hai-infra.com/ui/form/) · [FormField](https://framework.hai-infra.com/ui/form-field/) · [FormLayout](https://framework.hai-infra.com/ui/form-layout/) · [TagInput](https://framework.hai-infra.com/ui/tag-input/) · [Combobox](https://framework.hai-infra.com/ui/combobox/) · [Calendar](https://framework.hai-infra.com/ui/calendar/) · [DatePicker](https://framework.hai-infra.com/ui/date-picker/) · [ScheduleInput](https://framework.hai-infra.com/ui/schedule-input/) · [CronExpressionBuilder](https://framework.hai-infra.com/ui/cron-expression-builder/)

<a id="status-labels"></a>

列表中用 `<Badge size="sm" variant="success">已启用</Badge>` 标明状态。可移除的筛选条件用 `Tag` 配合 `closable`。引入 `@h-ai/ui/styles/theme.css` 后，标签使用当前主题的语义色浅底和高对比文字。`outline` 保留轮廓。自定义背景时同时指定文字颜色，并在明暗两种主题下检查可读性。

`Avatar` 无图时优先显示 `placeholder`，未设置时使用姓名缩写。`ring` 绘制头像外圈。`Breadcrumb` 可用 `separator="/"` 替换默认箭头。

`<Progress value={67} step={10} striped showLabel />` 显示 60%，完成时显示 100%。`animated` 启用移动条纹，并尊重系统的减少动效设置。

`<FormField name="email"><Input /></FormField>` 提交时使用 `email`。内部框架控件显式传入的 `name` 优先。原生元素需自己设置 `name`。

`Radio` 和 `Rating` 提交选中值。例如选中 `xs` 和 3 星后，按控件名读取的结果是 `"xs"` 和 `"3"`。`CronExpressionBuilder` 禁用时不提交。把 `TagInput` 放入 `<FormField name="tags">`，用 `new FormData(form).getAll('tags')` 读取已确认的标签。草稿不参与提交，达到数量上限时仍可读到所有标签。

`Range.step` 应为有限正数。无效时滑块采用步长 1 并隐藏刻度。超过 101 个刻度时，滑块仍按原步长移动，只隐藏刻度。

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.normalizeScheduleInputConfig(value)` | 识别调度 schema | `value` 是 `x-hai-input` 的值。需要 `kind: 'schedule'`、有效的 IANA `timezone`、`precision: 'minute'`，`allowCron` 可省略。 | 归一化的 `ScheduleInputConfig`，无效值返回 `undefined` | `ui.normalizeScheduleInputConfig(rawMetadata)` |
| `ui.createDefaultCronBuilderState()` | 创建默认编辑状态 | 无参数。 | `CronBuilderState`，默认每天 10:00 | `ui.createDefaultCronBuilderState()` |
| `ui.cronExpressionToBuilderState(expression)` | 解析为可编辑状态 | `expression` 为字符串。 | `CronBuilderState`，复杂或无效表达式保留在手工模式 | `ui.cronExpressionToBuilderState('0 10 * * *')` |
| `ui.cronBuilderStateToExpression(state)` | 序列化编辑状态 | `state` 为当前 `CronBuilderState`。 | 可视模式返回五段 Cron，手工模式返回输入文本 | `ui.cronBuilderStateToExpression(state)` |
| `ui.isCronExpressionValid(expression)` | 检查 Cron 语法 | `expression` 为待校验字符串。 | `boolean`，业务字段可另外约束为五段 | `ui.isCronExpressionValid('0 10 * * *')` |
| `CRON_BUILDER_WEEKDAY_ORDER` | 读取编辑器的星期顺序 | 无参数。 | 周一到周日的数字字符串列表，周日为 `'0'` | `[...CRON_BUILDER_WEEKDAY_ORDER]` |

#### 场景：展示分批任务的进度

打开 [Progress 交互示例](https://framework.hai-infra.com/ui/progress/)，选择「预览重加密」并确认。示例在浏览器中模拟 230 个版本，分 100、100、30 个提交。首批完成时将 `value` 设为 100，`max` 设为 230，`showLabel` 显示 43%。可以停止、重新预览或重置演示。

实际接入[凭证管理页](credential.md#console-keys)时，`max` 取本次确认的版本数，`value` 累加成功批次返回的 `processed`。请求中断时重新查询剩余量。

<a id="choice-options"></a>

#### 选择项字段

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `value` | `T` | 必填 | 此选项被选中时写入绑定值。 |
| `label` | `string` | 必填 | 显示给用户的选项名称。 |
| `disabled` | `boolean` | 未设置（可选中） | 设为 `true` 时禁止选中此项。 |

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

选中 Done 时，页面输出 `done`。Archived 禁用，点击时 `status` 不变。

#### 场景：在日历和输入框中选择同一日期

输入 name、notes、status 是页面的 $state 字符串，enabled 为 boolean，score 为 number，tags 为 string[]。先从最小示例的 Input/按钮绑定开始，再把它们放入下文 Form。输入 Ada 后 name 为 Ada；提交只在原生校验通过后调用宿主 save。Calendar/DatePicker 的 date 使用 @internationalized/date 的 CalendarDate，而不是字符串。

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

两者共享 date，任意一处选择后另一处显示同一日期。

#### 场景：表单布局与校验

`Form` 和可嵌入原生 `<form>` 的 `FormLayout` 共用 `columns={1 | 2}`、`labelPosition="top" | "left"`、`labelWidth`（默认 `8rem`）。默认单列、标签独立成行；双列在容器不足 `36rem` 时收为单列，同行标签在容器不足 `28rem` 时改为上下排列。

`FormField.colSpan` 默认 `'auto'`：多行文本、文件/图片上传、TagInput 和多选 Combobox 自动占两列；`1` / `2` 显式覆盖。自定义宽控件标注 `data-form-wide`。标题、错误摘要、按钮及其他非 FormField 内容自动独占一行。字段可单独覆盖 `labelPosition` / `labelWidth`。

标签自动关联内部 UI 控件；已有控件 ID 或原生控件使用 `<FormField for="control-id">`。错误/提示通过 `aria-describedby` 关联，错误控件带 `aria-invalid`，只显示一份字段提示。`label` / `error` / `hint` 支持字符串或延迟翻译函数。

`Input`、`Textarea`、`Select` 和 `PasswordInput` 的原生校验使用内置中英日文提示；`validationMessage` 只覆盖失败提示，不让有效输入一直无效。应用通过 UI 的 `ui.setGlobalLocale` / `ui.createLocaleStore` 同步语言，已显示的校验错误即时更新。`Textarea` 支持 `minlength` / `maxlength`，`Select` 支持 `name`、必填校验和 FormData 序列化。

默认用 Toast 展示字段错误。即使上一条提示已关闭或自动消失，再次提交相同的无效输入仍会重新提示；修正输入后清除过期通知。控件保留错误边框、`aria-invalid` 和读屏关联说明。

文本控件输入后失焦显示前端校验错误，修正输入时即时更新；未输入的空字段留到提交时校验，避免默认焦点离开时挤动操作。CRUD 新增/编辑同样在输入后失焦或提交时校验，支持自定义校验文案，关闭重开清空校验状态。`Select` 在焦点离开触发器和选项后校验。`PasswordInput.minLength` 同时约束长度并用于强度计算；省略时不限制登录密码长度，强度计算仍以 8 位为基准。

`UserProfile.fieldConstraints` 按字段接收 `required`、`minlength`、`maxlength`、`pattern` 和 `validationMessage`（`pattern` 用于单行输入），让应用的用户名等业务规则复用失焦校验；`validationMessage` 支持延迟翻译函数。

`UserProfile.onsubmit` 接收 `UserProfileSubmitData`，其中每个字段都可省略。只提交已变化的可见字段，空字符串表示主动清空。没有改动时不会调用回调。返回 `true` 表示保存成功并退出编辑。返回 `false` 或抛错时保留草稿，抛错时还会显示统一提示。取消编辑可恢复 `user` 中已保存的值。

`CrudEditPanel.onsubmit` 只接收表单声明的可写字段，编辑时排除 `readonly` 字段；新建时仍可填写该字段。主键、关联展示值和审计时间不从整行记录自动回传，空值、`false` 和 `0` 保持原值。服务端继续使用严格 schema 校验。

`LoginForm`、`RegisterForm`、`ChangePasswordForm`、`ForgotPasswordForm`、`ResetPasswordForm`、`AuthPanel`、`UserProfile` 和 `FeedbackModal` 接受同一组布局参数。`CrudPage` 通过 `form` 传入；`CrudEditPanel` 直接接收。CRUD 字段支持 `colSpan`，`validation.message` 支持翻译函数；按钮与回车均先校验，修正后错误消失，客户端校验不能替代服务端校验。

```svelte
<script lang='ts'>
  import { Button, Form, FormField, Input, Textarea } from '@h-ai/ui'
  let name = $state('')
  let notes = $state('')
  let submitted = $state<Record<string, unknown>>({})
  const m = { name: () => '姓名', notes: () => '备注', save: () => '预览提交' }
  const save = (data: Record<string, unknown>) => { submitted = data }
</script>
<!-- Render a two-column form with fixed-width left labels. Valid submission passes the named fields to save; required validation blocks invalid submission. -->
<Form columns={2} labelPosition='left' labelWidth='6rem' onsubmit={save}>
  <!-- Render the required name caption using the app label. -->
  <FormField label={() => m.name()} required>
    <!-- Bind the required name field. Its name key appears in the submitted record. -->
    <Input name='name' bind:value={name} required />
  </FormField>
  <!-- Render the optional notes caption using the app label. -->
  <FormField label={() => m.notes()}>
    <!-- Bind the optional notes field. Its notes key is available on form submission. -->
    <Textarea name='notes' bind:value={notes} />
  </FormField>
  <!-- Render the labelled submit button, invoking form validation and submission on click. -->
  <Button type='submit'>{m.save()}</Button>
</Form>
<p role='status'>{JSON.stringify(submitted)}</p>
```
<a id="form-layout-guide"></a>

#### 场景：检查窄屏布局与保存失败

通用组件、主题和语言入口见 [UI 调用参数](ui.md#call-options)。

在页面中把选项直接传给组件。`Form` / `FormLayout` 默认一列、标签在上；`columns={2}` 适合宽容器，`labelPosition="left"` 让短标签对齐，`labelWidth` 按实际内容选择。`FormField.colSpan` 默认 `auto`，宽控件占满一行，自定义宽控件用 `data-form-wide`，也可明确指定 `1` 或 `2`。

```svelte
<script lang='ts'>
  import { FormField, FormLayout, Input } from '@h-ai/ui'
  let name = $state('')
  const m = { userName: () => '姓名' }
</script>
<!-- Arrange fields in two columns with 6rem left labels. -->
<FormLayout columns={2} labelPosition="left" labelWidth="6rem">
  <!-- Associate the app's name label with the input whose id is name. -->
  <FormField label={() => m.userName()} for="name">
    <!-- Keep the required input synchronized with name and report empty values through native validation. -->
    <Input id="name" bind:value={name} required />
  </FormField>
</FormLayout>
```

上例在页面本地声明姓名状态和演示文案；实际应用把文案换成自己的 i18n 函数。输入姓名会更新 name。配置立即改变布局，不需重启后端。

![一列、标签在上](../images/ui-form-one-top.png)

![两列、标签在左](../images/ui-form-two-left.png)

![窄屏自动收拢](../images/ui-form-mobile.png)

检查标签与 `for` / `id` 关联、Tab顺序、提交失败保留输入和防重复提交。校验错误统一Toast，控件保留 `aria-invalid` 和读屏说明；修正后清除旧提示，关闭提示后再次无效提交仍提示。服务端再次校验输入和权限。

保存型场景组件还要明确成功信号。`UserProfile.onsubmit` 接收表单值，返回 `boolean | Promise<boolean>`：只有 `true` 才退出编辑；`false` 或异常保留草稿。输入一个会被服务端拒绝的值时，应看到安全错误提示且仍能继续编辑；不要把“请求结束”当成“保存成功”。

<a id="schedule-input"></a>

#### 场景：选择调度时间或编辑 Cron

点击输入框选择预设或周期，也可以直接输入 Cron 表达式。选择工作日和 09:00，`schedule` 会立即更新。按 Esc 收起面板，焦点回到输入框。

从业务 schema 读取 `x-hai-input` 元数据，再把归一化的配置传给控件。组件省略配置时使用北京时间和分钟精度，`allowCron` 缺省为 `false`。时分通过下拉框选择，小时范围为 00–23，分钟范围为 00–59。下面指定洛杉矶时区，接受日期时间和五段 Cron。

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

选中 2030 年 7 月 22 日 10:05 时，提交值为 `2030-07-22T10:05:00-07:00`。遇到夏令时跳过的分钟时，表单会提示调整。重叠的分钟默认选较早的一次，已回填的合法偏移会保留。时间到期后提交会被拦截，焦点回到当前可见输入。手工 Cron 表达式的执行行为由宿主决定。

Node 端可通过 `@h-ai/ui/components/compounds/schedule-input` 导入归一化函数和类型，该入口无需加载 Svelte。

<a id="overlays"></a>

### 打开弹窗与菜单：弹层组件

用 open 状态控制弹窗、抽屉和确认操作；菜单与提示连接到同一页面中的按钮。

#### 接口清单

[Modal](https://framework.hai-infra.com/ui/modal/) · [Drawer](https://framework.hai-infra.com/ui/drawer/) · [Confirm](https://framework.hai-infra.com/ui/confirm/) · [Popover](https://framework.hai-infra.com/ui/popover/) · [Dropdown](https://framework.hai-infra.com/ui/dropdown/) · [Tooltip](https://framework.hai-infra.com/ui/tooltip/)

`Drawer` 的 `children` 放在独立滚动的正文区，`footer` 片段保留在下方。底栏里的提交按钮用 `form` 属性关联正文中的表单 ID。`safeArea` 默认开启，外层已处理安全区时可传 `false`。

#### 场景：打开订单详情并关闭弹窗

输入 open 是 $state(false)，confirm 是应用确认回调。把按钮与 Modal 放在同一个组件，点击按钮看到 Order 42，关闭后 open 还原 false。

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

提交期间，Modal/Drawer 内当前聚焦的控件被禁用、隐藏或移除时，焦点会转移到仍可操作的控件；没有可操作控件时保留在面板上，Tab 与 Shift+Tab 均不会进入背景。控件恢复后可继续使用键盘访问。嵌套弹窗只修复最上层的焦点，F8 仍可进入 Toast 并返回。

#### 场景：弹层

`Popover` 默认挂载到 `body`。在 `click` 模式下按 Enter 或空格打开后，焦点进入面板，按 Escape 关闭并返回触发控件。需要内联挂载时使用 `portal={false}`。

在 Modal/Drawer 内，Popover 的 portal 内容参与所属弹窗的 Tab 与 Shift+Tab 顺序，保持在模态边界内；关闭后撤销登记并恢复触发位置。

<a id="tables"></a>

### 展示记录与导航：数据组件

把已经加载的记录和列定义传给组件；翻页、排序、切换标签时由应用加载所需内容。

#### 接口清单

[Card](https://framework.hai-infra.com/ui/card/) · [JsonViewer](https://framework.hai-infra.com/ui/json-viewer/) · [DataTable](https://framework.hai-infra.com/ui/data-table/) · [Accordion](https://framework.hai-infra.com/ui/accordion/) · [MasterDetail](https://framework.hai-infra.com/ui/master-detail/) · [TreeView](https://framework.hai-infra.com/ui/tree-view/) · [LogViewer](https://framework.hai-infra.com/ui/log-viewer/) · [Timeline](https://framework.hai-infra.com/ui/timeline/) · [Tabs](https://framework.hai-infra.com/ui/tabs/) · [Pagination](https://framework.hai-infra.com/ui/pagination/) · [Breadcrumb](https://framework.hai-infra.com/ui/breadcrumb/) · [Steps](https://framework.hai-infra.com/ui/steps/) · [Skeleton](https://framework.hai-infra.com/ui/skeleton/) · [Empty](https://framework.hai-infra.com/ui/empty/) · [Result](https://framework.hai-infra.com/ui/result/) · [PageHeader](https://framework.hai-infra.com/ui/page-header/)

<a id="datatable-options"></a>

#### 数据表列与排序字段

数值列采用驼峰 `At` 或蛇形 `_at` 结尾时按毫秒时间戳显示，其他数值保持原值。需要按其他规则显示时使用列的 `render`。

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `columns[].key` | `keyof T` / `string` | 必填 | 选择显示及排序使用的字段。 |
| `columns[].label` | `string` | 必填 | 表头显示的文案。 |
| `columns[].width` | `string` | 自动 | 设置列宽，例如 `8rem`。 |
| `columns[].align` | `left` / `center` / `right` | 继承表格样式 | 设置单元格的水平对齐方式。 |
| `columns[].sortable` | `boolean` | 未启用 | 启用后点击表头排序。没有 `onsort` 时只对当前 `data` 排序。 |
| `columns[].render` | `(item: T) => string` | 使用字段值 | 接收整行，生成单元格文字。提供 `cell` 片段时由片段渲染。 |
| `columns[].onclick` | `(item: T) => void` | 未设置 | 点击这列的单元格时接收对应行。 |
| `selection` | `single` / `multiple` | 关闭 | 在左侧添加单选或多选列。多选表头只操作本页可选行，部分选中显示半选。 |
| `selectedKeys` | `(string \| number)[]` | `[]` | 通过 `bind:selectedKeys` 保留其他页的键。使用稳定且唯一的字符串或数字 `keyField`，勾选不写入表格偏好。 |
| `isRowSelectable` | `(row: T) => boolean` | 全部可选 | 返回 `false` 禁用该行并排除在全选之外。 |
| `onselectionchange` | `(keys) => void` | 可选 | 每次更改返回完整键列表，勾选不会触发 `onrowclick`。 |
| `preferencesKey` | `string` | 省略或空串时关闭 | 为每张表提供稳定的键，启用表头「列设置」并在浏览器记住排序、列顺序和显隐。[存储示例](../data/ui.md#table-preferences) |
| `sortKey / sortDir` | `string` / `asc` / `desc` / `null` | 未排序 | 提供 `onsort` 时，由这两个字段控制当前排序。 |
| `onsort` | `(key, dir) => void` | 当前数据由组件排序 | 提供后由宿主读取排序请求并传入新数据，组件不再本地排序。 |

启用偏好后，表格在客户端挂载或切换键时恢复列布局和排序。每列的 `key` 转为字符串后必须唯一。组件忽略已删除的列，在已有顺序后追加新列。浏览器禁止持久化时，当次操作仍然生效。

受控表格优先采用宿主传入的 `sortKey` 和 `sortDir`。如果没有指定 `sortKey`，且已保存的列仍允许排序，组件会调用一次 `onsort(key, dir)` 请求恢复，可能触发额外查询。

<a id="table-sort-storage"></a>

#### 首次查询时恢复排序

服务端分页的用户表可以在客户端首次查询前读取排序，避免先按默认顺序加载一遍。显式指定的排序优先。将最终的字段和方向同时传给请求和 `DataTable` 的 `sortKey`、`sortDir`，表格使用同一个 `preferencesKey`。

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.readTableSort` | 读取已保存的排序 | 表格键和允许排序的字段数组，均必填 | 返回 `{ key, dir }`。没有有效偏好、字段不在允许范围或存储不可用时返回 `undefined` | `ui.readTableSort('users', ['username', 'createdAt'])` |
| `ui.clearTableSort` | 只清除排序 | 表格键，必填 | 写入成功返回 `true`。空键或无法写入时返回 `false` | `ui.clearTableSort('users')` |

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

重置时使用返回的查询参数重新加载第一页，同时更新受控表头。即使无法持久化，当前查询仍可恢复默认排序。清除排序会保留列顺序和显隐。「恢复默认列」保留排序。参见[表格偏好示例](../data/ui.md#table-preferences)。

<a id="table-details"></a>

#### 主从表与列统计

父表和每个子表独立选择 `data` 或 `loadPage`。静态全量数组传 `pagination` 时先排序再分页。异步模式优先使用 `loadPage({ page, pageSize, sortKey, sortDir, signal })`，返回 `Promise<{ items, total }>`，总数按筛选后的全部记录计算。加载函数应保持引用稳定，把 `signal` 传给请求，并在服务端校验排序字段与权限。子表展开时才挂载，收起后中止请求。失败可在原表重试，旧响应会被忽略。

异步默认显示内置分页。`bind:page` 从 1 开始，`bind:pageSize` 默认 10，切换排序或条数回到第 1 页。`pagination` 可配置 `showTotal`、`showPageInfo`、`showFirstLast`、`showJumper`、`showSizeChanger`、`pageSizeOptions` 和 `labels`。保留外置分页时传 `pagination={false}`。子表默认继承父表 `density`，可显式覆盖。紧凑、标准、宽松的内置分页对应 `xs`、`sm`、`md`，按钮、文字、条数选择和跳页框同步变化，每页条数保持不变。

`defaultExpanded` 和 `showExpandAll` 默认均为 `false`。前者展开首次出现的可展开行，显式传入的 `expandedKeys`（包括空数组）优先。后者在表头显示双箭头，展开或收起本页可展开行，跳过 `isRowExpandable` 返回 false 的行，保留其他页的展开键。手动收起的行在同一表实例内排序、翻页后保持收起。需要跨卸载保留子表状态时，按父键绑定子表页码和排序。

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

在 `rowDetail(row)` 中放入子表和分页器。每条主记录使用唯一的字符串或数字主键，同一个键跟随排序和翻页。按主键保存子表页码、排序条件和加载状态，避免一张子表翻页时带动其他子表。通过 `bind:expandedKeys` 设置展开行，`isRowExpandable` 跳过无明细的记录，`onexpandedchange` 接收最新主键列表。需要按需加载时，可在此回调中请求新展开行的数据。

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
  columns={[{ key: 'id', label: '订单', aggregate: 'count' }]}
  isRowExpandable={order => order.items.length > 0}>
  {#snippet rowDetail(order)}
    {const page = $derived(pages[order.id] ?? 1)}
    <DataTable keyField="sku" data={order.items.slice((page - 1) * 2, page * 2)}
      columns={[{ key: 'sku', label: '商品' },
        { key: 'qty', label: '数量', sortable: true, aggregate: ['sum', 'avg'] }]}>
      {#snippet actions(item)}
        <Button onclick={() => onview(item.sku)}>查看</Button>
      {/snippet}
    </DataTable>
    <Pagination {page} pageSize={2} total={order.items.length}
      onchange={next => pages[order.id] = next} />
  {/snippet}
</DataTable>
```

`striped` 默认开启。交替底色只计主记录，展开行、表尾和子表不改变父表的条纹顺序。设置 `striped={false}` 可以关闭。

`columns[].aggregate` 可指定一项或多项。在 `page` 范围，统计读取传入 `data` 的原始字段。隐藏列也会隐藏该列的统计。计数 `count` 忽略空值、空白字符串和非有限数字，零和布尔值会计入。合计 `sum`、平均 `avg`、最小值 `min`、最大值 `max` 只使用有限数字。没有有效数字时显示「—」。

![工时与积分的本页统计](../images/ui-table-aggregates.png)

大表使用 `maxHeight="23rem"` 限制滚动区域。表头和统计行在滚动时保持可见。设置 `showDensity` 后，可在表头切换紧凑、标准和宽松三档行距，用 `bind:density` 获取 `compact`、`normal` 或 `comfortable`。让 `Pagination` 控制当前页和每页条数，切换条数时回到第一页。只把本页记录传给 `data`。

![一万条记录中每页展示 25 行](../images/ui-table-large.png)

<a id="table-selection"></a>

#### 跨页勾选与批量操作

表头默认选择或取消本页。传入筛选结果中所有可选行的 `allSelectableKeys` 后，勾满一页即可点击「选择全部 6 条」。表头箭头提供本页、全部和取消操作。选中两页后点「取消本页选择」，另一页仍勾选。清空选择只移除当前筛选范围内的键。

服务端分页时，换页更新 `data` 并保留 `selectedKeys`。筛选或权限变化后更新全量可选键，排除其他页的禁选记录。`isRowSelectable` 负责检查传入的行。仅有记录总数时使用本页模式，缺少键列表时跨页全选不可用。批量操作由宿主提供并核对权限。

![跨页选中两页共六项](../images/ui-component-table-selection.png)

表头和统计行共用 `bind:selectionScope`。在表尾切换范围会保留已选行。统计针对当前页（`page`）或全部筛选结果（`all`），逐行勾选不影响统计。只需要跨页统计时可以单独传 `loadAggregates`。

在 `all` 范围，`loadAggregates({ columns, signal })` 收到可见统计列，例如 `[{ key: "hours", methods: ["sum", "avg"] }]`。把查询条件和列传给应用的统计接口，并转发取消信号。接口应按列表相同的权限和筛选条件计算，不传页码，返回如 `{ hours: { sum: 84, avg: 14 } }`。切换条件、账号或修改数据后更新 `aggregateKey`，翻页时保持不变。切回本页或重新请求会中止旧请求。失败后可重试，未接入时有提示，缺失的值显示「—」。下面用六条本地记录模拟异步接口。

```svelte
<script lang='ts'>
  import { DataTable, Pagination } from '@h-ai/ui'
  const rows = [4, 6, 8, 12, 24, 30].map((hours, id) => ({ id, hours }))
  let page = $state(1)
  let selectedKeys = $state<(number | string)[]>([])
  let selectionScope = $state<'page' | 'all'>('page')
</script>

<DataTable data={rows.slice((page - 1) * 3, page * 3)} keyField="id"
  columns={[{ key: 'id', label: 'ID' }, { key: 'hours', label: '工时', align: 'right', aggregate: ['sum', 'avg'] }]}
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

#### 后台业务页如何组合组件

用 `TreeNode.icon` 指定图标类名或接收选中、展开状态的 Svelte 片段。点击图标或名称选择节点，点击箭头展开或收起。方向键移动，回车或空格选择。搜索名称和说明，清空后恢复展开状态。每个 `id` 在全树唯一，`item` 可自定义节点正文。

- **仪表盘与权限分布** 仪表盘用 `MetricCard` 显示数量，有访问权限时可点击进入对应列表。权限页区分匹配总数和本页统计，`Popover` 展示本页资源和操作的数量分布。
- **角色与权限** 打开角色详情，用 `TreeView` 搜索权限目录。`MasterDetail` 在旁边列出当前分组的权限。切换分组只改变查看范围，不会修改授权。
- **用户与审计** 用 `filterSummary` 展示已提交的筛选和来源，用 `resultCount` 显示匹配总数。移除一项只清除该项。编辑中的其他条件留到下次提交。
- **阅读日志** 用 `DataTable` 勾选当前页的记录，在 `Drawer` 里通过 `LogViewer` 按时间正序阅读。换页或查询后清空勾选。摘要省略原始详情、资源路径的查询参数和片段。

![角色详情中的权限目录与分组记录](../images/ui-admin-roles.png)

<a id="pagination-options"></a>

#### 分页控件参数

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `page / total` | `number` | 调用方提供 | 当前页码和匹配记录总数，页码从 1 开始。 |
| `pageSize` | `number` | `10` | 用于计算一共有几页。 |
| `showTotal / showPageInfo / showFirstLast` | `boolean` | `true` | 分别显示总条数、页码说明、首页和末页按钮。 |
| `showJumper / showSizeChanger` | `boolean` | `false` | 分别显示页码跳转输入框和每页条数选择器。 |
| `pageSizeOptions` | `number[]` | `[10, 20, 50, 100]` | 仅在显示每页条数选择器时用于生成候选项。 |
| `labels` | `PaginationProps["labels"]` | 组件当前翻译 | 覆盖分页文字。总数 `total` 使用 `{count}`，每页文案 `pageSize` 使用 `{size}`，`pageInfo` 使用 `{page}` 和 `{total}`。 |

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

表格初次显示 Bex、Ada。首次点击 Name 表头后显示 Ada、Bex。分页有 5 页，输入页码 3 后输出 `3`。

#### 场景：导航

`Dropdown` 的 `click` 和 `hover` 模式将菜单挂载到 `body`。在 `manual` 模式下，调用方通过 `class` 切换 `dropdown-open` 来控制内联菜单。
#### 场景：data-* 属性透传

公开 Svelte 组件支持把调用方传入的 `data-*` 属性透传到组件根节点或主交互节点，便于测试选择器、埋点和自动化标记。普通未知属性不会被透传。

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

无需再为了 `data-testid` 单独封装按钮、输入框或弹层组件。

ACP 控件和反馈组件也支持直接传入 `data-*`。`AcpStopButton` 将这些属性放在按钮上，`FeedbackForm` 放在表单上，`FeedbackModal` 放在 `dialog` 上。

<a id="mobile"></a>

### 适配手机操作：移动组件

为手机提供底部导航、上拉操作和刷新手势；网络请求仍由应用回调执行。

#### 接口清单

[ActionSheet](https://framework.hai-infra.com/ui/action-sheet/) · [AppBar](https://framework.hai-infra.com/ui/app-bar/) · [BottomNav](https://framework.hai-infra.com/ui/bottom-nav/) · [InfiniteScroll](https://framework.hai-infra.com/ui/infinite-scroll/) · [PullRefresh](https://framework.hai-infra.com/ui/pull-refresh/) · [SafeArea](https://framework.hai-infra.com/ui/safe-area/) · [SwipeCell](https://framework.hai-infra.com/ui/swipe-cell/)

#### 场景：响应手机导航、刷新与加载操作

应用为导航、底部操作面板和滑动单元格提供对应的操作项。`loadMore` 使下一页记录追加到列表，读取完最后一页后将 `hasMore` 设为 `false`。`refresh` 重新查询第一页。页面和独立列表都可以触底加载，异步查询由应用回调执行。

<a id="workspace"></a>

### 组织工作区与设置：布局组件

用工作区布局安排标题、操作和内容，把查询条件保留在页面状态中。

#### 接口清单

[SettingsModal](https://framework.hai-infra.com/ui/settings-modal/) · [SettingsLayout](https://framework.hai-infra.com/ui/settings-layout/) · [WorkspaceLayout](https://framework.hai-infra.com/ui/workspace-layout/) · [FilterBar](https://framework.hai-infra.com/ui/filter-bar/) · [TableToolbar](https://framework.hai-infra.com/ui/table-toolbar/) · [WorkspaceSidebar](https://framework.hai-infra.com/ui/workspace-sidebar/) · [WorkspaceLink](https://framework.hai-infra.com/ui/workspace-link/) · [WorkspaceNavigation](https://framework.hai-infra.com/ui/workspace-navigation/)

<a id="workspace-navigation"></a>

#### 在业务应用中接入工作区导航

`WorkspaceSidebar` 用 `header`、`children` 和 `footer` 放置品牌、导航与底部操作。导航使用 `nav > a`，链接用 `aria-current="page"` 标出当前页，用 `aria-current="true"` 标出当前分组。折叠与宽度由应用和 `SplitPane` 管理，窄屏可在 `Drawer` 里复用相同菜单。

工作区有二级页面时，用 `WorkspaceNavigation` 包住内容，把 `children(navigation)` 的参数原样传给 `WorkspaceLayout`。组件不会请求数据、推断权限或改写路由。应用先过滤权限、生成地址，再让一级菜单指向首个可访问页面。仅需自定义顶栏时可以继续直接传 `WorkspaceLayout.navigation`。首页的 `WorkspaceLink` 接收 `href`、`label`、可选的 `description`、`icon` 和 `layout="tile"`。

| 输入 | 用法 |
| --- | --- |
| `items: readonly WorkspaceNavigationItem[]` | 页面为 `{ label, href }`，分组为 `{ label, children }`。链接地址唯一，同级分组名称唯一，空组自动移除。 |
| `label: string`、`current?: string` | 分区名与当前地址。使用与 `href` 一致的完整路径，包括用于定位的查询参数或锚点。未匹配时不标记当前页。 |
| `mode?` | `auto` 默认按授权结果、结构和实测空间决定。`horizontal` 横排并保留分组路径，`vertical` 纵排，`tree` 提供折叠和搜索。[布局选择](../design/README.md#navigation) |
| `children?`、`footer?` | 传入工作区时侧栏可收起、调宽。容器不足 640 CSS px 使用抽屉。省略 `children` 时仅渲染菜单，适合在已有移动抽屉中用 `vertical` 或 `tree`，此时不再创建抽屉。`footer` 放在侧栏底部。 |
| `onselect?: (href: string) => void` | 供宿主关闭抽屉，原生链接继续导航。`class` 作用于外层，`data-*` 透传给导航，页面项的 `data-*` 透传给链接。 |

下例对应订单页。业务项目把 `current` 绑定到实际路由，并提供本地化标签。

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

#### 场景：紧凑工作区与可收起筛选

`WorkspaceLayout` 统一导航、内容区和可选页脚：顶栏采用紧凑高度，主内容使用 12/16px 内边距；没有页脚时不预留高度。通过 `title` 提供导航中的页面标题，`leading/actions/footer` 为 snippet，`data-*` 透传内容 main。父布局需传递剩余高度及 min-height: 0。

同名 `PageHeader` 自动省略重复标题，保留说明和操作；`SettingsLayout` 复用该行为。工作区中的 `CrudPage` 默认不重复显示页面标题，操作并入工具栏；独立使用仍显示标题，可用 `showHeader` 显式覆盖。

`FilterBar` 的 leading 和 actions 保持可见，children 默认收起，`bind:expanded` 控制展开，`activeCount` 提示已启用条件，`onreset` 提供内置三语重置按钮。收起保留控件和值；应用传入的回调可以清空筛选条件并重新发起查询。`TableToolbar` 复用该布局并提供原生查询表单，`CrudFilterBar` 复用相同实现；`onsearch` 在提交时读取当前绑定的搜索和筛选草稿，`onfilterchange` 只通知草稿变化。`onreset`（TableToolbar 使用 `onclearfilters`）必须同步清空宿主已提交条件并重新查询。列表排序使用 DataTable 的 `sortKey`、`sortDir`、`onsort`。 扩展筛选按容器宽度自适应为 1/2/4/6 列，字段横向间距 20px、纵向间距 16px，标签和控件分别对齐；日期范围占两列，窄屏占整行。

下例的 m、statusOptions、clearFilters 和 loadRows 由业务应用提供；清空回调须重置搜索及全部条件。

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

### 报告操作结果：`toast`、`messageBox`

把成功、失败和确认交给共享通知容器；可按返回 ID 移除单条提示。

#### 接口清单

[Alert](https://framework.hai-infra.com/ui/alert/) · [ToastContainer](https://framework.hai-infra.com/ui/toast-container/) · [ErrorPage](https://framework.hai-infra.com/ui/error-page/)

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.useToastFeedback(message, variant?)` | 操作结果提示 | `message` 是返回本地化消息或空值的函数，`variant` 可省略，默认 `error`。 | `void; source-owned toast lifecycle` | `ui.useToastFeedback(() => ui.errorMessage(error))` |
| `ui.notifySuccess(message, duration?)` | 操作结果提示 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `toast ID string` | `ui.notifySuccess(m.saved())` |
| `ui.notifyInfo(message, duration?)` | 操作结果提示 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `toast ID string` | `ui.notifyInfo(m.loading())` |
| `ui.notifyWarning(message, duration?)` | 操作结果提示 | `message` 是要显示的本地化警告；`duration` 是关闭前的毫秒数，默认 5000，0 表示持续显示。 | `toast ID string` | `ui.notifyWarning(m.warning())` |
| `ui.notifyError(error, fallback?, duration?)` | 操作结果提示 | `error` 是用于提取安全文案及追踪编号的错误；`fallback` 是无法提取文案时显示的本地化文字；`duration` 默认 5000 毫秒，0 表示持续显示。 | `toast ID string; internal exception text hidden` | `ui.notifyError(error, m.retry())` |
| `ui.errorMessage(error, fallback?)` | 操作结果提示 | `error` 是待提取安全文案的错误；`fallback` 是无法提取时使用的本地化文字。 | `safe localized string` | `ui.errorMessage(error, m.retry())` |
| `ui.toast.add(props)` | 共享提示队列 | `props` 指定正文、类型、显示时长、位置及关闭方式。见[通知字段表](#toast-options)。 | `string item ID` | `ui.toast.add({ message: m.saved(), variant: "success" })` |
| `ui.toast.success(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.toast.success(m.result())` |
| `ui.toast.info(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.toast.info(m.result())` |
| `ui.toast.warning(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.toast.warning(m.result())` |
| `ui.toast.error(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.toast.error(m.result())` |
| `ui.toast.remove(id)` | 共享提示队列 | `id` 是创建提示时返回的编号，用于定位要操作的提示。 | `void` | `ui.toast.remove(id)` |
| `ui.toast.clear()` | 共享提示队列 | 无参数。 | `void` | `ui.toast.clear()` |
| `ui.message.add(options)` | 共享提示队列 | `options` 可传本地化正文或包含正文、类型、时长和关闭方式的对象。见[消息字段表](#message-options)。 | `string item ID` | `ui.message.add({ message: m.saved(), type: "success" })` |
| `ui.message.success(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.message.success(m.result())` |
| `ui.message.info(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.message.info(m.result())` |
| `ui.message.warning(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.message.warning(m.result())` |
| `ui.message.error(message, duration?)` | 共享提示队列 | `message` 是显示的本地化正文；`duration` 是自动关闭前的毫秒数，默认 3000，设为 0 时持续显示。 | `string item ID` | `ui.message.error(m.result())` |
| `ui.message.remove(id)` | 共享提示队列 | `id` 是创建提示时返回的编号，用于定位要操作的提示。 | `void` | `ui.message.remove(id)` |
| `ui.message.clear()` | 共享提示队列 | 无参数。 | `void` | `ui.message.clear()` |
| `ui.toast.pause(id)` | 提示计时 | `id` 是创建提示时返回的编号，用于定位要操作的提示。 | `void` | `ui.toast.pause(id)` |
| `ui.toast.resume(id)` | 提示计时 | `id` 是创建提示时返回的编号，用于定位要操作的提示。 | `void` | `ui.toast.resume(id)` |
| `ui.messageBox.confirm(options)` | 异步确认弹窗 | `options` 可传本地化正文或配置标题、按钮和关闭行为的对象。见[弹窗字段表](#message-box-options)。 | `Promise<boolean>; host handles confirmation/cancellation` | `ui.messageBox.confirm({ message: m.confirm() })` |
| `ui.messageBox.alert(options)` | 异步确认弹窗 | `options` 可传本地化正文或配置标题、按钮和关闭行为的对象。见[弹窗字段表](#message-box-options)。 | `Promise<boolean>; host handles confirmation/cancellation` | `ui.messageBox.alert({ message: m.confirm() })` |

<a id="toast-options"></a>

##### Toast 通知参数

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `message` | `string` | 必填 | 提示中显示的本地化正文。 |
| `variant` | `Variant` | `info` | 决定通知的视觉样式。 |
| `duration` | `number` | `3000` ms | 从显示时开始计时。设为 0 时不自动关闭。 |
| `position` | `top-right` / `top-center` / `top-left` / `bottom-right` / `bottom-center` / `bottom-left` | `bottom-right` | 提示出现的位置。上下各有左、中、右三个选项，全部共用一个队列。 |
| `dismissible` | `boolean` | `true` | 控制手动关闭按钮。 |
| `traceId` | `string` | 未设置 | 有可公开的追踪编号时显示排查入口，展开后才显示编号。 |

<a id="message-options"></a>

##### 行内消息参数

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `message` | `string` | 必填 | 要显示的本地化消息。若直接传字符串，它就是正文。 |
| `type` | `info` / `success` / `warning` / `error` | `info` | 决定同一提示队列中这条消息的样式。 |
| `duration` | `number` | `3000` ms | 自动关闭前的毫秒数。设为 0 时不自动关闭。 |
| `closable` | `boolean` | `true` | 是否显示手动关闭按钮。 |

<a id="message-box-options"></a>

##### 确认弹窗参数

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `message` | `string` | 必填 | 弹窗正文。直接传字符串等于提供此字段，HTML 标签按原样显示。 |
| `title` | `string` | 当前语言的标题 | 覆盖标题。 |
| `type` | `confirm` / `alert` | 由入口指定 | 可显式覆盖入口选择的模式。取消按钮仍由 `showCancel` 控制。 |
| `iconType` | `info` / `success` / `warning` / `error` | 确认 `warning`，提示 `info` | 覆盖正文旁的图标。 |
| `confirmText` | `string` | 当前语言的确认文案 | 覆盖确认按钮文字。 |
| `cancelText` | `string` | 当前语言的取消文案 | 显示取消按钮时使用。 |
| `confirmVariant` | `default` / `primary` / `warning` / `error` | `primary` | 决定确认按钮样式。 |
| `showCancel` | `boolean` | 确认 `true`，提示 `false` | 切换取消按钮的可见性。 |
| `closeOnClickModal` | `boolean` | `true` | 点遮罩时是否触发关闭。 |
| `showClose` | `boolean` | `true` | 是否显示右上角关闭按钮。 |
| `beforeClose` | `MessageBoxOptions["beforeClose"]` | 未设置 | 确认、取消或关闭时接收动作和可设置加载状态的实例。返回或异步解析为 `false` 时，弹窗继续打开。 |

#### 场景：Toast 通知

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

默认在右下角浮动显示，不占页面布局；由 UI 模块统一使用提示蓝、成功绿、警告黄、错误红等主题语义色，以浅色底、细色边和对应图标区分，并保留轻阴影，支持手工关闭。多个提示进入同一 FIFO 队列，逐条展示，每条从展示时开始计时（默认 3 秒，`duration: 0` 等待手工关闭）。根布局只挂载一次 `<ToastContainer />`。用 `ui.notifySuccess(m.saved())` 复用统一位置；`m.saved()` 是应用自身的翻译函数。可选 `bottom-right`（默认）、`top-right`、`bottom-center`、`top-center`、`bottom-left`、`top-left`。登录、改密、保存、删除、上传等操作成功或失败均使用 Toast；字段校验可选择就地显示，避免重复通知。字段保留错误标记与读屏关联，持续业务状态和恢复操作留在原位；`Alert` 只支持 info/success。

按 F8 聚焦当前提示，再按 F8 返回原控件；提示获得焦点后，Escape 关闭可关闭的提示并恢复焦点，Enter 激活关闭按钮。Modal 内同样可用，关闭提示不会关闭弹窗。不可关闭的提示仍可聚焦阅读并返回；自动消失也会恢复焦点。

> 已内置 `ui.notifySuccess` / `ui.notifyError` / `ui.notifyInfo` / `ui.notifyWarning`，无需应用自建工具：`ui.notifyError(err, fallback?)` 隐藏普通 `Error` 的内部原文，显示兜底文案并保留 traceId；字符串参数必须是已本地化的安全文案，不能传入未知 `core.err.message`。默认成功 3s / 失败 5s。

需要把 HaiResult 失败交给使用 Promise 的组件时，使用 `throw new Error(result.error.message, { cause: result.error })` 保留完整错误。`ui.errorMessage` / `ui.notifyError` 会从 Error.cause 链读取安全的业务原因和 traceId；5xx 和未知异常仍使用安全兜底。异常链有深度限制并防止循环，不能直接显示底层异常文本。

响应式组件可在初始化时调用 `ui.useToastFeedback(() => error)`，传入已完成安全映射和本地化的操作消息；队列中相同类型、相同消息合并，通知独立于来源组件生命周期。来源消息更新或清空时替换或移除该来源的旧通知；重复比较同时包含 traceId。`message` 入口也共用此队列、样式和关闭行为；`MessageContainer` 复用 `ToastContainer`，根布局只选择一个容器。

状态层可从轻量入口 `@h-ai/ui/toast` 导入 `ui`，通过 `ui.toast`、`ui.useToastFeedback`、`ui.notifySuccess`、`ui.notifyError`、`ui.notifyInfo`、`ui.notifyWarning` 和 `ui.errorMessage` 使用通知，不会连带加载组件及引导 CSS；`ToastContainer` 仍从组件入口导入并在根布局挂载。

默认不显示 traceId。可以传 `ui.toast.add({ message: m.retry(), variant: 'warning', traceId })`；已有安全文案中的 `(traceId: …)` 也会自动分离。小图标展开“问题追踪编号”、复制按钮及联系客户支持或开发人员时提供编号的说明。复制失败时可手动选择编号。悬停、聚焦或展开时暂停计时，结束后继续剩余时间；也可调用 `ui.toast.pause(id)` / `ui.toast.resume(id)`。warning/error 使用 Toast；字段的可见错误文案也由 Toast 统一展示，保留 aria-invalid、读屏描述和原位恢复操作。

#### 场景：统一操作提示的位置

应用先取得翻译文案，再调用 `showSaved(m.saved())`。成功提示和普通提示共用应用入口设置的位置（默认右下角），按队列顺序展示。

每个应用只挂载一个有效提示容器，默认使用右下角。有产品级位置要求时统一设置根容器。下面的参数 message 来自应用语言资源。

```ts
import { ui } from '@h-ai/ui/toast'

export function showSaved(message: string) {
  return ui.toast.add({ message, variant: 'success' })
}

export function showNotice(message: string) {
  return ui.toast.add({ message })
}
```

#### 场景：全局消息框与错误页预设

在全局布局挂载一次 `MessageBoxContainer` 即可显示队列中的 `MessageBoxDialog`。从业务事件处理函数调用 `ui.messageBox.confirm`，等待用户选择。

```svelte
<script lang='ts'>
  import { Button, MessageBoxContainer, ui } from '@h-ai/ui'

  let accepted = $state<boolean | undefined>(undefined) // 保存尚未选择、确认或取消状态。

  async function ask() {
    accepted = await ui.messageBox.confirm({ message: '保存这份资料？' }) // 输入文案，得到确认 true 或取消 false。
  }
</script>

<MessageBoxContainer /> <!-- 挂载队列视图，每个条目渲染一个 MessageBoxDialog。 -->
<Button onclick={ask}>保存</Button> <!-- 用户点击后触发确认流程。 -->
{#if accepted !== undefined}
  <p>{accepted ? '已确认' : '已取消'}</p> <!-- 按交互结果展示状态。 -->
{/if}
```

自定义队列渲染器时，将队列项 `item` 分别传给 `await messageBox.handleConfirm(item)`、`await messageBox.handleCancel(item)` 或 `await messageBox.handleClose(item)`。三者返回 `Promise<void>`，在允许关闭时解决原来的交互 Promise。使用默认容器时由组件自动调用。

```ts
import { ui } from '@h-ai/ui'

const preset = ui.resolveErrorPreset(503) // 输入 HTTP 状态，返回对应预设的 code、文案键和图标。
const fallback = ui.resolveErrorPreset(undefined) // 输入缺省状态，返回通用错误预设。
```

#### 场景：Toast位置、时长和排查信息

根布局只挂载一个 `ToastContainer`。所有警告/错误均由它显示，`Alert` 仅支持 `info` / `success` 持续信息；恢复按钮留在原页面，用户能继续处理。

```ts
import { ui } from '@h-ai/ui/toast'

export function warn(message: string) {
  return ui.toast.add({ message, variant: 'warning', duration: 0 })
}
```

警告继承应用的位置，手动关闭前持续显示。

![默认正文不显示编号](../images/feedback-conflict.png)

![展开后说明用途并提供复制](../images/feedback-conflict-diagnostics.png)

编号用于联系客户支持/开发定位日志，不显示堆栈、SQL或密钥。悬停、聚焦、展开时暂停计时，交互结束按剩余时间恢复；复制拒绝时可手动选择。F8进入/返回提示，Escape关闭并恢复焦点。

#### 场景：短暂显示保存成功的提示

```ts
import { ui } from '@h-ai/ui'

const id = ui.message.add({ message: '已保存 2 条记录', type: 'success', duration: 2000 })
```

返回提示 ID。页面显示成功消息，2 秒后自动关闭。

#### 场景：请求用户确认操作

示例要求根布局已挂载 `MessageBoxContainer`。

```ts
import { ui } from '@h-ai/ui'

const accepted = await ui.messageBox.confirm({
  message: '提交 2 条草稿？',
  closeOnClickModal: false,
})
```

点击遮罩时仍显示弹窗，点击确认后 `accepted` 为 `true`，点击取消则为 `false`。

<a id="auth"></a>

### 接入登录与权限交互：认证组件

表单收集凭据并调用应用提供的认证动作；公开策略决定显示哪些入口，服务端决定能否通过。

#### 接口清单

[AuthPanel](https://framework.hai-infra.com/ui/auth-panel/) · [AuthShell](https://framework.hai-infra.com/ui/auth-shell/) · [LoginForm](https://framework.hai-infra.com/ui/login-form/) · [RegisterForm](https://framework.hai-infra.com/ui/register-form/) · [ForgotPasswordForm](https://framework.hai-infra.com/ui/forgot-password-form/) · [ResetPasswordForm](https://framework.hai-infra.com/ui/reset-password-form/) · [ChangePasswordForm](https://framework.hai-infra.com/ui/change-password-form/) · [PasswordInput](https://framework.hai-infra.com/ui/password-input/) · [ReauthenticationDialog](https://framework.hai-infra.com/ui/reauthentication-dialog/) · [PermGuard](https://framework.hai-infra.com/ui/perm-guard/) · [UserProfile](https://framework.hai-infra.com/ui/user-profile/) · [SessionRecoveryDialog](https://framework.hai-infra.com/ui/session-recovery-dialog/) · [SensitiveOperationsForm](https://framework.hai-infra.com/ui/sensitive-operations-form/)

`UserProfile` 在选中头像时调用 `onavatarchange(file)`。传入 `avatarUploadUrl` 时调用 `onavatarchange(file, avatarUploadUrl)`。应用验证文件和上传地址并负责发送。

`LoginForm` 按验证码的重发截止时刻更新剩余秒数，到期或组件卸载时停止计时。实际能否发送由服务端判断。

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.matchPermission(required, userPermissions)` | 前端权限显示 | `required` 是界面动作所需的权限；`userPermissions` 是当前用户已获授的权限键列表。 | `boolean; not server authorization` | `ui.matchPermission("orders:read", ["orders:*"])` |
| `ui.setPermissionContext(getPermissions)` | 提供组件权限上下文 | `getPermissions` 是返回当前权限键列表的函数；在组件初始化时注册。 | `void` | `ui.setPermissionContext(() => user.permissions)` |
| `ui.usePermission()` | 消费组件权限 | `none; component initialization only` | `PermissionContext with hasPerm/hasAnyPerm/hasAllPerms` | `ui.usePermission()` |
| `ui.createSensitiveActions(options)` | 敏感操作确认 | `options` 提供处理二次验证的 `reauthenticate` 和可选的 `publicConfig`，后者读取公开安全策略。 | `SensitiveActions: configure/authorize/submit/cancel` | `ui.createSensitiveActions(actions)` |
| `ui.createSessionRecovery()` | 原地恢复会话 | `none; configure public config and current user afterward` | `SessionRecovery controller` | `ui.createSessionRecovery()` |

<a id="external-login"></a>

只启用 OAuth2 时也会显示登录失败提示。混合登录时由登录表单统一提示。可在 [AuthPanel 交互示例](https://framework.hai-infra.com/ui/auth-panel/)中用虚构账号试用选目录、绑定与取消。

#### 场景：在登录面板选择公司目录或 GitLab

将 [IAM 公开配置](../data/iam.md#response-public-config)和 [API Client 认证动作](api-client.md#auth-actions)传给 `AuthPanel`。面板从 `config.externalProviders` 读取名称和 ID。选择公司目录时，`actions.login` 收到 `method: 'ldap'` 和所选的 `providerId`。点击 GitLab 时，`actions.startOAuth2` 返回跳转地址，面板在当前标签页暂存校验值。回调页读取并清除校验值，再调用 `actions.loginWithOAuth2`。

若收到 `bindingRequired`，面板显示同名账号的本地密码输入框。提交时由 `actions.bindExternal` 完成验证，成功后再触发登录回调。 [外部登录和同名绑定](iam.md#external-login)

<a id="配置驱动认证页面"></a>

#### 场景：配置驱动认证页面

状态层通过轻量入口 `@h-ai/ui/i18n` 导入 `ui.authErrorMessage`，复用相同映射且无需加载场景组件。管理台个人改密、移动/桌面示例与生成模板均沿用此提示规则。

密码登录只提交 `identifier` 和 `password`；`AuthPanel` 将 `LoginForm` 的 `username` 映射为 `identifier`。会话有效期由服务端 `session.maxAge` / `session.refreshTokenMaxAge` 配置决定，登录表单不提供按次登录的持久会话选项。

协议支持 `agreements.userAgreementMarkdown` 与 `privacyPolicyMarkdown` 直接从配置加载；YAML 的 `|` 保留 Markdown 段落和换行。弹窗复用安全 MarkdownRenderer，关闭原始 HTML、脚本和代码复制工具。同主题同时提供正文与 URL 时优先正文，URL 可作为额外查看入口；只有 URL 时使用隔离 iframe。

```yaml
agreements:
  showOnRegister: true
  showOnLogin: false
  userAgreementMarkdown: |
    # 用户协议

    **账户使用条款**

    - 请妥善保管账户凭据。
  privacyPolicyMarkdown: |
    # 隐私政策

    注册资料用于账户管理，会话信息用于身份认证。
  # 可选 URL；同主题同时配置 Markdown 和 URL 时，弹窗优先显示 Markdown。
  # userAgreementUrl: https://example.com/terms
  # privacyPolicyUrl: https://example.com/privacy
```

AuthPanel 直接接收 IAM 白名单配置和 actions，内置登录（密码/LDAP/OAuth2/邮件/短信）、注册、找回、重置及协议展示。使用 `config.ui` 配置卡片/分栏、标题、品牌、Logo 和配图。`LoginForm` 提供 methods、onsendotp、otpLength、resendInterval；密码表单接受 passwordPolicy。组件只渲染与交互，网络和 Token 存储通过 actions 注入。

认证错误统一使用 `ui.authErrorMessage(error)`（从 `@h-ai/ui/components/scenes/iam/index` 导入）：按公开错误码显示当前 UI 语言，用户名不存在、凭据错误和账号停用统一提示“用户名或密码不正确，或账号状态异常。”，未知错误及服务异常不显示原文，保留有效 `traceId`。AuthPanel、验证码发送、敏感操作确认与 fullstack 改密共用此映射。首次改密、密码过期、当前密码复用（`hai:iam:034`）和会话上限各有操作指引；操作成功和错误均使用统一 Toast。确认密码与服务端一样逐字符比较，不归一化 Unicode 或裁剪空白，输入不一致时由 Toast 提示，并保留字段关联。Kit 和 API Client 确认的时间窗口错误会在认证提示中显示服务器 UTC 时间及校时建议。

注册时，如果服务器返回 `USER_ALREADY_EXISTS`（HTTP 409）和 `error.ext.field`，`AuthPanel` 在相应的用户名、邮箱或手机号输入框旁显示本地化提示与追踪编号。字段缺失或不在当前表单时使用通用提示。

AuthPanel 在 SSR 阶段禁用原生表单控件，客户端挂载并绑定事件后自动开放输入，避免接管时丢失早到的输入。应用无需额外的就绪适配；E2E 等待控件可编辑，并覆盖客户端脚本延迟加载的场景。

认证链接指向当前完整 URL 时，AuthPanel 只切换场景并阻止重复导航，返回登录后可立即输入。路径、查询串或 hash 不同时交给应用路由处理；Ctrl/Cmd 等修改键点击保留浏览器行为。

`ui.createSensitiveActions` 可利用标准 actions 的 `publicConfig()` 在操作前更新数据库规则。`SensitiveOperationsForm` 复用逐行输入、去重、校验与错误状态；传入 `operations`、异步 `onsubmit(operations)`（返回 HaiResult），`ondone` 只在保存成功后调用。数据库规则与文件规则取并集，表单清空不能取消文件规则。

会话过期后的重新登录使用 `ui.createSessionRecovery()` + `SessionRecoveryDialog`。根布局通过 `configure(publicConfig, { id, username })` 绑定原用户，把 `recovery.recover` 传给 Kit/API client 的 `recoverSession`；弹窗传入同一份 controller 和标准 actions，布局卸载时 `cancel()`。UI 不保存密码或业务请求，不切换页面。登录携带 `expectedUserId`，服务端在发会话前限制原主体；验证码、锁定、登录限制和改密流程仍按正常登录执行。取消保留当前输入并结束本次续接；真实网络失败不重放写入。整页刷新/关闭后的内存输入无法恢复。

`ui.createSensitiveActions(actions)` 复用 Kit/API client 的认证动作，统一管理已登录用户的二次确认、取消、错误重试、重复提交与迟到响应。每个应用根布局创建一份，用 `configure(公开策略)` 更新清单；布局卸载时 `cancel()`。`authorize(operation)` 返回 undefined 表示不需确认、null 表示取消/忙、字符串为本次操作凭据；取消时不要发业务请求。有凭据时只传给本次请求，不放全局 header 或持久存储。`ReauthenticationDialog` 绑定控制器的 `open/loading/error/submit/cancel`，不会增加权限。`Input` 支持 `datetime-local`，其值为浏览器本地时间，服务层转换为明确时间戳后提交。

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

[IAM 配置清单](../configuration/iam.md)

#### 场景：PasswordInput 受控模式

```svelte
<script>
  import { PasswordInput } from '@h-ai/ui'

  let password = $state('')
</script>

<!-- Render the password from the app state with a strength indicator. The input event stores the new value. -->
<PasswordInput
  value={password}
  oninput={(e) => { password = e.currentTarget.value }}
  placeholder='请输入密码'
  showStrength
/>
```

#### 场景：可选交互挑战

AuthPanel 在 config.captcha.enabled 时通过 actions.createCaptcha 自动生成并异步求解自托管 ALTCHA，按 login/register/sendOtp/passwordReset/renewPassword 用途提交单用证明；关闭时不加载求解器。createAuthActions 已提供动作，自定义动作须保留 captcha，缺少动作时不放行。证明仅存在当前请求内存，服务端始终校验与消费。

何时要求验证、验证失败后如何处理，见 [IAM 配置](../configuration/iam.md)和 [IAM 功能说明](./iam.md)。

协议在 Modal 内显示并保留表单输入；使用 URL 时，协议页面须允许 iframe 嵌入，组件禁用其脚本，另提供新窗口查看入口。登录/注册表单使用 `header/extraFields/footer` snippet，AuthPanel 透传 `loginHeader/loginFields/loginFooter` 和 `registerHeader/registerFields/registerFooter`，底部保留内置导航。自定义字段由应用绑定状态和提交，不会隐式写入 IAM 用户模型。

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
<!-- Render the authentication screens from the app's config and actions. The supplied slots add login help and a registration checkbox. -->
<AuthPanel {config} {actions}>
  {#snippet loginHeader()}
    <p>{loginHelp}</p>
  {/snippet}
  {#snippet registerFields()}
    <label><input type='checkbox' bind:checked={subscribe} />{subscribeLabel}</label>
  {/snippet}
</AuthPanel>
```

上例的 subscribe 为应用自身的 $state，应用包装 register 动作校验/提交扩展业务数据；如需单独组合表单，使用 `<RegisterForm> {#snippet extraFields()}...{/snippet} </RegisterForm>`。扩展里的按钮须为 `type="button"`，避免误提交。

<a id="uploads"></a>

### 选择和上传文件：存储组件

选择文件后调用 uploadHandler，图片组件在成功后更新 URL；文件保存位置由应用决定。

#### 接口清单

[FileUpload](https://framework.hai-infra.com/ui/file-upload/) · [ImageUpload](https://framework.hai-infra.com/ui/image-upload/) · [AvatarUpload](https://framework.hai-infra.com/ui/avatar-upload/) · [FileList](https://framework.hai-infra.com/ui/file-list/)

#### 场景：选择文件并交给上传服务

`FileUpload` 通过 `onchange` 提供所选文件列表。文件选择器不会以外层字段名提交空文件。宿主提供 `uploadHandler(file, { signal, onProgress })`，将取消信号传给实际请求，并返回 `{ url?, response? }`。图片和头像需要能显示的 `url`。未传处理器时文件仅保留在选择列表中，图片和头像仅在本地预览。[浏览器上传示例](storage.md#browser-files)

传输失败或处理器自行取消时，`FileUpload` 允许重试。大小或类型校验不通过时需重新选择。清空列表、移除文件或卸载组件会取消相应的排队和在途请求。图片和头像只采用当前有效请求的结果。

如果传输成功后 `onupload` 抛错，文件仍显示上传成功，`onerror` 会收到后续处理失败的提示。应用可用已返回的结果重试业务操作，无需再传文件。

#### 场景：输入约束与 HTTP 能力

对象键、上传能力、批量删除及预签名地址的共同规则见[存储 API 能力](./storage.md#存储输入约束与跨端能力)。

<a id="file-preview"></a>

#### 场景：预览已授权的 PDF

给 `FileList` 传入带 `type: 'application/pdf'` 和文件 URL 的已授权记录。默认预览接受同源 HTTP(S) 地址、允许当前页面读取的跨域地址以及同源 Blob URL。响应须声明 `application/pdf` 并包含有效的 PDF 文件头，文件上限为 20 MiB，URL 需直接返回文件。预览逐页绘制到画布，关闭时释放读取和渲染资源。读取或绘制失败时，可选择重新预览。受限的文件可通过 `onpreview(file)` 交由应用自己的预览流程处理。

<a id="crypto"></a>

### 显示加密结果：加密组件

显示真实计算结果；组件本身不持有密钥，也不完成签名验证。

#### 接口清单

[EncryptedInput](https://framework.hai-infra.com/ui/encrypted-input/) · [HashDisplay](https://framework.hai-infra.com/ui/hash-display/) · [SignatureDisplay](https://framework.hai-infra.com/ui/signature-display/)

#### 场景：显示实际的密文、摘要和验签结果

plain/cipher 是页面 $state 字符串；digest、signature、publicKey 为服务端或 Crypto 的成功结果。encrypt 是应用提供的真实加密回调，输入明文、输出密文；算法标签不会自动完成加密。具体生成方法见 [Crypto 加密与签名](crypto.md#asymmetric)。

#### 场景：Crypto 加密展示

输入变化立即清空 `encryptedValue`，只有当前输入的成功结果会回填；清空、回调替换和卸载均使旧请求失效。失败显示内置错误提示且密文保持为空；表单应仅在当前密文非空时提交需要加密的输入。

`EncryptedInput` 必须由调用方通过 `onencrypt` 接入真实加密服务，`algorithm` 仅用于说明该服务所用算法。未配置回调时组件明确提示不可用，不生成密文；没有 Base64 等编码回退。

默认算法与 `@h-ai/crypto` 对齐：加密输入使用 `SM4`，哈希展示使用 `SM3`，签名展示使用 `SM2`。

<a id="documents"></a>

### 阅读、编辑与下载文档：AI 内容组件

浏览器将长文档的 Markdown 解析和高亮交给 Web Worker，并合并流式更新。多页 PDF 导出保留 DOM 截图阶段，浏览器支持 OffscreenCanvas 时，用 Worker 扫描分页位置并生成每页 PNG。

把文本、Markdown、表格或文档数据传入查看器，按需要接入编辑、下载和引用操作。

#### 接口清单

[MarkdownRenderer](https://framework.hai-infra.com/ui/markdown-renderer/) · [AiDocumentDownloadMenu](https://framework.hai-infra.com/ui/ai-document-download-menu/) · [AiDocumentEditor](https://framework.hai-infra.com/ui/ai-document-editor/) · [AiTableEditor](https://framework.hai-infra.com/ui/ai-table-editor/)

在 `AiDocumentEditor` 的工具栏中，用 `eyebrow` 和 `metaText` 说明文档归属，用 `statusText` 和 `saveState` 区分文档状态和保存结果。提供 `onhistory` 后出现历史按钮，依次采用 `historyActionLabel`、`versionActionLabel` 或默认译文。

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.parseMarkdown(content, options?)` | 安全 Markdown | `content: string` 是原始 Markdown，可省略 `options: MarkdownParseOptions`。见[解析选项](#markdown-parse-options)。 | `HTML string; raw HTML escaped or allowlisted` | `ui.parseMarkdown("# Hello", { allowHtmlTags: false })` |
| `ui.renderMarkdownDocument(content, options?)` | 编辑器文档模型 | `content: string` 是原始 Markdown，可省略 `options: MarkdownDocumentParseOptions`。见[解析选项](#markdown-parse-options)。 | `MarkdownRenderResult with outline/codeBlocks/blocks` | `ui.renderMarkdownDocument("# Report", { allowHtmlTags: false })` |
| `ui.isLanguageSupported(lang)` | 检查高亮语言 | `lang` 是要检查的语言标识，如 `typescript`。 | `boolean` | `ui.isLanguageSupported("typescript")` |
| `ui.highlightCode(text, lang)` | 同步代码高亮 | `text` 是代码原文；`lang` 选择高亮使用的语言规则。 | `escaped/highlighted HTML string` | `ui.highlightCode("const total = 1", "typescript")` |
| `ui.resolveDocumentMarkdownContent(value, kind?, language?)` | 代码内容加围栏 | `value` 是源内容；`kind` 默认 `markdown`，仅 `code` 会添加围栏；`language` 只用于 `code` 的围栏标记。 | `Markdown string with a safe fence length` | `ui.resolveDocumentMarkdownContent("const x = 1", "code", "ts")` |
| `ui.resolveDocumentDownloadActions(actions?)` | 下载动作菜单 | `actions` 选择要显示的下载菜单项；省略或传空数组时显示 Word、PDF 和 Markdown。见[下载字段表](#document-download-options)。 | `AiDocumentResolvedDownloadAction[]` | `ui.resolveDocumentDownloadActions([{ id: "markdown", label: "Markdown" }])` |
| `ui.downloadAiDocument(request)` | 下载已选格式 | `request` 指定下载动作、正文、文件名和源内容格式。见[下载字段表](#document-download-options)。 | `Promise<void>; browser failure rejects, SSR does nothing` | `ui.downloadAiDocument({ actionId: "markdown", content: "# Report", filename: "report.md" })` |

<a id="document-download-options"></a>

#### 下载菜单和导出字段

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `actions[].id` | `string` | 必填 | 选择内置动作 `word`、`pdf`、`markdown`，或供宿主处理的自定义菜单动作。 |
| `actions[].label` | `string` | 内置名称或 ID | 覆盖菜单的完整名称。 |
| `actions[].badgeLabel` | `string` | 内置缩写或 ID 前四字符大写 | 覆盖短标签。 |
| `request.actionId` | `string` | 必填 | 直接下载时选择内置导出器。 |
| `request.content` | `string` | 必填 | 填要写入文件的 Markdown、文档或裸代码文本。 |
| `request.title` | `string` | 未设置 | 用于导出元信息，并在省略文件名时生成文件名。 |
| `request.filename` | `string` | 未设置 | 覆盖由标题生成的文件名。 |
| `request.sourceKind` | `MarkdownSourceKind` | `markdown` | 输入裸代码时传 `code`，导出前会加 Markdown 围栏。 |
| `request.codeLanguage` | `string` | 未设置 | 仅在 `sourceKind: "code"` 时写为代码围栏的语言标记。 |

```ts
import { ui } from '@h-ai/ui'

const menu = ui.resolveDocumentDownloadActions([{ id: 'raw', label: 'Source' }])
// [{ id: 'raw', label: 'Source', badgeLabel: 'RAW' }]

const markdown = ui.resolveDocumentMarkdownContent('const count = 42', 'code', 'typescript')
// '```typescript\nconst count = 42\n```'
```

自定义动作生成带 `RAW` 短标签的一项，裸代码在下载前包装成带语言的 Markdown 代码块。

<a id="markdown-parse-options"></a>

##### Markdown 解析选项

两种解析入口均可省略 `options`。所有字段可单独覆盖。

| 字段 | 默认值 | 效果 |
| --- | --- | --- |
| `enableHighlight` | `true` | 高亮代码块。 |
| `showCopyButton` | `true` | 在代码块上显示复制按钮。 |
| `breaks` | `true` | 将普通换行渲染成 `<br>`。传 `false` 时按 Markdown 段落规则处理。 |
| `allowHtmlTags` | `false` | 启用后仅按安全白名单处理原始 HTML。 |
| `showRunButton` | `false` | 仅文档模式。显示运行入口，实际执行由宿主授权。 |
| `showCodePreviewToggle` | `false` | 仅文档模式。为代码块显示代码与预览切换。 |
| `codeViewCodeLabel / codeViewPreviewLabel` | `Code / Preview` | 仅文档模式。切换开启时的两项标签文本。 |
| `codePreviewHint` | `''` | 仅文档模式。代码块语言标签旁的文字，默认不显示。 |

单行 `json` 代码块在预览和复制时使用两空格缩进。输入超过 65,536 个 UTF-16 码元、嵌套超过 64 层、缩进后超过 262,144 个码元，或格式化会改变原文的值或写法（如大整数、重复键）时，保留原文。代码长行自动折行。`codeBlocks`、源码页签、运行和改写映射始终使用原文。

#### 场景：解析和预览文档内容

输入 Markdown '# Hello'，输出安全 HTML 和文档模型。markdown 是页面 $state 字符串；表格 columns/rows 采用 AiTableEditor 的公开类型。下载动作由 actions 和 download 宿主回调提供，拒绝 Promise 时交给页面错误边界。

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

#### 场景：AI 文档与表格

> `AiDocumentEditor` 默认只允许 Markdown 内置预览。HTML / JS / CSS 等高风险预览需要显式设置 `allowUnsafeCodePreview`，或通过 `oncoderun` 返回受控的预览结果。
>
> Mermaid 图表开箱即用：文档（`sourceKind='document'`）里的 ` ```mermaid ` 代码块在阅读态自动渲染为图表；code 模式（`sourceKind='code'` + `showCodePreviewToggle`）下可在「代码 / 预览」间切换。Mermaid 以 `securityLevel: 'strict'` 渲染为消毒后的 SVG，无需开启 `allowUnsafeCodePreview`。
>
> `MarkdownRenderer` 与 `AiDocumentEditor` 还支持展示层配置：
>
> - `fontSize` 支持 `number`（按 px 解释）或任意 CSS 长度字符串（如 `1.125rem`）
> - `allowHtmlTags` 默认关闭；开启后会按安全白名单解析 `<b>` / `<i>` / `<u>` / `<mark>` 等 HTML 标签，危险标签与属性仍会被消毒
> - 安全 HTML 文本中的引号、比较符和 `&` 实体只保留一层含义，配置代码不会显示为实体编号；编码后的标签保持文字，不会重新作为标签执行。
> - HTML 中的 `<pre><code class="language-yaml">` 等代码块也会安全重建高亮和复制按钮，不保留输入的任意样式或事件。支持 YAML、TypeScript、Shell、PowerShell、dotenv、Nginx、Dockerfile 和 Svelte 等常用语言。
> - 原始 `<img>` 可保留 `width` / `height`（1–99999 的正整数像素值），用于在图片延迟加载前预留空间，减少文档布局和锚点位置跳变；百分比、负数、小数、事件及任意 `style` 不保留。

<a id="visual-document-edit"></a>

#### 可视化编辑文档和表格

`editable` 允许编辑正文，`bind:content` 在可还原的修改后更新 Markdown，输入法组字期间保留光标。`onpreviewinput` 和 `onpreviewblur` 仍报告输入和失焦。原始 HTML、带扩展元数据的围栏和复杂结构可通过源码修改。无法可靠还原时保留原文。应用负责保存，可在 [ArtifactWorkspace](#tool-workspaces) 切换源码和预览。

工具栏支持撤销、重做、段落样式、粗体、斜体、删除线、行内代码、列表、引用和链接。选择「插入表格」后点击网格选择尺寸，或填写行列数。总行数包含表头。点击单元格可在上下插行、左右插列，Tab 和 Shift+Tab 在单元格之间移动，Esc 回到正文。窄屏下从段落样式菜单选择列表和引用，从垃圾桶图标打开删除菜单。表头和最后一列受保护，删除整表需要确认。按 Ctrl/Cmd+Z 可撤销，Ctrl/Cmd+Shift+Z 可重做。

点选单元格后，表格左侧的菜单操作当前行，上方的菜单操作当前列。下方和右侧的「+」分别在末尾追加一行或一列。

从「插入代码或图表」添加代码块或 Mermaid，也可以在已有的标准围栏上点「编辑源码」。代码块支持选择语言、复制原文和完成编辑后高亮显示，不执行输入的代码。Mermaid 随输入更新预览，语法有误时保留源码并提示。按 Esc 结束编辑，修改已同步到草稿。`remoteImages={false}` 时仍可编辑图源，但不渲染图表。

```svelte
<!-- Render the supplied Markdown at 1.125rem. Supported raw HTML still goes through sanitization. -->
<MarkdownRenderer content={markdown} fontSize='1.125rem' allowHtmlTags />

<AiDocumentEditor
  title='方案文档'
  editable
  bind:content={documentMarkdown}
  fontSize={18}
  allowHtmlTags
  showToolbar
  showOutline={false}
/>
```

<a id="editor-commands"></a>

#### 场景：配置工具栏和斜杠命令

只需给组件传一次 `size="sm"`，工具栏、菜单、表格和小地图都会采用紧凑尺寸。两个组件都接受 `xs`、`sm`、`md`、`lg`、`xl`、`2xl`、`3xl`、`4xl`。表格调整字号、内边距和行高，段落和代码字号保持不变。省略时保留原布局。仅在某个区域需要单独调整时，才传 `toolbarSize`、`contextMenuSize` 或 `selectionMenuSize` 覆盖操作栏、上下文菜单或选区浮层。

独立文档默认关闭小地图。设置 `minimap` 后，超过一屏的文档会在右侧标出当前视口。点击或拖动可快速滚动，键盘聚焦后可用 ↑↓、Page Up、Page Down、Home、End。窄屏会限制小地图宽度。

编辑时，复制全文和下载默认以图标显示在格式栏末尾。标题、目录入口和宿主操作按需显示。只读时全文操作留在顶部。自定义格式栏时，将 `copy` 和 `download` 放到需要的位置，用 `toolbarActions={[]}` 隐藏标题行。

用 `showToolbar={false}` 同时隐藏顶部栏和格式栏。分别传 `toolbarActions` 和 `editToolbarActions` 可按数组顺序指定按钮，传 `[]` 隐藏对应栏。省略时使用默认布局。顶部支持 `undo`、`redo`、`copy`、`download`、`history`、`close`，其中撤销、重做、历史和关闭需要对应回调。格式栏支持 `undo`、`redo`、`copy`、`download`、`style`、`bold`、`italic`、`strike`、`code`、`link`、`bulletList`、`orderedList`、`quote`、`block` 和 `table`。

在可编辑正文行首或空白后输入 `/`，继续输入名称、ID 或关键词筛选。用 ↑↓ 选择，Enter 执行，Esc 关闭并保留文字。输入 `/表格` 或 `/table` 后回车会插入含表头的 3 行 3 列表格。默认还支持 `heading1` 至 `heading4`、`paragraph`、`bulletList`、`orderedList`、`quote`、`codeBlock`、`mermaid`、`image` 和 `divider`。代码、链接、单元格和输入法组字期间不弹出菜单。设置 `slashActions={[]}` 可关闭菜单。

输入 `/h1` 至 `/h4` 可直接筛选各级标题。`/图片` 或 `/image` 打开图片对话框，填写图片地址和替代文字后确认。编辑器将图片写入 Markdown，取消时保留命令。设置 `remoteImages={false}` 时只显示网络图片的替代文字，地址仍保留在源码中。

在正文段落开头输入下列标记，再按空格。按 Ctrl/⌘+Z 可撤销转换并恢复标记。粘贴时保留原文字，输入法组字时等待确认。

| 标记 | 结果 |
| --- | --- |
| `#` 到 `######` | 一级到六级标题 |
| `-`、`*`、`+` | 无序列表 |
| `1.`、`7.` | 从指定编号开始的有序列表 |
| `>` | 引用 |
| `---` | 分隔线，光标移到下一段 |

默认菜单的前三项为表格、代码块和 Mermaid 图表。输入 `/代码` 或 `/图表` 后按 Enter 进入源码框。输入第三个反引号时，编辑器会把空白行转成代码块并聚焦源码框。可切换语言，按 Ctrl/⌘+Z 撤销。段落中间、表格、链接、已有代码块、粘贴和输入法组字不会触发转换。

三个列表都能混用内置 ID 和 `MarkdownEditorAction`。同一列表中 ID 唯一，`icon` 可用 CSS 类名或 Svelte 片段，`label` 使用宿主译文。回调收到当前 Markdown、选中文字和可用时的 `insertText`。下例中点击日期按钮或输入 `/date` 后回车，均会在光标处插入纯文本日期。

```svelte
<script lang="ts">
  import { AiDocumentEditor, type MarkdownEditorAction } from '@h-ai/ui'
  let content = $state('# README')
  const date: MarkdownEditorAction = {
    id: 'date',
    label: '插入日期',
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

<a id="edit-sales-table"></a>

#### 场景：编辑销量表

为表格传入一列销量和一条记录。将第一行的销量从 42 改为 43 时，`ontablechange` 返回完整的更新数据，宿主可以继续提交给自己的保存服务。

```svelte
<script lang='ts'>
  import { AiTableEditor, type AiTableData, type AiTableEditorChangePayload } from '@h-ai/ui'

  let tableData = $state<AiTableData>({
    table_columns: [{ key: 'sales', label: '销量', type: 'number' }],
    table_rows: [{ row_id: 'row-1', sales: 42 }],
  })

  function updateTable({ nextData }: AiTableEditorChangePayload) {
    tableData = nextData
  }
</script>

<AiTableEditor {tableData} editable ontablechange={updateTable} />
```

<a id="private-document-media"></a>

#### 场景：受限图片与 Markdown 源码选区

在私有 Markdown 文档中设置 `remoteImages={false}`，可让正文维持排版，同时用替代文字替换需要请求网络的图片。内联数据图片可显示，HTML 运行预览和 Mermaid 显示源码。默认允许网络图片。

```svelte
<!-- 私有 Markdown 保留正文排版，网络图片显示其替代文字。 -->
<AiDocumentEditor content={markdown} remoteImages={false} onrewrite={handleRewrite} />
```

改写回调的 `sourceRange` 包含当前 `content` 的 UTF-16 半开区间与原文。对 `**重复** / **重复**` 选中第二处时，区间为 `[11, 13)`，原文为 `重复`。无法核对的位置不携带 `sourceRange`。提交前应用重新比对版本及当前原文片段。

<a id="ag-ui-messages"></a>

### AG-UI 消息与校验

从 `@h-ai/ui/ag-ui` 导入 `AssistantMessage` 和 `ActivityMessage` 类型。调用 `ActivitySnapshotEventSchema.safeParse(input)` 校验 Activity 快照，成功时从 `data` 读取结构化事件，失败时由宿主保留可显示的文字并处理错误。应用根据自己的组件目录继续校验 `content`。

<a id="acp-controls"></a>

### 展示与操作 ACP 会话

11 个 ACP 控件和配套类型也可从 `@h-ai/ui/acp` 导入。旧路径继续可用。`AcpElicitation` 的字符串字段支持 `writeOnly`，遮罩输入且不回填默认值。密码和令牌仍需外部授权。URL 必须为不带凭据的 HTTPS 地址。`validateUrl(href)` 可收紧条件，`onopenurl(href)` 由宿主打开，返回 false 或抛错时不确认。

`AcpToolCard` 展开时调用 `onexpand`，可用 `statusBadge`、`meta` 片段定制标题区。`AcpPlan` 支持 `actions`。`AcpPermission` 的 `status` 默认为 `pending`，切为 `approved`、`denied`、`expired` 或 `cancelled` 后仅展示状态、`resolvedSummary` 和 `details`，不显示审批按钮。

从 `@h-ai/ui/components/scenes/ai/index` 导入。流式回答复用 `MarkdownRenderer`，可用 `remoteImages={false}` 将网络图片显示为替代文字。`AcpThought`、`AcpToolCard`、`AcpDiff`、`AcpTerminal` 和 `AcpPlan` 展示思考、工具状态、差异、终端输出和计划。

`AcpPermission`、`AcpElicitation`、`AcpConfigOptions`、`AcpCommandMenu`、`AcpSessionList` 和 `AcpStopButton` 通过回调交给宿主处理授权、信息收集、配置、命令、切换会话和取消。宿主根据协商能力和实际收到的事件提供数据，按会话和请求 ID 校验操作，再用服务端回执更新界面。 [控件参数与示例](../../../packages/cli/templates/skills/hai-ui/reference.md#acp-交互控件) · [Agent 支持矩阵](../development/ai-acp.md#agent-compatibility)

<a id="prototype"></a>

### 局部修改与只读预览 `ui.patchPrototype` / `PrototypePreview`

宿主选择可用组件和页面。修改只产生新快照，宿主决定是否允许保存，并在写入时核对修订号。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.prototypeCatalog` | 读取清单 | 无 | 只读的 `DesignSystemCatalog`，含版本、组件属性和数量上限 | `ui.prototypeCatalog.components` |
| `ui.validatePrototype(input, allowed?)` | 检查整份文档 | `input: unknown`，`allowed` 默认允许清单内全部组件 | 返回独立的 `UiPrototype` 快照，失败返回 `null` | `ui.validatePrototype(input, ['text'])` |
| `ui.patchPrototype(current, patch, allowed?)` | 按 ID 批量修改 | `current: { revision, document }`、`patch: UiPrototypePatch`、可选的组件清单 `allowed` | `UiPrototypePatchResult`，成功得到新快照，失败原稿不变 | `ui.patchPrototype(current, patch)` |
| `<PrototypePreview {input} {allowed} pageId="home" />` | 显示静态页面 | `PrototypePreviewProps`，沿用相同的 `allowed`，省略 `pageId` 显示第一页 | 再次校验，失败或页面不存在时不显示 | `<PrototypePreview {input} />` |

每个页面通过 `root` 引用一棵树。节点 ID 必须唯一，以小写字母开头，最多 64 个 ASCII 字母、数字、下划线或连字符。最多 8 页、128 个节点、12 层，每个布局最多 32 个子节点。布局方向为 `row` 或 `column`。正文最多 2000 字符，按钮文字和输入提示最多 120 字符。禁止共享、循环、悬空和不可达节点。标签只作文本显示，不接受额外属性、事件或导入。按钮和输入框禁用。

每批含 1 到 272 条有序操作。用 `addNode`、`replaceNode` 传完整的 `node`，用 `addPage`、`replacePage` 传完整的 `page`。用 `removeNode`、`removePage` 传 `id`。新增 ID 必须不存在，替换和删除的 ID 必须已存在。替换保留位置，新增追加到末尾。调整布局顺序时替换对应的 `stack`，按目标顺序填写 `children`。

同一批可先改引用再新增目标。整批完成后才检查整棵树，任一步失败都丢弃这批修改。使用相同的原稿、清单和指令能得到相同输出。`@h-ai/ui/prototype` 提供不加载 Svelte 的 `ui` 入口和工具参数结构 `UiPrototypeSchema`、`UiPrototypePatchSchema`。结构检查通过后仍须由 `ui.validatePrototype` 或 `ui.patchPrototype` 检查引用和组件权限。

#### 场景：在保存前预览两页草稿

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
      { id: 'name', kind: 'input', placeholder: '姓名' },
      { id: 'send', kind: 'button', label: '提交' },
      { id: 'result', kind: 'text', text: '已提交' },
    ],
  }, allowed)
</script>

{#if draft}
  <PrototypePreview input={draft} {allowed} pageId="home" />
  <PrototypePreview input={draft} {allowed} pageId="done" />
{/if}
```

#### 只修改提交按钮

```ts
import { ui, type UiPrototypePatch } from '@h-ai/ui/prototype'

const document = {
  version: ui.prototypeCatalog.version,
  catalog: ui.prototypeCatalog.id,
  pages: [{ id: 'home', root: 'send' }],
  nodes: [{ id: 'send', kind: 'button', label: '提交' }],
}
const patch: UiPrototypePatch = {
  catalog: document.catalog,
  baseRevision: 7,
  operations: [{ op: 'replaceNode', node: { id: 'send', kind: 'button', label: '确认提交' } }],
}
const result = ui.patchPrototype({ revision: 7, document }, patch, ['button'])
const preview = result.success ? result.data.document : null
```

成功时 `preview` 为第 8 版文档，可直接传入 `PrototypePreview`。若另一人已经保存第 8 版，旧补丁得到 `conflict`，应重新读取后确认要保留的修改。`invalid` 表示文档、指令、清单或范围不合法。实际保存见 [原型工具与条件写入](tools.md#prototype-tools)。

<a id="tool-workspaces"></a>

### 运行工具与编辑产物：工作台组件

应用提供工具目录、提交回调和可访问的产物，工作台展示进度与结果。

等待保存回执时仍可应用已有改写。回执更新已保存的版本，期间产生的修改仍保留为待保存草稿。工具取消请求进行中时，重新查询入口暂不可用。取消结算后，若任务仍在运行，可以重新查询或再次取消。

#### 接口清单

[ArtifactWorkspace](https://framework.hai-infra.com/ui/artifact-workspace/) · [ToolWorkspace](https://framework.hai-infra.com/ui/tool-workspace/)

<a id="工具与产物工作台"></a>

#### 场景：工具与产物工作台

`ArtifactWorkspace` 和 `ToolWorkspace` 通过 `@h-ai/ui/components/scenes/tools/index` 或根入口使用。组件不调用业务 HTTP、不访问数据库，也不创建工具实现；宿主通过回调提供已授权的数据和操作。异步读取、创建、保存、历史、改写、运行、查询和取消回调接收 `AbortSignal`，宿主应继续传给实际请求；`onselect/onartifact/onerror/onleaveguard/onrunchange` 等通知按各自签名调用，不额外传入信号。

提供 `oncreate({ title, kind, content }, signal)` 可启用内置新建表单，选择 Markdown、HTML、表格或图表模板；创建成功返回 `ArtifactDocument`。宿主将新产物加入列表；组件不会隐式持久化。

产物摘要包含 `id/title/kind/version`，可选 `editable/mediaType/updatedAt/downloadUrl`；读取结果增加 `content/mediaUrl`。`kind` 支持 `markdown/html/table/chart/image/audio/video/file`。`version` 是业务内容版本，不代替工程补丁的 Git `revision`。

以下示例只使用内存数据演示回调；实际应用在服务层访问接口，并在服务端校验主体、资源和基础版本。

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

Markdown 复用 `AiDocumentEditor`。普通段落、标题、列表、引用、常规表格和标准代码围栏支持可视编辑。Mermaid 可在原处编辑和预览。通过源码页签修改原始 HTML 和无法可靠还原的扩展。未修改块逐字保留。结构变化无法安全回写时不覆盖原文，保留当前编辑 DOM，提供复制文字与重新读取动作。历史查看为只读；以历史版本创建草稿时先读取最新基线，保存再生成新版本。版本冲突保留本地草稿，不能自动重试覆盖。

表格 `content` 使用现成 `AiTableData` 的 JSON：`table_columns` 和 `table_rows`；单元格变更回写 JSON 草稿。图表 JSON 使用 `type/data/x/y`，仅支持既有五种基本图形，不透传未知回调或属性。图片、音频和视频使用宿主提供的授权 `mediaUrl`，视频读取由宿主支持 Range。文本下载与版本历史仍归业务服务管理。

HTML 预览允许内联脚本交互，iframe 仅开放 `allow-scripts`，不开放 `allow-same-origin`、表单、下载或顶层导航。预览先插入默认离线的资源 CSP，移除 base、刷新、嵌套框架和外链跳转。此限制不能代替服务端出口隔离：宿主仍须配置独立预览来源、适当的父页面 `frame-src` 和受控网络，宿主父页面应设置 `frame-src 'self'` 阻止子框架外部导航；浏览器可能显示被阻止的框架错误页，应用可切源码再预览恢复。不要把子框架资源 CSP 当作完整网络边界。

工具目录每项含 `name/description/inputSchema`，可选 `title/examples`。简单字段按 Schema 生成表单；`examples` 为 `{ label, input }[]`，点击后只填参数，仍需用户提交；嵌套结构放入高级参数。完整 Schema 和授权继续由服务端验证。可视改写使用选区快照精确映射普通标题、段落及完整加粗/链接，复杂或跨块选区提示切换源码选区；不近似定位替换。

工具可选传 `resources: readonly { id, title, kind?, mediaType? }[]`。Schema 的 `format: artifact-id/artifact-ids` 自动使用可搜索单选/多选；可选 `contentMediaType` 按 MIME 过滤候选（如 image/*），仍保留手填 ID。列表只用于选择，宿主读取与执行时继续授权。

```svelte
<script lang="ts">
  import { ToolWorkspace, type ToolCatalogItem, type ToolRun, type ToolRunRequest } from '@h-ai/ui/components/scenes/tools/index'
  const catalog: ToolCatalogItem[] = [{
    name: 'sum', description: '计算两个数的合计',
    inputSchema: { type: 'object', required: ['a', 'b'], properties: { a: { type: 'number' }, b: { type: 'number' } } },
    examples: [{ label: '2 + 3', input: { a: 2, b: 3 } }],
  }]
  async function run(request: ToolRunRequest): Promise<ToolRun> {
    return { id: 'demo-run', status: 'succeeded', result: { total: Number(request.input.a) + Number(request.input.b) } }
  }
</script>

<!-- Render the sum tool from the supplied catalog. Its run callback returns a successful total for valid input such as 2 and 3. -->
<ToolWorkspace tools={catalog} onrun={run} />
```

宿主可通过 `onleaveguard(guard | undefined)` 注册产物异步离开确认，所有会销毁编辑工作台的菜单、切任务、新建任务、登出及 SPA 导航都应先调用；组件为硬刷新和关闭提供 beforeunload 提示。取消确认时草稿保留，确认丢弃才离开。

工具的 `onrun` 请求还携带组件生成的 `idempotencyKey`；未知提交重试沿用同一个键。`initialRun/onrunchange` 可连接宿主持久回执，提供 `onstatus` 时挂载主动续看；`onstatus` 可返回 null，表示暂未找到受理记录，不宣称取消。宿主可在 URL 只保存 opaque receipt/key，通过授权服务找回；表单参数仍只在内存。未知提交若有原请求快照会锁定表单并原样重试；已知回执恢复期间也锁定工具选择。另开操作需确认旧任务可能继续，再生成新键。完成的工具产物按 ID 合并进最近 100 个候选资源。

恢复引用通过 `initialRun` 初始化组件挂载；它不是随 props 更新而切换任务的受控值。`onrunchange(run | undefined)` 通知宿主保存或清除当前引用。未知提交须保留 `ToolRun.idempotencyKey`，已取得真实回执时省略该字段。以下字符串仅为格式示例，实际应使用宿主已保存的原始引用和键，不生成新键：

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

将相应对象传为 `initialRun`，在 `onrunchange` 保存最新引用；`onstatus(id, signal): Promise<ToolRun | null>` 由宿主把待定引用映射到原幂等键查找、把已知回执映射到状态查询。找不到记录返回 `null`，不能伪造取消或成功。

长任务的 `onrun` 应尽快返回带 `id/status` 的回执，由 `onstatus` 读取进度和终态。`progress` 是 0..1 的完成比例；`message` 必须已脱敏。`oncancel` 返回实际取消状态，未确认停止时保留运行或待核验状态；组件卸载只停止等待和轮询，不宣称服务端任务已结束。

<a id="charts"></a>

### 展示指标和图形：图表组件

图表消费应用提供的数据与列定义；指标卡展示已计算的值，不自行查询或汇总业务。

#### 接口清单

[Chart](https://framework.hai-infra.com/ui/chart/) · [DashboardGrid](https://framework.hai-infra.com/ui/dashboard-grid/) · [MetricCard](https://framework.hai-infra.com/ui/metric-card/) · [ReportCard](https://framework.hai-infra.com/ui/report-card/)

#### 场景：Charts 图表

轻量看板由 `MetricCard`（数值、单位、百分比变化）、`ReportCard`（标题、操作、内容、加载/空态）和 `DashboardGrid`（按容器宽度收拢为一/二/多列）组成。指标卡自身不加载图形引擎；`trend={12.8}` 表示 +12.8%，`trendTone` 独立表达业务好坏，下降也可以是 success。缺失或非有限数显示“—”，零值正常显示。

`Chart.preset` 支持：`grouped-bar`、`stacked-bar`、`stacked-area`、`donut`、`sparkline`。预设补默认图形类型和配置，显式 `type` 及原生属性优先；例如 `innerRadius={0.8}` 覆盖环形默认半径。其他 LayerChart 属性与 snippet 继续透传。

按类型动态加载渲染器；SSR 保留高度并显示加载占位，浏览器挂载后绘制。加载态和空数据不加载渲染器。只需要看板组件时优先使用公开 charts 入口。高级图形通过 `ReportCard` 的 children 使用原生 LayerChart，不受 Chart 的五种类型限制；应用需显式依赖兼容的 `layerchart`，按需使用 `layerchart/svg`、`layerchart/hierarchy` 等实际公开入口。用动态组件加载控制高级图形的加载时机，见 admin 的原生 ArcChart 示例。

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

`Chart type='line'` 默认透传 LayerChart 原生折线图；需要监控看板常见的“分段线 + 圆点 + 最近点 hover + 竖向参考线”时，使用 `lineVariant='segmented-point'`：

```svelte
<!-- Plot the supplied rate-limit and circuit-break series by label. The pointer selects the nearest segmented point and shows a crosshair. -->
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

### 组织查询与编辑流程：`CrudPage`

资源定义连接查询、创建、更新与删除回调；页面控制器管理加载、导航和编辑状态。

`CrudPage` 编辑只提交相对打开时有变化的可写字段，新建提交全部可写字段。`UserProfile` 只提交有变化的可见资料字段。两者均保留主动清空的值，无变化时跳过保存。更新接口须保留未传入的字段。多选按集合比较，日期时间按控件显示精度比较。

编辑时只对变化字段执行内置格式校验。CRUD 自定义校验仍可检查跨字段约束。`UserProfile` 比较草稿和提交资料时都会去掉首尾空白。

#### 接口清单

[CrudPage](https://framework.hai-infra.com/ui/crud-page/) · [CrudFilterBar](https://framework.hai-infra.com/ui/crud-filter-bar/) · [CrudDetailPanel](https://framework.hai-infra.com/ui/crud-detail-panel/) · [CrudEditPanel](https://framework.hai-infra.com/ui/crud-edit-panel/) · [CrudDeleteConfirm](https://framework.hai-infra.com/ui/crud-delete-confirm/)

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.defineCrud(resource)` | 声明列表表单 | `resource` 定义资源名称、字段及页面查询和写入用的 API 回调。 [字段表](#crud-resource-options) | `CrudDef for CrudPage` | `ui.defineCrud(resourceDefinition)` |
| `ui.createCrudController(crud, options?)` | 托管列表状态 | `crud` 是 `ui.defineCrud` 的资源定义；`options` 配置启动加载、旧数据及 URL 同步。见[列表控制器字段表](#crud-controller-options)。 | `controller data/nav/loading/loaded/error/load/reload` | `ui.createCrudController(crud, { autoLoad: false })` |
| `ui.mapPaginated(result, map)` | 映射分页条目 | `result` 是原始分页结果；`map` 接收每条数据和下标，仅转换 `items`。 | `PaginatedResult<R> retaining total/page/pageSize` | `ui.mapPaginated(page, item => ({ ...item, selected: false }))` |
| `ui.createBrowserNavAdapter()` | 接入普通浏览器导航 | 无参数。 | `NavAdapter` | `ui.createBrowserNavAdapter()` |

<a id="responsive-records"></a>

#### 复用快捷筛选与名片操作

在宿主已有的 `crud`、`data`、`nav` 和 `permissions` 上配置 `quickFilter`。`key` 对应 `data.filters` 中的单个已提交字段，`label` 为按钮组名称。`options` 使用唯一字符串 `value` 和本地化 `label`，空字符串移除该字段。点击后保留上次提交的搜索、其他筛选、排序及每页条数，返回第一页。宿主需校验参数，并在结果中回填已应用的条件和总数。

**按字段生成名片**

普通列表默认显示表格。需要名片时启用 `responsiveCards`，即可切换视图。小于 48rem 时默认显示名片，手动选择只在当前组件实例中生效。两种视图共享查询、分页、行操作和权限。启用 `selection` 时自适应模式保留表格。

```svelte
<CrudPage {crud} {data} {nav} {permissions} {quickFilter} responsiveCards />
```

1. 默认按 `order` 读取列表字段，排除 `inList: false` 和 `password`。表格本地列顺序和隐藏设置不影响名片。没有可展示字段时保留表格。服务端只返回当前用户有权读取的数据。
2. 首项是标题。第二项类型为 `email`、`tel` 或 `url` 时，作为联系方式放在标题下。其他字段按“标签和值”排列。比如依次配置姓名、邮箱和状态，就能得到一张带状态的成员名片。
3. 单个字段用 `render` 定制。未定制时沿用详情的选项、日期、布尔值和空值格式。若提供 `tableCell`，它优先接管表格与自动名片的每个字段。`detailColumns` 对应的字段可以打开详情。

**只精简名片**

[成员名片示例](../design/layouts.md#cards)保留表格和详情的 14 项信息，名片只展示 5 项。用 `cardFields` 传资源字段 ID 数组（`readonly string[]`），顺序就是展示顺序。名片首项是姓名，第二项是邮箱，下方依次显示部门、职位和状态。

```svelte
<CrudPage {crud} {data} {nav} {permissions} responsiveCards
  cardFields={['name', 'email', 'team', 'role', 'status']} />
```

- 省略 `cardFields` 时沿用列表字段。显式指定后可以选择资源中 `inList: false` 的字段。表格仍由 `inList` 控制，详情仍由 `inDetail` 控制。两种设置都不代替服务端授权。
- 自动名片跳过密码和未声明的 ID，重复项只保留第一次。空数组或过滤后没有有效字段时保留表格。传入 `card` 后以插槽为准。
- 选择「自选名片字段」可试用 5 列表格和 3 项名片。生成业务页面时，优先选 4～6 项关键信息，详情保留查阅所需的其他字段。

**自定义布局**

需要重排内容时，传入 `card` 覆盖整张名片。单独传入 `card` 会固定显示卡片。

`card(item, actions, openDetail)` 的 `{@render actions()}` 复用已有行操作、权限、编辑面板和删除确认。启用 `rowClickDetail` 或设置 `detailColumns` 时提供 `openDetail`。下面的业务组件由父页传入列表数据和导航器。

```svelte
<script lang="ts">
  import type { ComponentProps } from 'svelte'
  import { CrudPage } from '@h-ai/ui'

  const { crud, data, nav, permissions }: Pick<
    ComponentProps<typeof CrudPage>, 'crud' | 'data' | 'nav' | 'permissions'
  > = $props()
  const quickFilter = {
    key: 'status',
    label: '状态',
    options: [
      { value: '', label: '全部' },
      { value: 'pending', label: '待处理' },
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

#### 自定义筛选和页面操作

`title` 默认为资源名，传 `false` 可隐藏标题。省略 `description` 时不留空行。用 `showCreate`、`showEdit`、`showDelete` 和 `rowClickDetail` 选择入口。写操作同时受权限和 API 能力限制。只有新建等操作时合并到工具栏，没有操作时省略该列和空页头。列设置仍可从最后一个数据列打开。

在字段上设置 `filterable: true, filterMultiple: true` 可搜索并选择多个值。表单编辑仍可用单选。`bind:filtersExpanded` 控制展开状态。查询从第一页开始，排序和翻页沿用已提交条件，重置清空草稿。多值按 `?status=open&status=closed` 传输。服务端用 `getAll("status")` 读取并校验数组。控制器按已声明选项还原类型，保留 0、false 和含逗号的值。未提供选项时返回字符串数组。

`CrudPage`、`CrudFilterBar` 和 `TableToolbar` 共用 `filterControl`。按 `field.id` 替换个别控件，给实际输入设置 `controlId`。读取 `value` 和 `values`，用 `setValue` 更新当前字段或用 `setValues` 同时更新起止日期。只改草稿，查询时才提交。远程选项由应用加载。其他字段调用 `{@render defaultControl()}`。独立工具栏用 `bind:expanded`、`bind:filterValues` 和 `onsearch`。

全页列表省去外围卡片。宽屏工作区左右各留 24px，新建与搜索靠左，查询、重置和筛选开关靠右。数据较少时分页紧跟最后一行。数据超出可用高度时表体独立滚动，表头与分页保持可见。默认多于一页显示跳页输入，多于两页显示首页和末页按钮。`pagination.showJumper` 和 `pagination.showFirstLast` 可分别覆盖默认值。

在「弹窗新建与编辑」或「抽屉新建与编辑」中点新建或行内编辑按钮。两种面板使用相同的标题栏、字段间距和固定操作区。长表单滚动正文时仍可取消或保存，错误显示在对应字段下方。可通过 `form.variant` 选择 `modal` 或 `drawer`。

<a id="crud-field-rules"></a>

#### 字段规则与时间列

用 `hint` 提前说明格式，`validation.message` 解释字段规则。需要关联字段时，`validation.validate(value, values)` 可读取当前草稿，返回具体错误文字或 `undefined`。设置 `form={{ errorDisplay: "inline", passwordPolicy: iamPublicConfig.password }}` 后，失焦或提交会显示当前密码策略的要求。单独用 `CrudEditPanel` 时直接传 `errorDisplay` 和 `passwordPolicy`。服务端仍须校验提交值。

`CrudPage` 中未指定宽度的 `date` 和 `datetime` 列按内容保持单行。单独用 `DataTable` 时可为列设置 `width: "max-content"`。窄屏可在表格内横向滚动。将鼠标移到首行编辑按钮，或按 Tab 聚焦，可查看完整提示。按 Esc 关闭。

<a id="crud-resource-options"></a>

#### 资源定义字段

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `name / label` | `string` / `CrudText` | 必填 | 标识业务资源并设置页面标题。 |
| `keyField` | `string` | `id` | 设置识别列表记录、定位详情或写入目标所用的字段。 |
| `fields` | `CrudFieldDef[]` | 必填 | 定义展示、筛选和编辑的各字段。例如 `id` 对应记录键，`label` 显示名称，`type` 选择输入类型。 |
| `defaultPageSize` | `number` | `10` | 给初次查询设置每页条数。 |
| `searchable` | `boolean` | `true` | 控制是否显示文本搜索。 |
| `searchPlaceholder` | `CrudText` | 组件当前翻译 | 显示搜索框时覆盖其占位文案。 |
| `api.list` | `CrudApi["list"]` | 必填 | 接收查询条件和可选的取消信号，返回 `items`、`total`、`page`、`pageSize`。 |
| `api.get / create / update / remove` | `CrudApi` | 未设置 | 需要读取单条、创建、更新或删除操作时提供对应回调。 |

下方示例用 `name: "jobs"` 和 `api.list` 返回一条任务 `j1`。

<a id="crud-controller-options"></a>

#### 列表控制器选项

| 字段 | 类型 | 默认值 | 作用与生效条件 |
| --- | --- | --- | --- |
| `autoLoad` | `boolean` | `true` | 创建控制器后立即调用查询。惰性页签可设为 `false`，在打开时调用 `load()`。 |
| `keepPreviousData` | `boolean` | `true` | 重新请求期间和请求失败时保留现有列表。设为 `false` 后，每次重新请求开始时清空旧数据。 |
| `syncUrl` | `boolean` | `true` | 浏览器中把控制器的查询参数同步到地址栏，并保留路径和锚点。 |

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

创建时不查询。调用 `load()` 后，`controller.data.items` 为 `[{ id: "j1" }]`，浏览器 URL 保持原样。

#### 场景：CRUD 场景

下图对应 CrudPage 配合 createCrudController 的查询场景。组件显示状态，controller 调用应用提供的数据服务。

客户端列表会向查询传递日期范围的起止键，成功后回填筛选和排序。省略资源默认页大小时，客户端首次查询每页 10 条。用户选择 20 条后，下一次查询与分页栏均使用 20 条。删除前检查受本次确认约束。检查期间可以取消，已取消的检查结果会丢弃。删除请求失败后，确认框保持打开，可在原处重试。

`CrudPage` 的表格视图默认按 `crud.resource.name` 保存列布局和排序。同一资源的多个视图可分别传入 `tablePreferencesKey`，传空串可关闭列设置和存储。只有 `sortableColumns` 声明的列能发起排序。已提交的 `data.filters.sortBy` 优先。重置查询会清除记住的排序并保留列布局，卡片视图不使用表格偏好。

![CRUD 列表：查询、旧数据和最新响应](../images/function-ui-crud-loading.svg)

编辑筛选值不会自动查询，点击查询/Enter 才提交；翻页与排序使用已提交条件。controller 只接受最新请求结果，迟到响应不会覆盖新列表。首次失败显示错误和重试；刷新失败默认保留旧数据，只有 loaded 且 total=0 才显示空状态。

> `CrudPage` 按资源配置显示搜索和筛选。扩展筛选默认收起且保留输入。点击查询或 Enter 一次提交全部条件，修改字段不自动查询。翻页和排序沿用已提交条件；重置清空搜索、筛选和排序并回到第一页。排序按钮只在支持排序的列头显示，`sortableColumns` 应只列出后端支持的字段。`detailColumns` 配置详情入口，`toolbarLeading` / `toolbarActions` 配置列表上方的说明和业务操作。`card` 与 `tableCell` 保留自定义内容。过滤字段支持 `select`、`boolean`、`number`、`date`、`date-range`、`text`。 未提供 `sortableColumns` 时不显示排序按钮，避免把当前页排序当成服务端排序。
>
> 页面根容器会占满父级可用高度。表格无论是否有数据都会撑满剩余空间，仅数据区域滚动；表头固定在数据区顶部，分页栏固定在列表卡片底部。
> 从视口外层容器到表格内容区之间的每层容器都需要使用可分配的剩余高度（例如 `flex flex-1 min-h-0 flex-col`），中间包装层不能仅按内容自动计算高度。空表、少量数据和长列表均沿用底部分页。
>
> 表格列会优先压缩到 7rem 并截断超长文本；列总宽度仍超过容器时才显示横向滚动条。操作列固定在右侧，横向滚动时保持可见。
> `CrudPage` 通过 `form` 配置新建/编辑的展示形式：
>
> - `form.variant`：`'drawer'`（抽屉，默认）或 `'modal'`（弹出窗口）。
> - 抽屉：`form.drawerSize` 选预设尺寸，`form.drawerWidth` 传任意 CSS 宽度（优先级更高）；默认可拖动左侧边缘调整宽度，并按资源记忆，`form.drawerResizable=false` 可关闭。
> - 弹窗：`form.modalSize` 选预设尺寸，`form.modalWidth` / `form.modalHeight` 传任意 CSS 尺寸。
>
> 分页默认显示总数、页码和每页条数，可通过 `pagination.showTotal`、`showPageInfo`、`showSizeChanger` 和 `pageSizeOptions` 调整。
>
> `density` 配置列表密度：`'normal'`（默认）或 `'compact'`（紧凑）。它只影响列表行、行内操作、分页与创建/编辑/详情表单元素，不影响页头与筛选栏。
>
> `CrudPage` 受控加载态：`loading` / `loaded` / `error` / `onRetry` / `keepPreviousData`。仅当 `loaded && total === 0` 时才展示空状态（避免首次请求未回时误显“暂无数据”）；首次查询展示“查询中”；失败且无可用数据时展示错误与重试（`onRetry`）；`keepPreviousData`（默认 true）在刷新/失败时保留旧数据。
>
> 纯客户端（无 SvelteKit SSR）可用框架级 `ui.defineCrud` + `ui.createCrudController` 托管 `data` 与 `nav`，自带 latest-wins（seq + AbortSignal）、失败保留旧数据、惰性加载与并发去重：
>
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
>
> `Tabs` 支持惰性页签：`lazy` 开启后未激活过的页签内容不渲染（`children` 提供 `isActivated(key)` 判断），`onactivate(key)` 在页签首次激活时触发一次，适合配合 `ui.createCrudController(crud, { autoLoad: false })` 在首次可见时才加载。

#### 场景：声明式 CRUD 页面（CrudPage）

```svelte
<script lang='ts'>
  import { kit } from '@h-ai/kit/client'
  import { CrudPage } from '@h-ai/ui'

  const { data } = $props()
  // Create the navigation adapter for the current SvelteKit page.
  const nav = kit.client.createSvelteKitNavAdapter()
</script>

<!-- Render the supplied role CRUD data with create, update, and delete enabled. The requested modal, sorting, and page controls use the supplied adapter. -->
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
    { key: 'createdAt', label: '创建时间' },
  ]}
  {nav}
/>
```

> 抽屉形式可改用 `form={{ variant: 'drawer', drawerWidth: '40rem' }}`；用户拖动后的宽度会覆盖初始宽度并按资源记忆。

<a id="code"></a>

### 浏览源代码：`CodeWorkspace`

用文件列表和按需读取回调展示源代码，读取权限与文件修改由宿主控制。

#### 接口清单

[CodeWorkspace](https://framework.hai-infra.com/ui/code-workspace/)

<a id="代码工作区"></a>

#### 场景：代码工作区

用 `CodeWorkspace` 浏览只读源码。最小接入只需提供目录列表和文件内容。目录回调收到 `null` 时返回根节点。打开文件即创建标签，标签按文件 ID 和版本复用，切换时恢复近期查看过的文件的光标与滚动位置。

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

传入 `source.search` 启用文件名和工作区内容搜索，返回 `nextCursor` 时可继续加载。文件或目录上的 `markers` 展示风险和 Git 状态，`readFile` 返回的 `annotations` 可标记行或范围。传入 `inspector` 和 `selectionActions` snippet 连接右侧检查区及选区浮动操作。更多用法见[代码工作区接入](../development/frontend-backend.md#code-workspace)。

Monaco 和同源 worker 由 Vite 在浏览器按需加载。主题默认跟随 Hai，可选预设或传自定义配色。同页 Monaco 编辑器共享主题。移动端和编辑器加载失败时提供纯文本浏览。

行前图标由 `annotationIcon` Snippet 自定义。悬停时优先显示标注的 `hoverText`，否则使用 `annotationHover` Snippet，支持交互组件。按 Enter 可进入浮层，按 Escape 关闭。

<a id="code-menus"></a>

#### 场景：处理选区和右键操作，在工作区编辑 Markdown

工作区默认开启小地图。在「显示选项」中切换，或用 `options={{ minimap: false }}` 初始关闭，代码、纯文本和内嵌 Markdown 共用此开关。内嵌编辑默认省去重复的标题行，将复制全文和下载合入格式栏。显式配置的操作列表优先。

用 `size` 设置[统一尺寸](#editor-commands)。`toolbarSize` 覆盖工作区和文件操作栏，`contextMenuSize` 覆盖右键菜单，`selectionMenuSize` 覆盖内置选区菜单。自绘的 `selectionActions` 由宿主控制。内嵌文档继承工作区设置。优先级从高到低依次为文档分区尺寸、`markdown.size`、工作区分区尺寸、工作区 `size`。

手动选择文字默认出现复制和查找。用 `selectionMenu` 调整顺序或添加操作；`selectionActions` 片段优先。按 Alt+Shift+Enter 聚焦浮层。右击源码或按 Shift+F10 打开 `contextMenu`，默认提供 `copy`（选区或当前行）、`copyPosition`（文件 ID、行、列）、`find`、`goto`、`selectAll`。空数组关闭对应自定义菜单。自定义项同样用唯一 ID、图标、名称和回调。

选区菜单的 `selection` 一定有文本。右击时 `position.line` 和 `position.column` 是从 1 开始的行和 UTF-16 列，`clientX` 和 `clientY` 是相对视口的 CSS 像素坐标。即使右击选区外，也会传入原来的 `selection.text` 和 `selection.range`，无选区则为 `null`。两种菜单都能通过 `file`、`reveal(range)` 和 `openInspector()` 与宿主交互。

`.md`、`.markdown` 或语言为 `markdown` 的文件默认看只读源码。点「查看文档」切换到同一标签内的文档，按行定位会返回源码。传 `markdown={false}` 关闭切换。内嵌文档默认只读并禁用远程图片，支持 `showOutline`、`remoteImages` 以及[编辑器操作配置](#editor-commands)。提供 `markdown.onchange(file, content)` 后才可编辑。回调接收载入时的文件和最新 Markdown。草稿按文件 ID 和版本保留至关闭标签或更换数据源。回到源码可查看草稿，原始行标注在草稿变化后隐藏。持久化、授权和索引更新由宿主负责。

下例沿用上面的 `source`。右击后可查看点击位置和选区，切到文档编辑后可从下方查看最新草稿。

```svelte
<script lang="ts">
  import { CodeWorkspace, type CodeWorkspaceSource, type CodeWorkspaceMenuAction } from '@h-ai/ui'
  const { source }: { source: CodeWorkspaceSource } = $props()
  let details = $state('')
  const inspect: CodeWorkspaceMenuAction = {
    id: 'inspect',
    label: '检查位置',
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

### 提供导览与帮助：`ui.createGuide`

给 `ui.createGuide` 配置 `loadProgress({ scope, tourId, version, signal })`，在首次邀请前读取账号的 `GuideProgress`，无记录返回 `null`。用 `onProgressChange({ scope, tourId, progress })` 回写完成、忽略和稍后，重置时 `progress` 为 `null`。`GuideHost` 切换账号时取消旧请求。读取失败沿用本地进度，写入失败的重试由宿主负责。手动调用时使用 `await guide.startIfNeeded(id)`。

应用定义导览步骤、定位目标和帮助文章，控制器负责开始、前进、结束与完成记录。

#### 接口清单

[GuideHost](https://framework.hai-infra.com/ui/guide-host/) · [HelpCenter](https://framework.hai-infra.com/ui/help-center/)

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.createGuide(options)` | 引导控制器 | `options: GuideOptions` 必填，含导览列表、导航和进度保存。见[调用参数](#call-options)。 | `GuideController; no init/close` | `ui.createGuide({ tours: [], persistence: "memory" })` |
| `ui.resolveGuideText(text?)` | 延迟翻译引导文案 | `text` 是直接显示的文字或读取当前语言文案的函数；可省略。 | `string` | `ui.resolveGuideText(() => m.help())` |

#### 场景：新手引导与帮助中心

`@h-ai/ui/guide` 提供 `ui.createGuide`、`GuideHost`、`HelpCenter` 和相关类型。无需 init/close；引擎在开始导览时按需加载，浮层复用当前主题。组件内置中英日文按钮、进度和错误提示，业务内容使用应用 i18n。

同一入口的 `ui.resolveGuideText(text?)` 可解析字符串或 i18n 回调；`GuideHost` 会自动解析文案。

下例放在应用布局中；`nav` 是应用现有 NavAdapter，`locale`、`user` 与翻译函数 `m` 来自应用，翻译 key 需在应用消息中定义。目标按钮放在 `/users` 页面。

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

- `start(id)` 返回 `Promise<boolean>`，允许手动重看；失败返回 false 并设置 `error`。`startIfNeeded(id)` 返回 boolean，配置异步进度加载后也可能返回 Promise<boolean>，决定是否显示首次邀请，通常由 autoStart 处理。
- `openHelp(articleId?)` 打开帮助，`stop()` 取消导览，`reset(id)` 删除当前用户的偏好。完成、稍后和不再提醒分别记录；稍后暂缓一天，Cookie 默认保存一年。
- 关闭按钮、Escape 和遮罩点击在首帧定位期间也会取消等待、清除 `busy`；启动中的 `start()` 返回 false，不记录完成。
- `persistence` 支持 cookie（默认）、localStorage、memory；受限存储回退到实例内存。scope 使用非敏感用户标识，version 变化会重新提示。
- 通过已有 NavAdapter 接入 SvelteKit、SPA 或原生 WebView；默认完整导航使用 sessionStorage 保存短期启动记录。应用只在浏览器的组件挂载后读取记录。服务端渲染时，为每个请求创建独立实例。
- 目标等待默认 3000ms，可用 waitTimeout 调整。before(signal) 可展开页签/抽屉；必要元素缺失停止，可选步骤使用 optional 跳过。引导不会自动提交业务表单。
- 业务文案用函数延迟求值，并传入当前 locale。步骤内容按纯文本显示；帮助正文复用安全 MarkdownRenderer，原始 HTML 关闭。
- HelpCenter 可独立放入帮助页面，props 为 articles、tours（可选）、locale、selectedId 和 onstart；支持类别标签、标题/正文搜索和关联导览。

admin-console 示例和 CLI fullstack Web/App/Desktop 默认包含帮助入口、首次邀请及个人资料导览。完整配置和验证场景见 [引导指南](../../../packages/cli/templates/skills/hai-ui/guide.md)。

<a id="theme"></a>

### 切换主题：`@h-ai/ui/theme`

在 HTML 首次显示前应用受信任的默认主题，再由页面主题选择器读取和更新偏好。

#### 接口清单

[ThemeColorPicker](https://framework.hai-infra.com/ui/theme-color-picker/) · [ThemeSelector](https://framework.hai-infra.com/ui/theme-selector/) · [ThemeToggle](https://framework.hai-infra.com/ui/theme-toggle/)

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.getThemeInfo(themeId)` | 主题元数据 | `themeId` 选择要读取属性或明暗分类的主题。 | `ThemeInfo or undefined` | `ui.getThemeInfo("light")` |
| `ui.isDarkTheme(themeId)` | 识别暗色主题 | `themeId` 选择要读取属性或明暗分类的主题。 | `boolean` | `ui.isDarkTheme("dark")` |
| `ui.normalizeThemeId(themeId, fallbackThemeId?)` | 归一化主题 | `themeId` 是从设置或外部输入读取的候选主题；无效时用 `fallbackThemeId`（默认 `light`）。 | `supported theme ID` | `ui.normalizeThemeId("unknown", "light")` |
| `ui.normalizeHexColor(value)` | 归一化颜色 | `value` 是从主题设置读取的十六进制颜色候选值，可传空值。 | `six-digit lowercase hex string or null` | `ui.normalizeHexColor("#5765F0")` |
| `ui.resolveThemeTone(themeId)` | 主题亮暗语义 | `themeId` 选择要读取属性或明暗分类的主题。 | `light or dark` | `ui.resolveThemeTone("light")` |
| `ui.createThemeBootstrapScript(options)` | 防首屏主题闪烁 | 必须从可信的宿主配置传入 `options: ThemeBootstrapScriptOptions`。见[调用参数](#call-options)。 | `script string for the application HTML shell` | `ui.createThemeBootstrapScript({ storageKey: "theme", defaultThemeId: "light" })` |
| `ui.getThemeInitScript()` | 默认主题启动脚本 | 无参数。 | `script string` | `ui.getThemeInitScript()` |
| `ui.applyTheme(theme, persist?)` | 切换页面主题 | `theme` 选择应用到页面的主题；`persist` 默认 `true`，决定是否保存供下次打开时使用。 | `void; updates DOM/browser preference` | `ui.applyTheme("dark")` |
| `ui.getCurrentTheme()` | 读取页面主题 | 无参数。 | `theme ID string` | `ui.getCurrentTheme()` |
| `ui.getSavedTheme(fallbackTheme?)` | 读取主题偏好 | `fallbackTheme` 是读不到有效偏好时返回的主题，默认 `light`。 | `theme ID string` | `ui.getSavedTheme("light")` |

#### 场景：主题切换

使用内置的主题工具函数管理 15 个精选 DaisyUI 主题以及高对比、直角商务、护眼和液态玻璃主题。

引入 `@h-ai/ui/styles/theme.css` 后，`light` 使用冷白底和靛蓝主色，`dark` 使用墨蓝底和浅靛主色。`ThemeSelector` 的双色色样来自 `THEMES`。调用 `ui.getThemeInfo(id)`，先确认找到了主题，再读取 `bgColor` 和 `primaryColor`。这两个字段对应内置主题的 `--color-base-100` 和 `--color-primary`。应用自行覆盖 CSS 变量时，内置色样仍显示原配色。

聚焦 `ThemeSelector` 或 `LanguageSwitch` 后，按 ↑ 或 ↓ 展开并聚焦当前选项。继续按方向键可循环移动，Home 和 End 分别跳到首项和末项。按 Enter 或空格选择，按 Esc 关闭并将焦点移回触发按钮。

`high-contrast` 随共享 theme.css 提供：黑底亮字、清晰边框/焦点、增强次要文字及占位符对比度。ThemeSelector 提供三语名称；示例与默认生成工程可选择，可在 fullstack 的主题配置中指定可选主题。配色按普通文字 7:1 的目标验收，不代表任意业务内容已通过整站无障碍认证。

`eye-care` 随共享 theme.css 提供暖绿色背景、深色正文、可读占位符与清晰焦点。主题选择器显示“护眼”，示例及默认模板可直接选择，刷新后保留偏好；现有默认主题及 fullstack 显式 themes 白名单不变。

`liquid-glass` 随共享 `@h-ai/ui/styles/theme.css` 提供浅色半透明表面。弹窗和抽屉打开时柔化下一层，菜单只柔化它覆盖的区域，前景保留清晰内容与边缘折光。鼠标经过控件时高光随位置移动。系统开启减少动态效果时，高光保持静态。在主题选择器中选择“液态玻璃”，刷新页面后仍使用该主题。有界面的默认 CLI 工程均提供液态玻璃选项。Fullstack 工程显式配置 `fullstack.theme.themes` 时，在名单中加入 `liquid-glass` 即可开放选择。使用 `ThemeSelector` 自建主题入口时，可通过 `themeIds` 限定显示的内置主题 ID，省略时显示所有内置主题。

`formal` 提供直角的商务外观，按钮、输入框、卡片与弹窗不使用装饰性圆角；主题选择器提供三语名称，示例和默认模板可选择。Button 的 submitHint 仅在 type=submit 时显示原生 Enter 提示，不绑定全局快捷键；LoginForm 默认在桌面首次就绪且页面无焦点时聚焦标识，autoFocus=false 可关闭。筛选时按 Enter 即时查询，输入法确认时不会触发查询。确认框默认聚焦取消，Esc 同步取消状态。

```ts
import { THEME_GROUPS, THEMES, ui } from '@h-ai/ui/theme'
```

简单场景可以直接使用 `ui.getThemeInitScript()`；如果应用有自定义存储 key、主题色 CSS 变量或语言偏好，推荐在服务端通过 `ui.createThemeBootstrapScript()` 生成脚本后再注入 `app.html`。

在 SvelteKit 的 `app.html` 中，可以先放一个占位符：

```html
<head>
  <script>
    %theme_bootstrap%
  </script>
</head>
```

然后在 `hooks.server.ts` 里注入：

```ts
import type { Handle } from '@sveltejs/kit/hooks'
import { DEFAULT_THEME_COLOR_CSS_VAR, ui } from '@h-ai/ui/theme'

// Generate a first-paint theme script using the supplied preference key and fallback color. The returned text replaces the page placeholder below.
const themeBootstrapScript = ui.createThemeBootstrapScript({
  storageKey: 'hai-demo-preferences',
  defaultThemeColor: '#5765f0',
  colorCssVar: DEFAULT_THEME_COLOR_CSS_VAR,
})

export const handle: Handle = ({ event, resolve }) => resolve(event, {
  transformPageChunk: ({ html }) => html.replace('%theme_bootstrap%', themeBootstrapScript),
})
```

<a id="theme-locale-guide"></a>

#### 场景：主题、语言和AI内容显示

主题偏好和语言初始化及其默认值见 [UI 调用参数](ui.md#call-options)。

每个应用在根布局选择默认主题。浏览器调用 `ui.applyTheme()` 更换主题，用 `ui.getSavedTheme()` 读出之前保存的主题。要能显示某个主题，构建产物中必须有相应 CSS。切换深色后检查长文、图表文字和错误状态是否仍清晰可读。

![浅色设置页](../images/settings-light.png)

![深色设置页](../images/settings-dark.png)

Markdown 的 `allowHtmlTags` 默认 `false`，`true` 只渲染允许的HTML并继续安全清理；不能把它当脚本沙箱。字号、Mermaid与编辑器参数由组件props提供，按公开类型和业务阅读需求选择。修改后同时检查代码复制、图表文字和暗色对比度。

![关闭HTML时的真实内容](../images/ai-markdown-html-off-zh-CN.png)

![允许安全HTML及字号变化](../images/ai-markdown-html-on-zh-CN.png)

![深色文档工具栏](../images/ai-document-dark.png)

界面文字走 `zh-CN`、`en-US`、`ja-JP` 翻译，错误使用安全消息；不要通过翻译开关泄露原始异常。

<a id="locale"></a>

### 切换语言与隔离请求：`@h-ai/ui/i18n`

浏览器维护当前页面语言；服务端为每次请求单独设置语言，避免串到其他用户。

#### 接口清单

[LanguageSwitch](https://framework.hai-infra.com/ui/language-switch/)

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.createLocaleStore(options?)` | 组件树语言状态 | `options` 可省略，可选默认语言、支持列表、浏览器检测和存储键。见[调用参数](#call-options)。 | `locale store with current/set/isSupported` | `ui.createLocaleStore({ defaultLocale: "zh-CN", detectBrowser: false })` |
| `ui.getGlobalLocale()` | 读取当前语言 | 无参数。 | `locale string from current context` | `ui.getGlobalLocale()` |
| `ui.setGlobalLocale(locale)` | 设置浏览器中的 UI 语言 | `locale` 是内置 UI 翻译使用的语言标识。 | `void`，在 SSR 中无操作 | `ui.setGlobalLocale("en-US")` |
| `ui.detectBrowserLocale(supportedLocales?)` | 识别浏览器语言 | `supportedLocales` 限定可接受的浏览器语言；省略时用框架支持列表。 | `supported locale or null` | `ui.detectBrowserLocale()` |
| `ui.isLocaleSupported(locale, supportedLocales?)` | 校验支持语言 | `locale` 是待检查的语言；`supportedLocales` 限定匹配范围，默认用框架支持列表。 | `boolean` | `ui.isLocaleSupported("ja-JP")` |
| `ui.resolveLocale(locale, supportedLocales?, defaultLocale?)` | 归一化语言 | `locale` 是候选语言；`supportedLocales` 是允许的语言列表；`defaultLocale` 是候选不匹配时优先尝试的语言，省略时用框架默认语言。 | `supported locale` | `ui.resolveLocale("en")` |
| `ui.interpolate(template, params?)` | 替换文案参数 | `template` 是包含占位符的模板；`params` 按键提供替换内容，省略时返回原模板。 | `string` | `ui.interpolate("Hello {name}", { name: "Ada" })` |

#### 场景：国际化 (i18n)

@h-ai/ui 采用**组件内置翻译**模式：

- 场景组件（`scenes/`）内置中英日文翻译（zh-CN / en-US / ja-JP），开箱即用
- 组件自动响应全局 locale 变化（通过 `@h-ai/core` 同步）
- 应用层只需处理**页面级文本**，组件内部文本由 @h-ai/ui 统一管理
- 如需覆盖特定文本，通过 `submitText`、`labels` 等 props 传入

#### 场景：createLocaleStore

用于客户端 locale 状态管理，自动同步到 `@h-ai/core` 全局 locale 管理器：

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

`@h-ai/ui/i18n` 的 `ui.createLocaleStore` 按“可解析的持久化值 → 完整 navigator.languages（再检查 navigator.language）→ defaultLocale → 支持列表首项”选择语言；首个不支持的候选不触发默认回退。匹配大小写、语言简写及逐级区域/脚本回退，返回 supportedLocales 中的配置代码；同语言多个变体按列表顺序选择。detectBrowserLocale 无实际命中返回 null，不插入框架默认值；空支持列表最终保留调用方默认值。SSR 不读取浏览器候选或修改全局语言。应用若使用 Paraglide，仍需用该项目的 setLocale 同步应用翻译；内置 UI 字典的覆盖范围不因自定义 store 列表而自动增加。

#### 场景：导出的 i18n 工具

```ts
import { DEFAULT_LOCALE, DEFAULT_LOCALES, ui } from '@h-ai/ui/i18n'
```

#### 场景：请求语言隔离

多位用户的请求可能同时在一个 Node.js 进程里执行。用 `core.i18n.runWithLocale(locale, () => handleRequest())` 为本次请求和它启动的异步工作设定语言。SvelteKit 可以用 `kit.i18n.runWithLocale(locale, () => resolve(event))`，Serv 会按请求头自动设定。翻译优先使用显式传入的 `MessageOptions.locale`，其次使用本次请求的语言，最后使用进程启动时的默认语言。

在请求上下文中调用 `core.i18n.setGlobalLocale(locale)` 会更新本次请求的语言。启动阶段在请求上下文之外调用同一个 Core 方法可设置进程默认语言。`ui.setGlobalLocale(locale)` 仅同步浏览器中的 UI 语言。服务端渲染时，UI 的语言状态对象只更新自己，翻译读取本次请求的语言。浏览器中从 `@h-ai/ui/i18n` 导入 `ui.createLocaleStore()` 管理当前页面语言，或在翻译时直接传入 `locale`。

<a id="feedback"></a>

### 提交、查看和处理反馈

宿主提供经过鉴权的反馈接口。用户明确选取要随表单发送的文件。列表用当前权限决定加载本人或管理记录，详情使用同一接口读取对话与附件。

#### 接口清单

[FeedbackDetail](https://framework.hai-infra.com/ui/feedback-detail/) · [FeedbackForm](https://framework.hai-infra.com/ui/feedback-form/) · [FeedbackList](https://framework.hai-infra.com/ui/feedback-list/) · [FeedbackModal](https://framework.hai-infra.com/ui/feedback-modal/)

[@h-ai/feedback](feedback.md#feedback-steps)

<a id="utilities"></a>

### 处理样式、平台与剪贴板：UI 工具

使用纯工具合并类名、生成界面标识并选择平台样式；复制和 portal 需要相应浏览器能力。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ui.registerClipboardHostWriter(writer)` | 注册 WebView 剪贴板 | `writer` 接收文字并异步返回宿主写入是否成功；传 `null` 取消注册。 | `void` | `ui.registerClipboardHostWriter(null)` |
| `ui.writeTextToClipboard(text)` | 复制并核对结果 | `text` 是要写入剪贴板的原始字符串。 | `Promise<boolean>; true only when write succeeds` | `ui.writeTextToClipboard("trace-001")` |
| `ui.cn(...classes)` | 合并类名 | `classes` 是依次拼接的可变数量类名，假值会被忽略。 | `string` | `ui.cn("flex", active && "text-primary")` |
| `ui.getDataAttributes(props)` | 只透传 data 属性 | `props` 是要从中选出 `data-*` 属性的组件属性集合。 | `ForwardedDataAttributes` | `ui.getDataAttributes({ "data-testid": "save" })` |
| `ui.generateId(prefix?)` | 生成 UI 标识 | `prefix` 是生成的 DOM ID 前缀，省略时使用组件库的默认前缀。 | `string` | `ui.generateId("field")` |
| `ui.portal(node, target?)` | 把节点移到目标容器 | `node` 是要移动的 DOM 元素；`target` 是目标元素或选择器，默认 `document.body`。 | `移除节点的清理函数` | `{@attach ui.portal}` |
| `ui.detectPlatform()` | 检测终端类型 | 无参数。 | `Platform` | `ui.detectPlatform()` |
| `ui.isMobile()` | 检查移动端 | 无参数。 | `boolean` | `ui.isMobile()` |
| `ui.isNativeApp()` | 检查原生壳 | 无参数。 | `boolean` | `ui.isNativeApp()` |
| `ui.usePlatform()` | 响应式终端视图 | `none; component initialization` | `{ current, isMobile, isApp }` | `ui.usePlatform()` |
| `ui.getVariantClass(variant, prefix?)` | 映射主题样式 | `variant` 选择样式变体；`prefix` 选择类名前缀，默认 `btn`。 | `string class name` | `ui.getVariantClass("primary", "btn")` |
| `ui.getSizeClass(size, prefix?)` | 映射主题样式 | `size` 选择组件尺寸；`prefix` 选择类名前缀，默认 `btn`。 | `string class name` | `ui.getSizeClass("sm", "btn")` |
| `ui.getInputSizeClass(size)` | 映射主题样式 | `size` 选择要转换为 CSS 类的组件尺寸。 | `string class name` | `ui.getInputSizeClass("sm")` |
| `ui.getBadgeVariantClass(variant)` | 映射主题样式 | `variant` 选择要转换为 CSS 类的视觉状态。 | `string class name` | `ui.getBadgeVariantClass("info")` |
| `ui.getBadgeSizeClass(size)` | 映射主题样式 | `size` 选择要转换为 CSS 类的组件尺寸。 | `string class name` | `ui.getBadgeSizeClass("sm")` |
| `ui.getAlertVariantClass(variant)` | 映射主题样式 | `variant` 选择要转换为 CSS 类的视觉状态。 | `string class name` | `ui.getAlertVariantClass("info")` |
| `ui.getProgressVariantClass(variant)` | 映射主题样式 | `variant` 选择要转换为 CSS 类的视觉状态。 | `string class name` | `ui.getProgressVariantClass("primary")` |

#### 场景：合并样式并复制诊断编号

输入类名和不敏感的演示文本；cn 合并条件类名，generateId 返回 UI 标识而不是认证令牌，writeTextToClipboard 返回是否真实写入成功。portal 只能在浏览器挂载节点后使用，销毁时调用返回的 destroy。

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

#### 场景：其他导出

```ts
// 类型
import type { ButtonProps, InputProps, ModalProps } from '@h-ai/ui'
```

```ts
// 样式工具
import { ui } from '@h-ai/ui'
```

```ts
// Toast 单例
import { ui } from '@h-ai/ui'
```

组件子路径只开放 package.exports 明确列出的 barrel，例如 `@h-ai/ui/components/primitives/index`；不开放任意组件实现或内部存储辅助函数。原生外壳可以调用 `ui.registerClipboardHostWriter()` 提供自己的剪贴板写入方法。

<a id="component-catalog"></a>

## UI 组件

在组件页调整参数、查看事件和完整配置。参数名称随页面语言切换，旁边保留代码名。完整配置会解释各参数的用途，展开对象可查看子字段说明。布局示例覆盖认证、后台、设置、移动端、列表详情和门户。

[UI 组件](https://framework.hai-infra.com/ui/) · [布局模板](https://framework.hai-infra.com/ui/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/page-layout/)

<a id="admin-layout"></a>

[打开后台布局示例](https://framework.hai-infra.com/ui/layouts/#admin)。在宽屏选择“设置”，从左到右分别是一级菜单、二级菜单和占满剩余宽度的内容页。两条分隔线只用于调宽，不显示折叠箭头。切到“团队成员”后收起第二栏，在 `CrudPage` 里搜索成员。手机上用 `Drawer` 切换两级菜单。

在 CLI 生成的 `admin` 应用中，打开 `/admin/settings?section=language` 进入语言设置。`fullstack` 的身份管理仅列出有权限的用户或角色页。个人设置从 `#/settings` 进入资料页，通过 `#/settings?section=preferences` 或 `#/settings?section=password` 切换偏好和密码，切换时保留未提交的输入。

选择演示场景或点击完整配置中带调节图标的参数，预览与「当前用法」会一起更新。自定义主题只在当前浏览器的组件目录生效，可单独恢复默认。

选项按页面语言显示，复制代码保留原始值和类型。点击配置表的播放图标可以切换场景，代码图标则打开对应的参数接入示例。

`SplitPane`、`MasterDetail`、`SettingsLayout` 和分栏模式的 `AuthShell` 共用两个选项。用 `handlePosition` 选择 `top`、`center`、`bottom` 或 `hidden`。分栏模式的 `AuthShell` 默认隐藏手柄，其他三种组件默认居中。隐藏手柄时仍能调宽，已收起的栏保留一个恢复箭头。`resizable` 默认为 `true`，设为 `false` 后停止拖动调宽、键盘调宽和双击复位，仍可收起两栏中的任意一栏，窄屏布局不变。

<a id="call-options"></a>

## 调用参数与接入选项

### 参数归属

在 Svelte 项目中安装样式依赖，并按项目需要设置 Tailwind CSS 和 DaisyUI。组件的标题、选项和操作函数直接写在组件标签上，例如 `<Button onclick={save}>保存</Button>`。整个页面共享的主题、语言和导览进度通常在根布局中设置一次。

### 场景：在根布局共享主题、语言和导览

```ts
import { ui } from '@h-ai/ui'

// Apply the light theme to the current document and persist the preference when browser storage is available.
ui.applyTheme('light')
// Create a locale store that falls back to zh-CN and uses orders-locale for persistence.
const locale = ui.createLocaleStore({ defaultLocale: 'zh-CN', persistKey: 'orders-locale' })
// Create a guide with no tours and memory-only state.
const guide = ui.createGuide({ tours: [], persistence: 'memory' })
```

在浏览器中调用 `ui.applyTheme('light')` 后，页面切换为浅色主题。`ui.createLocaleStore()` 返回给组件树共享的语言状态，示例使用 `orders-locale` 保存语言偏好。`ui.createGuide()` 返回导览控制器。示例没有设置具体步骤，刷新页面后内存中的导览进度会丢失。可按功能使用以上三个公开导入路径。

### 参数清单

| 参数                                                     | 默认值/必填                         | 说明                                                                                                                         |
| ---------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `ui.applyTheme(theme, persist)`                               | `theme` 必填，`persist` 默认 `true` | 从支持的主题 ID 中选择。被持久化的主题写入浏览器的 `theme` 键                                                                |
| 主题色 `DEFAULT_THEME_COLOR`                               | `#5765f0`                           | 内建主题色，应用可用 CSS 自定义属性替换                                                                                      |
| `ui.createThemeBootstrapScript.storageKey`                    | 必填                                | 首屏脚本读取的浏览器偏好存储键                                                                                               |
| `ui.createThemeBootstrapScript.defaultThemeId`                | `light`                             | 浏览器还没有有效偏好时使用的主题                                                                                             |
| `ui.createThemeBootstrapScript.defaultThemeColor`             | 可省略                              | 指定时使用十六进制颜色；空值跳过默认颜色设置                                                                                 |
| `ui.createThemeBootstrapScript.colorCssVar`、`toneDatasetKey` | 可省略                              | 指定后写入主题颜色 CSS 变量、亮暗色数据属性                                                                                  |
| `ui.createThemeBootstrapScript.locale`                        | 可省略                              | 同时规范化首屏语言信息，提供 `key`、`defaultValue`、`supportedValues`                                                        |
| `ui.createLocaleStore.defaultLocale`                          | `zh-CN`                             | 没有有效候选语言时的默认值                                                                                                   |
| `ui.createLocaleStore.supportedLocales`                       | 框架内建语言列表                    | 填应用实际支持的语言，每项有 `code` 和显示名称 `label`，例如 `{ code: 'en-US', label: 'English' }`                           |
| `ui.createLocaleStore.detectBrowser`                          | `true`                              | 浏览器有多项语言偏好时依序匹配                                                                                               |
| `ui.createLocaleStore.persistKey`                             | `hai-locale`                        | 用于保存浏览器语言偏好的键                                                                                                   |
| `ui.createGuide.tours`                                        | 必填，可为 `[]`                     | 可执行的导览与步骤                                                                                                           |
| `ui.createGuide.articles`                                     | 可省略                              | 帮助中心文章                                                                                                                 |
| `ui.createGuide.persistence`                                  | `cookie`                            | 也可选 `localStorage` 或 `memory`，用于存放导览进度                                                                          |
| `ui.createGuide.persistKey`                                   | `hai-guide`                         | 导览进度键前缀。同源部署多个应用时分别配置                                                                                   |
| `ui.createGuide.nav`                                          | 可省略                              | 应用自带的路由导航适配器                                                                                                     |
| `ui.createGuide.waitTimeout`                                  | `3000`                              | 等待每个导览目标 DOM 元素的毫秒数                                                                                            |
| `AuthPanel.config`、`actions`                              | 由应用传入                          | `config` 决定页面显示哪些选项，可用 [IAM 接口返回的设置](../data/api-contract.md#public-settings)。`actions` 接收点击登录或注册时调用的函数 |
| CRUD `resource`、`controller options`                      | 资源和 API 回调由应用提供           | 配置字段展示、表单、分页和加载行为，例如 `autoLoad: false` 关闭自动加载                                                      |
| 表单、Toast、其他组件 Props                                | 由组件指定                          | 通过组件入参配置布局、回调或时长等控件表现。[页面体验配置](../configuration/experience.md)                                                    |

### 使用与核对

浏览器只保存主题和语言等外观偏好。服务端渲染时，为每次请求创建各自的语言状态。例如一个请求选择中文，另一个请求选择英文，两个页面都应显示各自的语言。手工接入时使用与 CLI 模板兼容的 Tailwind CSS 和 DaisyUI 版本。

<a id="design-checks"></a>

## 设计与交互验收

从[设计规范](../design/README.md)选择布局和交互。对照[布局实例](../design/layouts.md)安排桌面与窄屏内容，再用[交互实例](../design/interactions.md)验收输入、权限和恢复流程。生成项目中的 [hai-ui-design](../../../packages/cli/templates/skills/hai-ui-design/SKILL.md) 使用同一份规则，[hai-ui](../../../packages/cli/templates/skills/hai-ui/SKILL.md) 负责组件接入，[hai-ui-review](../../../packages/cli/templates/skills/hai-ui-review/SKILL.md) 负责走查。

Tabs 支持方向键/Home/End、禁用项跳过和单一 Tab 入口；表格提供排序与加载状态和行键盘操作；分页导航/输入名称跟随语言，外部页码同步跳页输入；筛选展开遵循文档焦点顺序，视图按钮提供选中状态。Empty/Alert 支持长内容换行。theme.css 引入共享 tokens，焦点跟随当前主题，global.css 响应减少动态效果。应用仍需接入实际筛选、排序、分页与失败恢复。

## 错误处理

应用将查询、保存或上传的进度与结果传给组件，例如设置 `loading` 或 `error`。业务接口返回 HaiResult 时，在应用适配层先检查 success，再传入安全本地化文案；UI 工具本身遵循表中的直接返回值，不统一包装 HaiResult。未知异常交给 notifyError/errorMessage 隐藏内部原文。downloadAiDocument 等异步浏览器工具会拒绝 Promise，必须由交互边界捕获并释放 loading。UserProfile.onsubmit 只有返回 true 才结束编辑。

### 错误提示与关联日志

HTTP 错误返回安全本地化文案及追踪编号；ToastContainer 默认只显示可读说明，编号由排查图标展开和复制。响应同时包含 `error.traceId` 和 `X-Trace-Id`。前后端日志用同一条链路的 traceId 关联。底层异常、堆栈和操作上下文经凭据脱敏后写入日志，不通过 cause/ext 向用户公开。字段校验只返回本地化的字段名和错误。

服务端把错误发给浏览器之前，可用 `core.error.toPublic(error, traceId)` 去除内部信息。界面需要重新显示错误时，可用 `core.error.formatMessage(error)` 格式化提示，重复调用也只附一次追踪编号。

写服务端日志时传入完整的 Error 对象，保留堆栈和错误原因。数据库操作失败时，可按驱动错误码、表和列定位问题。日志不记录 SQL 原文、参数值或数据库凭据。
