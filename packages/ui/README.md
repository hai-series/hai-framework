# @h-ai/ui

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

面向 Svelte 5 的多端 UI 组件库，使用 Tailwind CSS v4、DaisyUI v5 和 Bits UI v2。内置中、英、日文消息，语言选择器默认提供这三种语言。可使用精选 DaisyUI 主题及高对比、直角商务、护眼和液态玻璃主题。

HTTP/UI 边界只对明确的有效 4xx 状态公开业务提示；错误缺少 `httpStatus` 或状态非法时按 500 返回安全提示。手写业务错误须提供完整错误定义或显式状态，不能依赖缺省状态展示原文。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

[UI 组件](https://framework.hai-infra.com/ui/) · [布局模板](https://framework.hai-infra.com/ui/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/page-layout/)

分栏布局可用 `handlePosition` 设置手柄位置，用 `resizable={false}` 固定宽度。分栏模式的 `AuthShell` 默认隐藏手柄，`SplitPane`、`MasterDetail` 和 `SettingsLayout` 默认居中。

`FormField.name` 提供默认提交名。用 `FormData.getAll()` 读取已确认的标签。文件选择和上传结果通过回调交给应用，`onupload` 失败后不会重传文件。 `UserProfile` 通过 `onavatarchange` 把文件和可选上传地址交给应用。

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/ui
```

在已有的 Svelte 5 项目中使用。样式配置见接入示例。

[依赖与接入顺序](../../docs/usage/function/ui.md#module-dependencies) · [Vite 客户端构建](../../docs/usage/function/ui.md#vite-client) · [在 Svelte 5 页面使用组件和主题](../../docs/usage/function/ui.md#quick-start) · [主题、键盘、加载和查询行为](../../docs/usage/function/ui.md#interaction-defaults)

## 配置清单

本模块没有独立的运行配置文件。文件归属见[配置说明](../../docs/usage/configuration/ui.md)，调用参数或响应结构见[参考页](../../docs/usage/function/ui.md#call-options)。

## 功能说明

`ui.notifyError` 与 `ToastContainer` 保留服务端的 32 位小写十六进制 `traceId`，用户可展开并复制它来查询整条链路。

用 [CrudPage](../../docs/usage/function/ui.md#crud-filters) 控制标题、说明和操作。用 `filterControl` 定制单个筛选项，`errorDisplay="inline"` 把校验提示放在字段旁，`Drawer.footer` 固定保存按钮。[GuideHost](../../docs/usage/function/ui.md#guide) 可按账号加载和回写导览进度。

`CrudPage` 编辑只提交相对打开时有变化的可写字段，新建提交全部可写字段。`UserProfile` 只提交有变化的可见资料字段。两者均保留主动清空的值，无变化时跳过保存。

编辑时只对变化字段执行内置格式校验。CRUD 自定义校验仍可检查跨字段约束。`UserProfile` 比较草稿和提交资料时都会去掉首尾空白。

[设计规范](../../docs/usage/design/README.md) · [布局实例](../../docs/usage/design/layouts.md) · [交互实例](../../docs/usage/design/interactions.md)

从 [工作区导航](../../docs/usage/function/ui.md#workspace-navigation) 接入 `WorkspaceSidebar`、`WorkspaceNavigation` 和 `WorkspaceLink`。在[响应式列表](../../docs/usage/function/ui.md#responsive-records)中，`responsiveCards` 从列表字段生成名片，`quickFilter` 复用已提交的筛选。需要自定义布局时再提供 `card`。字段较多时，用 [`cardFields` 选择名片字段](../../docs/usage/design/layouts.md#cards)，保留表格与详情的完整信息。

[字段规则与时间列](../../docs/usage/function/ui.md#crud-field-rules) · [CrudEditPanel](../../docs/usage/examples/ui.md#component-crudeditpanel)

[原型编辑与预览](../../docs/usage/function/ui.md#prototype)用 `ui.validatePrototype` 校验、`ui.patchPrototype` 按 ID 修改，再用 `PrototypePreview` 显示只读页面。

| 任务 | 调用入口 | 专节 |
| --- | --- | --- |
| 绑定表单字段 | `Input` | [用法](../../docs/usage/function/ui.md#forms) |
| 按主题显示状态与可移除标签 | `Badge`, `Tag` | [用法](../../docs/usage/function/ui.md#status-labels) |
| 父子表独立异步分页、按页展开、行距与列统计 | `DataTable` | [用法](../../docs/usage/function/ui.md#table-details) |
| 首次查询时恢复排序，重置时保留列布局 | `ui.readTableSort`, `ui.clearTableSort` | [用法](../../docs/usage/function/ui.md#table-sort-storage) |
| 选择外部登录方式和绑定账号 | `AuthPanel` | [用法](../../docs/usage/function/ui.md#external-login) |
| 组合后台指标、角色权限和审计阅读 | `MetricCard`, `TreeView`, `LogViewer` | [用法](../../docs/usage/function/ui.md#admin-workflows) |
| 跨页全选与异步统计 | `DataTable` | [用法](../../docs/usage/function/ui.md#table-selection) |
| 主从分栏 | `MasterDetail` | [用法](https://framework.hai-infra.com/ui/master-detail/) |
| 为目录节点指定内容图标 | `TreeView` | [用法](https://framework.hai-infra.com/ui/tree-view/) |
| 结构化日志 | `LogViewer` | [用法](https://framework.hai-infra.com/ui/log-viewer/) |
| 统一工具栏、菜单、表格和小地图尺寸，使用行首快捷输入和斜杠命令插入图片等内容 | `MarkdownRenderer`, `AiDocumentEditor` | [用法](../../docs/usage/function/ui.md#editor-commands) |
| 选中或右击代码，切换 Markdown 源码和文档 | `CodeWorkspace` | [用法](../../docs/usage/function/ui.md#code-menus) |
| 查组件用法与示例 | `Button` | [用法](../../docs/usage/function/ui.md#component-catalog) |

[全部接口、参数与示例](../../docs/usage/function/ui.md#api-reference)

<a id="代码工作区"></a>

[代码工作区](../../docs/usage/function/ui.md#代码工作区)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/ui.md)，查阅主题、语言、表格设置和引导进度保存在浏览器的什么位置。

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
