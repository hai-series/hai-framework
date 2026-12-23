# 配置参考

[English](README.en.md) · [日本語](README.ja.md) · [技术参考](../reference/README.md)

查找应用实际读取的配置文件、环境变量、字段默认值和生效条件。代码调用参数、初始化依赖、回调和组件 props 见 [API 参考](../function/README.md)。接口响应和存储字段见[数据结构](../data/README.md)。

<a id="configuration-lifecycle"></a>

## 配置来源与生效

CLI 生成的服务端项目先加载环境变量，再调用 `core.init()` 读取 `config/`。例如 `config/_db.yml` 注册为 `db`，应用将配置传给 `reldb.init()` 后建立数据库连接。构建与部署命令从 `hai.json` 读取设置。

环境变量优先级从高到低为进程环境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`。Core 对 YAML 应用 `HAI_*` 字段覆盖，然后展开剩余占位符并校验。修改已编入浏览器代码的值时需要重新构建前端。运行设置的重启、重载和默认值以相应配置页为准。[配置加载和覆盖规则](runtime.md#配置从哪里来)

<a id="如何理解默认值与例子"></a>
<a id="修改一次配置的完整流程"></a>

省略的项采用 Schema 或实现默认值。模板已写入的值来自该工程配置，按启动模式和覆盖优先级生效。修改后按模块说明重新加载、重启或构建，再用测试账号核对业务结果。`pnpm check:usage-examples` 可校验带 Schema 标记的配置片段。 [部署验收与回退](../operations/deployment.md)

<a id="选择阅读路径"></a>

## 按领域查配置

| 领域 | 主要配置入口 |
| --- | --- |
| [基础配置、日志与生命周期](runtime.md) | `_core.yml`、dotenv、应用启动代码 |
| [数据库、缓存、文件和文本](data.md) | `_db.yml`、`_cache.yml`、`_storage.yml`、`_ai.yml.knowledge` |
| [身份、会话与授权](identity.md) | `_iam.yml`，例如 [会话期限与配额](iam.md#session) |
| [HTTP、客户端与传输](http.md) | `_serv.yml`、`_kit.yml`、[请求访问策略](request-access.md) |
| [AI 模型与知识库](ai.md) | `_ai.yml`、`_vecdb.yml`、显式配置的存储 |
| [反馈、通知、审计与任务](operations.md) | `_feedback.yml`、`_reach.yml`、`_audit.yml`、`_scheduler.yml` |
| [页面、支付与设备](experience.md) | `_payment.yml`、`capacitor.config.ts`、原生项目配置 |
| [构建、部署与恢复](delivery.md) | `hai.json` 中的 `build` 和 `deploy`、`PUBLIC_BASE_PATH`、[网站子目录](delivery.md#网站部署在子目录) |

<a id="modules"></a>

## 按模块查配置

<a id="运行基础与接口"></a>
<a id="ref-runtime"></a>

### 运行基础与 HTTP

[core](core.md) · [api-contract](api-contract.md) · [api-client](api-client.md) · [crypto](crypto.md) · [serv](serv.md) · [kit](kit.md)

<a id="ref-data"></a>

### 数据与文件

[reldb](reldb.md) · [cache](cache.md) · [storage](storage.md) · [vecdb](vecdb.md) · [datapipe](datapipe.md)

<a id="应用能力"></a>
<a id="ref-business"></a>

### 业务功能与界面

[credential](credential.md) · [iam](iam.md) · [audit](audit.md) · [feedback](feedback.md) · [payment](payment.md) · [reach](reach.md) · [scheduler](scheduler.md) · [ui](ui.md) · [capacitor](capacitor.md)

<a id="ref-ai"></a>

### AI 与工具

[ai](ai.md) · [tools](tools.md) · [tools-runner](tools-runner.md)

<a id="构建与执行"></a>
<a id="ref-delivery"></a>

### 构建、部署与执行

[cli](cli.md) · [deploy](deploy.md) · [runner](runner.md)

<a id="ref-example"></a>

### 示例应用

[Hai Agent](agent.md)
