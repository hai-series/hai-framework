# 界面设计规范

先确定谁要对哪个对象做什么，再选择布局、组件和失败后的恢复方式。生成管理页面时，可以从[团队成员 CRUD](workflows.md#members)开始，按自己的字段和权限替换。启用 `responsiveCards` 即可从列表字段生成名片。字段较多时，用 [`cardFields` 选择名片字段](layouts.md#cards)。[成员目录](layouts.md#work)演示如何用 `card` 自定义布局。

- [完整流程](workflows.md)
- [布局实例](layouts.md)
- [交互实例](interactions.md)
- [视觉与文案](#examples)

每个示例都有“复制给 AI”。它会复制当前语言的操作步骤、设计理由、验收结果和推荐的 Svelte 5 源码。用“正反对比”试相同输入，在“实现代码”查看差异。反例只用于诊断。“重置”同时还原两边。

[接入组件和样式](../function/ui.md) · [试用二级导航](https://framework.hai-infra.com/ui/workspace-navigation/) · [查看六种布局](https://framework.hai-infra.com/ui/layouts/) · [项目自带的离线规范](../../../packages/cli/templates/skills/hai-ui-design/patterns.md)

示例仅操作本地数据。登录和会话场景还使用 `@h-ai/core`。接入业务项目时替换数据和回调，沿用组件内置翻译，把业务文案移入应用多语言资源。
