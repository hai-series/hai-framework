# AGENTS.md

> Capacitor Mobile App 项目 AI 编程助手入口。优先结合 `README.md`、`.agents/skills/`、`src/`、`messages/*` 与移动端测试工作。

## 行为契约

先读 [项目共同规则与任务入口](.agents/skills/hai-app-create/project.md)，按当前任务选择所需指引。涉及配置、功能及输入输出、核心逻辑、表或缓存结构、类型或模块边界时，先按 [hai-change-plan](.agents/skills/hai-change-plan/SKILL.md) 说明方案与影响，取得用户明确确认再实施。

- 开发与修复按 [hai-app-create](.agents/skills/hai-app-create/SKILL.md) 和 [应用开发决策](.agents/skills/hai-app-create/development.md) 核对架构、依赖和公开入口。
- 需求文档审查用 [hai-spec-review](.agents/skills/hai-spec-review/SKILL.md)，文档驱动的实施与返修用 [hai-spec-implement](.agents/skills/hai-spec-implement/SKILL.md)。

## 项目概述

本项目是 hai-framework Mobile/Capacitor 模板：直接使用 Svelte 5 + Vite 输出 SPA，Capacitor 负责 Android/iOS 原生壳和设备能力。

## 架构边界

- 页面统一继承公共 header/footer；新增 SPA 页面放 `src/lib/pages/**/*.svelte`，由 `HashRouter` 自动发现。菜单只维护业务入口，不维护路由表。

- 当前客户端使用 Vite SPA；保留此架构时不混入 SvelteKit 路由、server hooks 或 `@h-ai/kit`。
- 需求迁移到 SvelteKit 时同步运行环境、路由、初始化、构建与原生壳集成；不能仅添加 `+page.svelte` 等文件就视为完成迁移。
- 原生能力通过 `@h-ai/capacitor` 使用。原生端使用 Capacitor 安全存储，Web 预览将访问令牌保存在内存，刷新令牌由 API 的 HttpOnly Cookie 管理。
- API 调用使用 `@h-ai/api-client`，业务错误按 HaiResult 处理。
- 页面文本走 i18n，同步中英日文 messages。
- 原生桥接与设备调用放在 `src/lib/capacitor.ts` 或 service，避免散落在页面模板中。
- 在 `src/lib/app-config.ts` 使用 [Core 浏览器入口](.agents/skills/hai-core/SKILL.md) 读取公开配置并初始化日志。启用 IAM 时，`src/App.svelte` 从 [API Contract](.agents/skills/hai-api-contract/SKILL.md) 导入认证类型。两者列在开发依赖中。HTTP 服务和私有配置归后端工程。

## 常用命令

开发与浏览器测试前，先启动同版本的 API 工程。默认代理地址为 `http://127.0.0.1:3000`。准备好 Android SDK 和原生工程后，可使用以下构建命令。

```bash
pnpm build
pnpm cap:sync:android
pnpm cap:run:android
pnpm cap:build:android:debug
pnpm build --target app --platform android
```

## 完成条件

按实际脚本和 [分轮验证](.agents/skills/hai-app-tests/validation.md) 选择相关检查。以 pnpm 工程为例，执行 `pnpm typecheck` 后按 [规范检查](.agents/skills/hai-app-create/coding.md) 核对根目录 `pnpm lint`、例外及实际运行结果。报告同步项和未验证原因。
