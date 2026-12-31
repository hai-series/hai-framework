# 操作与提示

## Toast 反馈

应用从轻量 `@h-ai/ui/toast` 导入 `ui`，根布局只挂载一次 `ToastContainer` 或复用它的 `MessageContainer`。即时操作结果用 `ui.notifySuccess`、`ui.notifyError`、`ui.notifyInfo` 或 `ui.notifyWarning`。字段旁保留错误标记、读屏关联和恢复动作，持续性的 info/success 可用 Alert。

`ui.notifyError` 与 `ToastContainer` 保留服务端的 32 位小写十六进制 `traceId`，用户可展开并复制它来查询整条链路。

Toast 默认右下角，FIFO 队列逐条展示并从展示时计时。默认 3 秒，notifyError 和 notifyWarning 默认 5 秒。`ui.toast.add` 支持六个位置，`duration: 0` 需手动关闭。悬停、聚焦或展开时暂停。验证 F8 聚焦或返回、Escape 关闭后焦点恢复，包含从 Modal 触发的提示。

向 `ui.notifyError` 传原始错误对象或安全本地化文案。包装领域错误时用 Error 的 cause 保留关联，普通 Error 和 5xx 仍使用兜底。有效 traceId 在排查图标展开后查看和复制。不要把编号直接拼进正文或只传 `error.message`。需要本地化时，用 `core.error.formatMessage({ message, traceId })` 交给 Toast，确保 Tailwind 已启用 Tabler 图标。响应式提示用 `ui.useToastFeedback` 去重，同一来源更新或清空时替换或移除旧通知。

## 统一交互

按[设计规范](../hai-ui-design/patterns.md)中的表单与浮层、状态与恢复规则选择提示位置。此处仅补充 Toast 接入验证。互斥启动分支可分别挂载容器，在运行中的分支保持一个。操作后等 FIFO 队列排空，核对提示次数、位置、长文、暂停、关闭和焦点恢复。
