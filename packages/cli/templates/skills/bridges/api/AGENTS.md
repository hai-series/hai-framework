# AGENTS.md

> API 服务项目 AI 编程助手入口。优先结合 `README.md`、`.agents/skills/`、`apps/*-contract/src/**`、`apps/*-serv/src/**` 与测试工作。

## 行为契约

先读 [项目共同规则与任务入口](.agents/skills/hai-app-create/project.md)，按当前任务选择所需指引。涉及配置、功能及输入输出、核心逻辑、表或缓存结构、类型或模块边界时，先按 [hai-change-plan](.agents/skills/hai-change-plan/SKILL.md) 说明方案与影响，取得用户明确确认再实施。

- 开发与修复按 [hai-app-create](.agents/skills/hai-app-create/SKILL.md) 和 [应用开发决策](.agents/skills/hai-app-create/development.md) 核对架构、依赖和公开入口。
- 需求文档审查用 [hai-spec-review](.agents/skills/hai-spec-review/SKILL.md)，文档驱动的实施与返修用 [hai-spec-implement](.agents/skills/hai-spec-implement/SKILL.md)。

## 项目定位

本项目是 hai-framework API workspace：`apps/<project>-contract` 提供 typed contract，`apps/<project>-serv` 提供 `@h-ai/serv` 实现，无 UI 页面和前端 i18n。

## 架构边界

- API 输入输出必须由 `apps/*-contract/src/**` 中的 Zod schema 与 contract 定义统一约束。
- 当前 Service 通过 `@h-ai/serv` + `@h-ai/api-contract` 装配 HTTP App；保留此架构时不混入 SvelteKit API routes，需求要求迁移时同步入口、contract、调用方与脚本。
- Typed client / contract / service 三者保持同一份路径与类型定义，不要复制粘贴接口。
- 纯 API 需求不生成用户页面或引入 UI 专属依赖；需求增加前端时，按实际架构补充应用及其文案和验证。
- 配置和密钥来自 `apps/*-serv/config/` 与环境变量，禁止硬编码。

## 完成条件

按实际脚本和 [分轮验证](.agents/skills/hai-app-tests/validation.md) 选择相关检查。以 pnpm 工程为例，执行 `pnpm typecheck` 后按 [规范检查](.agents/skills/hai-app-create/coding.md) 核对根目录 `pnpm lint`、例外及实际运行结果。报告同步项和未验证原因。
