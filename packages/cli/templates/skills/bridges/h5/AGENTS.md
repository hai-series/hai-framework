# AGENTS.md

> H5 移动端项目 AI 编程助手入口。优先结合 `README.md`、`.agents/skills/`、`src/routes/`、`messages/*` 与移动端测试工作。

## 行为契约

先读 [项目共同规则与任务入口](.agents/skills/hai-app-create/project.md)，按当前任务选择所需指引。涉及配置、功能及输入输出、核心逻辑、表或缓存结构、类型或模块边界时，先按 [hai-change-plan](.agents/skills/hai-change-plan/SKILL.md) 说明方案与影响，取得用户明确确认再实施。

- 开发与修复按 [hai-app-create](.agents/skills/hai-app-create/SKILL.md) 和 [应用开发决策](.agents/skills/hai-app-create/development.md) 核对架构、依赖和公开入口。
- 需求文档审查用 [hai-spec-review](.agents/skills/hai-spec-review/SKILL.md)，文档驱动的实施与返修用 [hai-spec-implement](.agents/skills/hai-spec-implement/SKILL.md)。

## 项目定位

本项目是 hai-framework H5 模板，面向移动浏览器，重点是触屏布局、移动端导航、i18n、API 调用与端到端流程。

## 架构边界

- 使用移动端友好的布局和 `@h-ai/ui` 移动组件。
- 页面文本走 i18n，同步中英日文 messages。
- API 输入必须校验，业务错误按 HaiResult 传递。
- `+server.ts` 只能导出 handler 和 SvelteKit 允许的配置项；helper 放到 `src/lib/**`。
- 敏感 token 不要写入不安全存储；优先复用模板已有的鉴权与请求模式。
- 本样板默认不以 `@h-ai/serv`、`@h-ai/api-contract`、`@h-ai/api-client`、`@h-ai/capacitor` 作为主架构。

## 完成条件

按实际脚本和 [分轮验证](.agents/skills/hai-app-tests/validation.md) 选择相关检查。以 pnpm 工程为例，执行 `pnpm typecheck` 后按 [规范检查](.agents/skills/hai-app-create/coding.md) 核对根目录 `pnpm lint`、例外及实际运行结果。报告同步项和未验证原因。
