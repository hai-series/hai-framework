# 框架概览

<a id="认识-hai"></a>

Hai 是用于构建业务应用和 AI 应用的模块化 TypeScript 框架。新项目可以从 CLI 模板开始，已有项目可以按需引入 `@h-ai/*` 包。

## 核心能力

| 能力 | 在应用里怎么用 |
| --- | --- |
| **共享 API 契约** | 使用 API Contract 声明输入与输出，在 Serv 实现路由，通过 API Client 在 Web、移动和桌面共享类型。 [页面与 API](../development/frontend-backend.md) |
| **身份、权限和审计** | 用 IAM 管理登录、会话和角色，在服务端校验资源权限，使用 Audit 保存需要追溯的操作。 [登录与授权](../development/authentication.md) |
| **按需组合数据与 AI** | 用 RelDB、Cache、Storage 和 VecDB 接入应用所需的存储。AI 模块提供模型调用、流式响应、检索和工具调用，并支持通过 ACP 接入智能体。 [数据与事务](../development/data.md) · [应用内 AI](../development/ai.md) · [ACP 与智能体](../development/ai-acp.md) |
| **从开发到交付** | CLI 生成项目、初始配置、`AGENTS.md` 和模块 Skills。使用部署模块构建发布流程，可按目标选择 SSH 交付或离线部署。 [构建与部署](../operations/deployment.md) |

<a id="application-structure"></a>
<a id="先选应用结构"></a>

## 选择应用结构

| 目标 | 起点 |
| --- | --- |
| 让 Web、移动和桌面客户端共用后端 | Fullstack 模板。生成独立 Serv 服务、共享契约和选中的客户端。 |
| 在同一个 Web 应用内提供管理页面和 API | Admin 模板。用 SvelteKit + Kit 集成同源路由和登录。 |
| 构建独立 HTTP 服务 | API 模板。生成 Node 服务和可单独引用的接口契约。 |
| 发布企业或产品网站 | Website 模板。使用 SvelteKit，支持服务端渲染及静态构建。 |
| 给已有应用添加一种能力 | 按需安装所需模块，从模块的依赖和最小接入示例开始。 |

[快速开始](../getting-started/README.md) · [CLI 参考](../function/cli.md)

<a id="adopt-one-feature"></a>
<a id="从一条操作理解模块分工"></a>

## 模块如何协作

以受保护的 API 为例，客户端依据契约发起请求。服务端校验输入，通过 IAM 识别当前用户，再按应用规则授权具体操作。业务服务用 RelDB 写入数据，在提交成功后返回结果。需要留痕时，业务服务单独记录审计事件。

RelDB、Cache 和 IAM 需要初始化并在关闭应用时释放资源。Serv 提供 HTTP 服务工厂，Kit 负责 SvelteKit 集成，UI 提供界面组件。各入口的参数、返回值及生命周期见 [API 参考](../function/README.md)。

<a id="reading-paths"></a>
<a id="找到下一步"></a>

## 继续阅读

- 创建首个项目并验证登录。 [快速开始](../getting-started/README.md)
- 查看模块组合成完整应用的过程。 [教程](../getting-started/tutorial.md)
- 按开发任务接入模块，再查询配置、API 和数据契约。 [开发指南](../development/README.md) · [技术参考](../reference/README.md)

<a id="production"></a>

部署前按所用模块核对持久存储、共享状态、凭据、健康检查和恢复路径。 [部署与运维](../operations/README.md)
