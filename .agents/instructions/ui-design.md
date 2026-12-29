# Hai 仓库界面开发入口

设计、实现和审查共用[界面设计规范](../../packages/cli/templates/skills/hai-ui-design/patterns.md)。正文随应用离线交付，官网[设计规范](../../docs/usage/design/README.md)展示同一份中文规则和三语示例。修改共用决策只改规则正文，同步翻译及受影响的操作示例。

## 仓库中的验证入口

- 设计前对照 [admin-console](../../apps/admin-console/README.md)、CLI 的 [admin 与 fullstack 模板](../../packages/cli/templates/README.md)和[官网布局示例](https://framework.hai-infra.com/ui/layouts/)。使用 [hai-ui-design](../skills/hai-ui-design/SKILL.md) 做页面决策，[hai-ui](../skills/hai-ui/SKILL.md) 查组件 API，[hai-ui-review](../skills/hai-ui-review/SKILL.md) 验证真实页面。
- 共享令牌在 `packages/ui/src/lib/styles/design-tokens.css`，主题入口在同目录 `theme.css`。改样式后在实际安装包和应用的构建产物中复核。
- `/admin/ui-gallery/compounds` 可试加载、空态、错误恢复、长内容、排序、分页、键盘和表单。导航另验 `/ui/workspace-navigation/`。后台宽表与看板还应检查 1920、2560 和 3840 px，保存测试截图到忽略目录。
- 业务权限、数据、配置和真实外部效果按项目需求核对，演示数据不作为业务约束。门禁范围与证据按[工作规范](workspace.md#验证与交付)执行。
