---
name: hai-ui
description: "使用 @h-ai/ui 实现 Svelte 5 界面的表单、列表、看板、引导、认证或 AI 工作区。"
---

# hai-ui

按 [UI 组件使用路径](../../../packages/cli/templates/skills/hai-ui/SKILL.md) 选择组件和专用参考。修改组件包的导出与样式时，按 [模块规范](../../instructions/module-conventions.md#公开入口验证) 核实 Svelte 编译、浏览器依赖与实际消费者。

仓库内示例见 [用户列表](../../../apps/admin-console/src/routes/admin/iam/users/+page.svelte)、[审计阅读](../../../apps/admin-console/src/routes/admin/logs/+page.svelte) 和 [表格偏好](../../../docs/usage/function/ui.md#table-sort-storage)。改动受控排序时核对 fullstack 共享页面的首次请求与重置。
