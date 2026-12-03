# 配置参考

查找应用实际读取的配置文件、环境变量、字段默认值和生效条件。代码调用参数、初始化依赖、回调和组件 props 见 [API 参考](../function/README.md)。接口响应和存储字段见[数据结构](../data/README.md)。

<a id="configuration-lifecycle"></a>

## 配置来源与生效

CLI 生成的服务端项目先加载环境变量，再调用 `core.init()` 读取 `config/`。例如 `config/_db.yml` 注册为 `db`，应用将配置传给 `reldb.init()` 后建立数据库连接。构建与部署命令从 `hai.json` 读取设置。

环境变量优先级从高到低为进程环境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`。Core 对 YAML 应用 `HAI_*` 字段覆盖，然后展开剩余占位符并校验。修改已编入浏览器代码的值时需要重新构建前端。运行设置的重启、重载和默认值以相应配置页为准。[配置加载和覆盖规则](runtime.md#配置从哪里来)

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

### 运行基础与接口

[core](core.md) · [api-contract](api-contract.md) · [api-client](api-client.md) · [crypto](crypto.md) · [serv](serv.md) · [kit](kit.md)

### 数据与文件

[reldb](reldb.md) · [cache](cache.md) · [storage](storage.md) · [vecdb](vecdb.md) · [datapipe](datapipe.md)

### 应用能力

[iam](iam.md) · [ai](ai.md) · [tools](tools.md) · [tools-runner](tools-runner.md) · [audit](audit.md) · [feedback](feedback.md) · [payment](payment.md) · [reach](reach.md) · [scheduler](scheduler.md) · [ui](ui.md) · [capacitor](capacitor.md) · [Hai Agent](agent.md)

### 构建与执行

[cli](cli.md) · [deploy](deploy.md) · [runner](runner.md)

## 如何理解默认值与例子

字段省略时使用 Schema 或实现提供的默认值。CLI 生成的配置文件可能已经为该字段指定了其他值。示例中的地址、凭据占位、容量和超时适用于相应场景。按目标环境填写必填项并核对单位和取值范围。

## 修改一次配置的完整流程

1. 找到字段读入的位置和启动环境，检查优先级更高的来源是否已覆盖该字段。将凭据保存在目标环境的私有配置中。
2. 校验配置并按对应页面重新加载、重启或重新构建。使用测试账号和隔离数据检查预期结果、拒绝条件和故障恢复。
3. 记录生效的版本、检查结果和恢复所需的制品与备份。[部署验收与回退](../operations/deployment.md)

可用 `pnpm check:usage-examples` 校验带 Schema 标记的配置示例。外部服务连通性和业务结果需要在应用中验证。
