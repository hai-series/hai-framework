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

<a id="file-map"></a>

## 先确定在哪个目录改

本仓库的 `.env.example` 是变量索引。运行示例时先看该应用自己的 `.env.example`，只把需要覆盖的行写入同目录的环境文件。修改仓库根目录的 `.env` 不会统一修改所有示例。

| 项目 | 服务端环境文件所在目录 | 模块文件所在目录 |
| --- | --- | --- |
| 本仓库的示例 | `apps/<app>/` | `apps/<app>/config/` |
| CLI 生成的 Fullstack | 项目根目录 | `packages/<name>-serv/config/` |
| CLI 生成的 API | `apps/<name>-serv/` | `apps/<name>-serv/config/` |
| 其他带服务端的单应用 | 应用根目录 | `config/` |

在对应的 `config/` 中查下表的文件。只启用宿主实际加载、校验并传给模块的配置。整份被注释的模板用于演示，启用模块还要安装依赖并接入启动代码。

| 用途 | 配置文件 | 对应变量前缀，顺序与文件相同 |
| --- | --- | --- |
| 基础与日志 | `_core.yml` | `HAI_CORE_` |
| 数据库、缓存与文件 | `_db.yml` · `_cache.yml` · `_storage.yml` | `HAI_DB_` · `HAI_CACHE_` · `HAI_STORAGE_` |
| 向量库、模型与执行节点 | `_vecdb.yml` · `_ai.yml` · `_runner.yml` | `HAI_VECDB_` · `HAI_AI_` · `HAI_RUNNER_` |
| 身份与凭据 | `_iam.yml` · `_credential.yml` | `HAI_IAM_` · `HAI_CREDENTIAL_` |
| HTTP 与页面服务 | `_serv.yml` · `_kit.yml` | `HAI_SERV_` · `HAI_KIT_` |
| 通知、反馈与支付 | `_reach.yml` · `_feedback.yml` · `_payment.yml` | `HAI_REACH_` · `HAI_FEEDBACK_` · `HAI_PAYMENT_` |
| 审计与调度 | `_audit.yml` · `_scheduler.yml` | `HAI_AUDIT_` · `HAI_SCHEDULER_` |
| Agent 应用、企业站后台 | `_agent.yml` · `partner.yml` | `HAI_AGENT_` · `HAI_PARTNER_` |

构建和部署设置见 [CLI](cli.md) 和 [Deploy](deploy.md)，入口为 `hai.json`。客户端、UI、工具和数据处理的选项见各模块入口。`_crypto.yml` 是桌面示例的构建配置。`PUBLIC_`、`VITE_` 开头的值可能进入浏览器，只放公开数据。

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
