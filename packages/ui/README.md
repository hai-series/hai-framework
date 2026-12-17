# @h-ai/ui

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

面向 Svelte 5 的多端 UI 组件库，使用 Tailwind CSS v4、DaisyUI v5 和 Bits UI v2。内置中、英、日文消息，语言选择器默认提供这三种语言。可使用精选 DaisyUI 主题及高对比、直角商务、护眼和液态玻璃主题。

HTTP/UI 边界只对明确的有效 4xx 状态公开业务提示；错误缺少 `httpStatus` 或状态非法时按 500 返回安全提示。手写业务错误须提供完整错误定义或显式状态，不能依赖缺省状态展示原文。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/ui
```

在已有的 Svelte 5 项目中使用。样式配置见接入示例。

[依赖与接入顺序](../../docs/usage/function/ui.md#module-dependencies) · [在 Svelte 5 页面使用组件和主题](../../docs/usage/function/ui.md#quick-start)

## 配置清单

本模块没有独立的运行配置文件。文件归属见[配置说明](../../docs/usage/configuration/ui.md)，调用参数或响应结构见[参考页](../../docs/usage/function/ui.md#call-options)。

## 功能说明

[查 API 清单](../../docs/usage/function/ui.md#api-reference)，包含调用入口、输入、返回值和用法。

从[组件图鉴](../../docs/usage/function/ui.md#component-catalog)浏览每个公开组件的用途、Svelte 用法和截图。

[主题切换](../../docs/usage/function/ui.md#theme)支持通过现有选择器应用浅色液态玻璃主题（`liquid-glass`）并保存偏好。宿主可通过 `ThemeSelector` 的 `themeIds` 限定可选的内置主题。

[工具与产物工作台](../../docs/usage/function/ui.md#工具与产物工作台)提供参数表单、示例、任务进度、文档编辑、版本冲突与媒体预览；应用只需连接已授权的读写和执行回调。

[ACP 交互控件](../../docs/usage/function/ui.md#acp-controls)从 `@h-ai/ui/acp` 或原 AI 场景入口导入，支持遮罩字段、受控外跳、懒加载、只读审批和计划操作。可渲染智能体思考、工具状态、文件差异、终端输出、任务计划、授权和询问，并提供会话、命令、配置与停止任务的操作入口。宿主负责提供当前数据、处理回调和落实权限。

[Markdown 代码块](../../docs/usage/function/ui.md#markdown-parse-options)支持长行折行和单行 JSON 缩进预览。复制代码时使用显示文本，运行代码仍使用原文。

[脑图编辑器](../../docs/usage/function/ui.md#component-aimindmapeditor)支持批量加标签、移动和复制分支。旧图可直接打开，保存时请保留整份 `mind/v1` 数据。

<a id="代码工作区"></a>

[代码工作区](../../docs/usage/function/ui.md#代码工作区)
私有 Markdown 可使用 [图片策略与源码选区](../../docs/usage/function/ui.md#private-document-media)控制网络图片并定位用户选择的原文。


[调度输入](../../docs/usage/function/ui.md#schedule-input)复用日期选择器和时分下拉框（小时 00–23、分钟 00–59），支持 IANA 时区、分钟精度和五段 Cron。

[预览已授权文件](../../docs/usage/function/ui.md#file-preview)

从 `@h-ai/ui/ag-ui` 导入 AG-UI 的 `AssistantMessage`、`ActivityMessage` 类型和 `ActivitySnapshotEventSchema`。该入口可在浏览器和服务端使用，应用可以据此为已有消息流加入结构化图表。 [AG-UI](../../docs/usage/function/ui.md#ag-ui-messages)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/ui.md)，查阅主题、语言和引导进度保存在浏览器的什么位置。

## 开发测试

在仓库根目录执行。

```sh
pnpm --filter @h-ai/ui typecheck
pnpm --filter @h-ai/ui check
pnpm --filter @h-ai/ui lint
pnpm --filter @h-ai/ui build
pnpm --filter @h-ai/ui test
```

## 许可证

Apache-2.0
