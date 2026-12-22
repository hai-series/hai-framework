---
name: hai-core
description: "使用 @h-ai/core 处理启动配置、环境覆盖、结构化日志、i18n、HaiResult 或基础工具。"
---

# hai-core

下面的初始化步骤适用于 Node。浏览器与 Rust 原生接口见 [运行环境](reference.md#运行环境)。

Node 启动调用 `core.init({ configDir, configSchemas })`，注册实际模块 Schema，另用 `core.config.validate` 确认所需配置。Core 没有 `close`，`core.init` 不读 dotenv。浏览器只接收白名单公开配置。组合多个生命周期模块时复用 `core.module.createRuntime` 的编排和失败清理。

- 配置字段、监听和覆盖，读 [Core 配置 API](reference.md#配置管理--coreconfig) 和 [应用环境约定](../hai-app-create/development.md#环境配置)。
- 错误结构、日志脱敏和追踪编号，读 [日志与错误诊断](../hai-app-create/logging.md)。按实际签名区分直接值、抛错和 HaiResult。
- Node 请求语言隔离与浏览器语言，读 [Core i18n](reference.md#国际化--corei18n)。
- 真实客户端地址与每次请求的访问条件，读 [请求访问控制](../hai-app-create/request-access.md)。执行能力只在 Node 的 `core.access`。
- CPU 工作与 worker 清理，读 [Worker API](reference.md#worker-api)；线程池由创建方关闭。

配置或 `core.*` 契约发生变更时按 [hai-change-plan](../hai-change-plan/SKILL.md) 核对影响。
