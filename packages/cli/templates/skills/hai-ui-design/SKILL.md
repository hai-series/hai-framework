---
name: hai-ui-design
description: "为 Hai 应用设计或调整界面、导航、布局、交互与主题时，按统一设计规范选择模式、映射公共组件并定义验收场景。"
---

# hai-ui-design

1. 先读[界面设计规范](patterns.md)。这是随项目交付的离线规则。确认当前角色、主要任务、实际数据、宿主、同类页面和产品已确认的例外。未决定的权限或业务操作沿用需求确认流程。
2. 按规范中适用的小节选择布局、导航、视觉层级、输入、状态和恢复方式。从 [12 个视觉与文案示例](https://framework.hai-infra.com/docs/design/#examples)、[15 个布局示例](https://framework.hai-infra.com/docs/design/layouts/)和 [24 个交互示例](https://framework.hai-infra.com/docs/design/interactions/)选相近任务。在“正反对比”用相同输入分别操作两边，按“为什么会出错、具体改法、如何验证”记录触发条件、影响和预期结果。用“实现代码”核对两份 Svelte 5 源码中造成差异的组件参数或状态变化。反例只用于诊断与构造回归测试，业务实现复用正例。离线时用规范中的场景表。
3. 对照[组件能力](../hai-ui/SKILL.md)和[复用顺序](../hai-app-create/framework-reuse.md#前端选择顺序)，按已安装版本列出能直接使用的组件、必须由应用提供的地址、权限、数据和回调。已有场景能完成任务时不拆开重写。复用示例时把当前语言的文案移入应用多语言资源，按业务契约替换本地模拟操作，核对服务端权限、校验和失败恢复。
4. 在当前任务记录一组「角色及动作 → 布局与组件 → 可观察的结果」和例外理由。例如审核员从手机检索订单，`WorkspaceNavigation` 使用抽屉，`CrudPage` 展示名片。关闭详情后保留筛选和当前位置。用同一组输入验证桌面、窄屏、长译文、键盘、主题和失败恢复。

仅做设计时交付上述决策和未决项。已授权开发时由 [hai-app-create](../hai-app-create/SKILL.md) 协调实施，[hai-ui-review](../hai-ui-review/SKILL.md) 按同一份规则走查。文档驱动任务按[交接约定](../hai-spec-implement/handoff.md)处理。
