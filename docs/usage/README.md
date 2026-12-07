<a id="hai-framework-使用指南"></a>

# Hai Framework 文档

Hai 是一个模块化 TypeScript 应用框架。用 CLI 创建项目，将有类型的 API、认证授权、数据访问与 AI 能力接入业务，也可以在已有项目中单独使用 `@h-ai/*` 包。Fullstack 模板让 Web、移动和桌面客户端共用 API 契约。

[快速开始](getting-started/README.md) [框架概览](overview/README.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="文档章节"></a>
<a id="不同职责如何开始"></a>
<a id="start-by-task"></a>
<a id="按今天要做的事开始"></a>

## 学习和开发

| 章节 | 适用任务 |
| --- | --- |
| [概览](overview/README.md) | 了解框架能力，选择应用结构或接入方式。 |
| [快速开始](getting-started/README.md) | 在本机创建并运行一个带登录的 Web 应用。 |
| [教程](getting-started/tutorial.md) | 跟做一个完整例子，练习数据、接口、授权和 AI 的协作。 |
| [开发指南](development/README.md) | 在项目中实现页面与 API、认证、事务、附件、模型调用或智能体。 |
| [部署与运维](operations/README.md) | 构建和发布应用，验证上线结果，处理反馈和故障。 |
| [贡献指南](governance/README.md) | 修改框架或模板时，检查公共契约、权限边界和验证结果。 |

<a id="reference"></a>
<a id="按模块查参考"></a>

## 技术参考

按模块查找接入方式、配置和存储约定。 [参考索引](reference/README.md)

| 查找内容 | 参考 |
| --- | --- |
| 配置文件、环境变量、默认值和覆盖顺序 | [配置参考](configuration/README.md) |
| 模块依赖、公开方法、参数、返回值和接入示例 | [API 参考](function/README.md) |
| 模块管理的数据库表、缓存键与文件 | [数据结构](data/README.md) |

<a id="版本示例与验证"></a>
<a id="versions-and-examples"></a>

## 版本与示例

命令中的 `@latest` 使用 npm 的发布标签。团队可用 `pnpm view @h-ai/cli@latest version` 查询发布版本，在创建命令中指定该版本。接入单个模块时，以项目已安装版本的公开接口为准。 [环境要求](overview/environment.md)
