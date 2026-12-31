---
name: hai-ui-design
description: "为 Hai 应用设计或调整界面、导航、布局、交互与主题时，按统一设计规范选择模式、映射公共组件并定义验收场景。"
---

# hai-ui-design

1. 按[页面生成清单](patterns.md#给-ai-的页面生成清单)列出角色、设备、对象、动作、数据来源、权限与完成标志。优先使用项目已确认的规则，未决定的权限或写操作沿用需求确认流程。
2. 先从[完整流程](patterns.md#把操作串成完整流程)选一条主线。联网时可直接试[成员 CRUD](https://framework.hai-infra.com/design/workflows/#members)、[队列与详情](https://framework.hai-infra.com/design/workflows/#queue)、[分步表单](https://framework.hai-infra.com/design/workflows/#invite)、[批量处理](https://framework.hai-infra.com/design/workflows/#batch)。再按需查[布局](https://framework.hai-infra.com/design/layouts/)、[交互](https://framework.hai-infra.com/design/interactions/)和[视觉与文案](https://framework.hai-infra.com/design/#examples)。用“复制给 AI”获得正例、步骤与验收结果。用相同输入对照两份源码，反例只用于诊断和回归验证。离线时直接按规则中的操作和结果设计。
3. 对照[组件能力](../hai-ui/SKILL.md)和[复用顺序](../hai-app-create/framework-reuse.md#前端选择顺序)，按已安装版本列出能直接使用的组件、必须由应用提供的地址、权限、数据和回调。已有场景能完成任务时不拆开重写。管理列表先核对 [CRUD 接入点](../hai-ui/crud.md)，需要名片时优先从列表字段生成。字段多时用 [`cardFields` 选择 4～6 项](https://framework.hai-infra.com/design/layouts/#cards)，保留表格和详情所需的字段。复用示例时把当前语言的文案移入应用多语言资源，按业务契约替换本地模拟操作，核对服务端权限、校验和失败恢复。
4. 在当前任务记录一组「角色及动作 → 布局与组件 → 可观察的结果」和例外理由。例如审核员从手机检索订单，`WorkspaceNavigation` 使用抽屉，`CrudPage` 展示名片。关闭详情后保留筛选和当前位置。用同一组输入验证桌面、窄屏、长译文、键盘、主题和失败恢复。

仅做设计时交付上述决策和未决项。已授权开发时由 [hai-app-create](../hai-app-create/SKILL.md) 协调实施，[hai-ui-review](../hai-ui-review/SKILL.md) 按同一份规则走查。文档驱动任务按[交接约定](../hai-spec-implement/handoff.md)处理。
