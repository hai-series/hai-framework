# 界面设计规范

从一项操作开始。假设客服要在手机上找到休眠账号，核实身份后恢复访问。先确认他能看见哪些账号、要对照哪些字段、做错了能否撤销，再安排导航、查询、详情与确认。相同的判断也适用于桌面。

在 Pages 选择“正反对比”，用同一组输入分别试两边。例如在“字段错误”各填 4 并提交。反例只说“输入错误”，正例保留输入并指出最多可退 3 件。读完原因和改法后，把正例改成 2，确认提示消失。切换视图保留两边的状态，“重置”同时还原两边。

在“实现代码”中切换正例和反例，分别查看或复制当前语言的 Svelte 5 源码。反例源码附有警示，仅用于定位问题。重复请求与焦点丢失等行为在示例内模拟。

示例使用本地数据。复制到业务项目时，先[接入 `@h-ai/ui` 及其样式](../function/ui.md)，登录和会话示例还使用 `@h-ai/core`。把文案移入应用的多语言资源，按实际权限、校验规则与接口替换模拟操作。

[12 个视觉与文案例子](#examples) · [15 个布局实例](layouts.md) · [24 个交互实例](interactions.md) · [试用 1、3、8、16 项导航](https://framework.hai-infra.com/ui/workspace-navigation/) · [查看六种布局](https://framework.hai-infra.com/ui/layouts/) · [业务接入代码](../function/ui.md#workspace-navigation)

[阅读随业务项目交付的完整设计规则](../../../packages/cli/templates/skills/hai-ui-design/patterns.md)
