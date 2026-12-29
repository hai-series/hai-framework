# AGENTS.md

> 通用 AI 编程助手入口；hai add / AI 支持回填未能确定工程类型时使用。实际布局以当前 README、package.json 和目录为准。

## 行为契约

先读 [项目共同规则与任务入口](.agents/skills/hai-app-create/project.md)，按当前任务选择所需指引。涉及配置、功能及输入输出、核心逻辑、表或缓存结构、类型或模块边界时，先按 [hai-change-plan](.agents/skills/hai-change-plan/SKILL.md) 说明方案与影响，取得用户明确确认再实施。

- 开发与修复按 [hai-app-create](.agents/skills/hai-app-create/SKILL.md) 和 [应用开发决策](.agents/skills/hai-app-create/development.md) 核对架构、依赖和公开入口。
- 需求文档审查用 [hai-spec-review](.agents/skills/hai-spec-review/SKILL.md)，文档驱动的实施与返修用 [hai-spec-implement](.agents/skills/hai-spec-implement/SKILL.md)。

## 项目概述

本项目由 hai-framework CLI 生成，单应用通常位于 src/，多包工程位于 apps/ 与 packages/。不要按目录名猜测运行端或强行转换架构。

## 完成条件

按实际脚本和 [分轮验证](.agents/skills/hai-app-tests/validation.md) 选择相关检查。以 pnpm 工程为例，执行 `pnpm typecheck` 后按 [规范检查](.agents/skills/hai-app-create/coding.md) 核对根目录 `pnpm lint`、例外及实际运行结果。报告同步项和未验证原因。
