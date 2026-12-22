# @h-ai/capacitor

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Capacitor 原生桥接模块，为 hai Framework 移动应用提供原生安全 Token 存储、设备信息、推送通知、相机与状态栏等能力的统一封装。

[框架首页](../../README.md) · [@h-ai/api-client](../api-client/README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/capacitor @capacitor/core @capacitor/preferences
```

[依赖与接入顺序](../../docs/usage/function/capacitor.md#module-dependencies) · [在 Capacitor 应用保存并读回主题偏好](../../docs/usage/function/capacitor.md#quick-start)

## 配置清单

在 Capacitor 项目中安装并配置要用的推送、相机等原生插件。应用启动时调用 `capacitor.init()`，随后从 `capacitor.push`、`capacitor.camera` 等入口使用已配置的插件。

在[模块配置清单](../../docs/usage/configuration/capacitor.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

| 任务             | 调用入口                     | 专节                                                       |
| ---------------- | ---------------------------- | ---------------------------------------------------------- |
| 保存主题偏好     | `capacitor.preferences.set`  | [用法](../../docs/usage/function/capacitor.md#preferences) |
| 请求相机拍照     | `capacitor.camera.takePhoto` | [用法](../../docs/usage/function/capacitor.md#camera)      |
| 在设备上注册推送 | `capacitor.push.register`    | [用法](../../docs/usage/function/capacitor.md#push)        |

[全部接口、参数与示例](../../docs/usage/function/capacitor.md#api-reference)

<a id="android-容器打包"></a>

[Android 容器打包](../../docs/usage/function/capacitor.md#android-容器打包)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/capacitor.md)，了解原生 Preferences、认证凭据、照片与推送令牌。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/capacitor test
```

> 由于原生插件依赖，测试中需 mock `@capacitor/*` 模块。

公开操作、内部资源作用域与类型均提供可类型检查的示例；见[模块 JSDoc 约定](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)。推送示例的类型检查不证明设备权限或 FCM/APNs 实际可用。

## 许可证

Apache-2.0
