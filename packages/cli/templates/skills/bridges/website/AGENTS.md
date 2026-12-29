# AGENTS.md

> 企业官网项目 AI 编程助手入口。优先结合 `README.md`、`.agents/skills/`、`src/routes/`、`messages/*` 与测试工作。

## 行为契约

先读 [项目共同规则与任务入口](.agents/skills/hai-app-create/project.md)，按当前任务选择所需指引。涉及配置、功能及输入输出、核心逻辑、表或缓存结构、类型或模块边界时，先按 [hai-change-plan](.agents/skills/hai-change-plan/SKILL.md) 说明方案与影响，取得用户明确确认再实施。

- 开发与修复按 [hai-app-create](.agents/skills/hai-app-create/SKILL.md) 和 [应用开发决策](.agents/skills/hai-app-create/development.md) 核对架构、依赖和公开入口。
- 需求文档审查用 [hai-spec-review](.agents/skills/hai-spec-review/SKILL.md)，文档驱动的实施与返修用 [hai-spec-implement](.agents/skills/hai-spec-implement/SKILL.md)。

## 项目定位

本项目是 hai-framework 企业官网模板，重点是 SvelteKit 页面、SEO、i18n、表单/API 边界和可部署构建产物。

## 架构边界

- 页面内容与导航文案全部走 i18n，同步中英日文 messages。
- 表单和 API 输入必须 Zod 校验。
- UI 组件优先使用 `@h-ai/ui`，不要重复实现已有组件。
- `+server.ts` 只能导出 handler 和 SvelteKit 允许的配置项；helper 放到 `src/lib/**`。
- SEO 元信息、路由结构和消息文案要一起维护。
- 本样板默认不以 `@h-ai/serv`、`@h-ai/api-contract`、`@h-ai/api-client`、`@h-ai/capacitor` 作为主架构。

## 完成条件

按实际脚本和 [分轮验证](.agents/skills/hai-app-tests/validation.md) 选择相关检查。以 pnpm 工程为例，执行 `pnpm typecheck` 后按 [规范检查](.agents/skills/hai-app-create/coding.md) 核对根目录 `pnpm lint`、例外及实际运行结果。报告同步项和未验证原因。
