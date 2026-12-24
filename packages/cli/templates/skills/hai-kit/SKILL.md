---
name: hai-kit
description: "在 SvelteKit 接入 @h-ai/kit 的 hooks、认证守卫、输入校验、响应或同源传输。"
---

# hai-kit

SvelteKit 管理列表先查 `kit.crud.define`、路由 `load` 和 `kit.client.createSvelteKitNavAdapter()`。已由路由加载时，把数据与导航接给 `CrudPage`，不在挂载时再发同一查询。同源反馈先用 `kit.createFeedbackHandler`，由应用提供可信身份和权限，避免复制通用路由。

1. 从现有 SvelteKit hooks 和路由接入 `kit.createHandle`，先初始化所选依赖。Kit 本身没有模块生命周期。认证用 `auth.iam` 装配会话验证和 Cookie 操作，浏览器认证动作从 `@h-ai/kit/client` 的 `kit.client` 创建。
2. [服务端和浏览器接入](reference.md#使用步骤) 提供登录、传输和校验。业务 HaiResult 先分支，SvelteKit 的 redirect/error 及守卫控制流按实际抛错处理。退出需检查服务端撤销结果和本地 Cookie 清理。
3. `http.rateLimit` 默认关闭。启用时按 [固定窗口限流示例](reference.md#rate-limit-example) 注入原子计数 store，生产共享 Redis；按 [请求访问控制](../hai-app-create/request-access.md) 配置信任代理与访问策略。
4. 同源传输经 `kit.createHandle` 顶层 `transport` 装配，Cookie 加密使用单独的 `crypto` 配置。服务端保留配置与私钥，只向 layout 投影公开 transport。核对同一 base、交换路径、Cookie、CSRF、匿名拒绝和表单失败。
