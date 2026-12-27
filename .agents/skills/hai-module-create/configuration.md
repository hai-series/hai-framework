# 配置、环境变量与消费点对应表

下表区分各框架包的 YAML 配置和代码调用参数。每个可通过 YAML 配置的字段，其单位、枚举及数值限制以[环境变量总表](../../../.env.example)和[CLI 配置目录](../../../packages/cli/src/commands/cli-config-catalog.json)为准；两者由实际公开 Schema 生成；赋值是供选择的示例建议值，必填枚举的首项不表示 Schema 有默认值。真实解析默认值以对应 Schema 的 default 及消费者父对象默认值为准，不另维护一份手写默认值。复杂的跨字段、Provider 和生产限制须同时阅读下面列出的实际消费点与模块说明。

纯配置消费者可从 `@h-ai/reldb/schemas` 导入同一组数据库 Schema/类型；该入口只依赖 Zod，不创建实例或加载驱动。CLI 部署向导内联它，并在保存连接前按实际后端校验 TLS。

LLM 请求协议使用 `llm.protocol`、`llm.models[].protocol` 和 `tempModel.protocol`；对应 `HAI_AI_LLM_PROTOCOL`、`HAI_AI_LLM_MODELS_0_PROTOCOL` 等。环境目录保留完整 Schema，面向用户的 `.env.example` 优先列细项，避免同时推荐冗余父 JSON；`false | 对象` 开关及无固定子键的动态映射仍保留。

## 配置经过哪些步骤

1. `core.config.loadEnvFiles` 读取公共基础、环境及本机私有文件，返回合并结果；调用方决定是否注入进程。已有进程环境优先，空字符串也是显式覆盖。不要在环境总表中填入真实凭据。
2. `core.init({ configDir })` 扫描运行时 YAML；构建部署配置独立放在项目根 `hai.json`，Core 不为特定 YAML 文件名设置例外。只有 `_core.yml` 自动用 Core Schema 校验，其它运行时 YAML 先进入配置缓存；单项加载返回失败时记日志并继续，目录扫描等异常仍可能传播。应用必须 validate 必需配置并检查 success，再交给对应模块 `init` 或工厂/适配器，不能把“文件已加载”等同于“模块已初始化”。
3. 约定变量为 `HAI_<配置名>_<路径>`，camelCase 不拆词；数据库配置名是 `db`，所以是 `HAI_DB_*`。同来源父 JSON 为基础，细项继续覆盖，与行序无关；高来源整体替换先清掉低来源细项。宿主显式提供模块 Schema 时可识别 YAML 缺少的合法路径，无 Schema 则按已有结构。数组 JSON 保留，索引只更新已有元素，越界报错；不能把索引当作固定 Provider。
4. 初始化 Schema 填充默认值并检查字段；后端连接/资源就绪成功后才发布实例。关闭按依赖反序执行并检查结果。纯函数、客户端工厂、serv 和 kit 按自身公开契约使用，不能套用服务端生命周期。
5. 先按[项目目录与文件对照](../../../docs/usage/configuration/README.md#file-map)确认启动命令从哪里读取环境文件。构建受影响的包后运行 `pnpm generate:env` 更新示例，执行 `pnpm check:env`、`pnpm check:skills`。按下文[双向核对](#环境清单的双向核对)，用隔离的 dev、test、prod 配置验证[启用条件](../../../docs/usage/configuration/runtime.md#required-values)。

入口扫描按 TypeScript AST 边界排除 JS/TS 与 Svelte script 中的真实 JSDoc，不删除字符串、正则或插值模板正文；Schema 字段说明仍从原始注释读取，YAML/生成模板的可选字段引用继续收集。

## 环境清单的双向核对

- 从入口查清单。按模块比对公开 Schema、宿主注册的应用私有 Schema、YAML 占位符、代码直接读取的变量和 CLI 模板。注意非 `HAI_` 的厂商变量、可选块及整体 JSON。用首项代表重复索引，区分上层对象与子字段，避免重复列举。
- 从清单查入口。对照根目录和各应用的 `.env.example`、已跟踪的公共模式文件及生成工程，找不到消费者的旧名追到当前实现再判断。单列构建参数、部署注入、浏览器公开项和内部测试开关，避免把它们都当成应用运行变量。
- 共用[源码扫描器](../../../packages/cli/src/commands/cli-config-references.ts)时，先从源码和 Schema 生成目录，再按目录生成示例。扫描器不能导入待生成的 JSON。改动生成路径时，在隔离副本移走目录文件，验证能够从头生成且再次执行无差异。
- `pnpm check:env` 验证生成结果与生成器一致。再按[实际生效值](../../../packages/cli/templates/skills/hai-app-create/development.md#核对实际生效值)独立检查消费者，尤其是生成器未登记的新模块。对发现的遗漏或旧名，报告读写位置和影响，改变配置契约前按确认流程处理。

## 有 YAML Schema 的模块

| 包 / 配置名 | Schema / 默认值来源 | 初始化及实际消费点 | 环境变量、CLI 与文档 |
| --- | --- | --- | --- |
| core / `core` | [CoreConfigSchema、LoggingConfigSchema](../../../packages/core/src/core-config.ts) | [Node 启动与日志初始化](../../../packages/core/src/core-main.node.ts)、[配置扫描、YAML、环境覆盖与监听](../../../packages/core/src/functions/core-function-config.node.ts)、[Logger](../../../packages/core/src/functions/core-function-logger.node.ts)；name/version/env/defaultLocale 作为应用元数据由应用读取，logging 驱动 Logger | `HAI_CORE_*`；[CLI core 生成器](../../../packages/cli/src/commands/cli-config-templates.ts)、[core README](../../../packages/core/README.md) |
| reldb / `db` | [ReldbConfigSchema](../../../packages/reldb/src/reldb-config.ts) | [init 与 Provider 选择](../../../packages/reldb/src/reldb-main.ts)、[PostgreSQL](../../../packages/reldb/src/providers/reldb-provider-postgres.ts)、[MySQL](../../../packages/reldb/src/providers/reldb-provider-mysql.ts)、[SQLite](../../../packages/reldb/src/providers/reldb-provider-sqlite.ts)；SQL 操作日志使用数量摘要 | `HAI_DB_*`；[CLI db 生成器](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/reldb/README.md)、[共享使用参考](../../../packages/cli/templates/skills/hai-reldb/reference.md) |
| cache / `cache` | [CacheConfigSchema](../../../packages/cache/src/cache-config.ts) | [init](../../../packages/cache/src/cache-main.ts)、[Redis 连接选项/Cluster/Sentinel](../../../packages/cache/src/providers/cache-provider-redis.ts)、[Memory](../../../packages/cache/src/providers/cache-provider-memory.ts)；密码、超时、重试、keyPrefix 在实际连接处消费 | `HAI_CACHE_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/cache/README.md)、[应用 skill](../../../packages/cli/templates/skills/hai-cache/reference.md) |
| storage / `storage` | [StorageConfigSchema](../../../packages/storage/src/storage-config.ts) | [init](../../../packages/storage/src/storage-main.ts)、[S3](../../../packages/storage/src/providers/storage-provider-s3.ts)、[Local](../../../packages/storage/src/providers/storage-provider-local.ts)；连接配置、文件权限和操作日志由具体 Provider 消费 | `HAI_STORAGE_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/storage/README.md)、[skill](../../../packages/cli/templates/skills/hai-storage/reference.md)、[HTTP 能力矩阵](../../../packages/storage/README.md#存储输入约束与跨端能力) |
| iam / `iam` | [IamConfigSchema 及密码/OTP/重置/LDAP/会话/UI 子 Schema](../../../packages/iam/src/iam-config.ts) | [init](../../../packages/iam/src/iam-main.ts)、[公开配置](../../../packages/iam/src/iam-public-config.ts)、[用户及重置](../../../packages/iam/src/user/iam-user-functions.ts)、[OTP](../../../packages/iam/src/authn/otp/iam-authn-otp-strategy.ts)、[共享会话](../../../packages/iam/src/session/iam-session-functions.ts)；UI 子配置经过公开字段白名单后才交给组件 | `HAI_IAM_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/iam/README.md)、[共享使用参考](../../../packages/cli/templates/skills/hai-iam/reference.md) |
| ai / `ai` | [AIConfigSchema 与模型/Knowledge/Memory/Context 子配置](../../../packages/ai/src/ai-config.ts) | [init](../../../packages/ai/src/ai-main.ts)、[子系统依赖装配](../../../packages/ai/src/ai-functions.ts)、[模型解析](../../../packages/ai/src/ai-config.ts)、[持久 Store](../../../packages/ai/src/store/providers/ai-store-provider-db.ts)；具体 LLM/音频/图像 Provider 消费解析后的模型参数 | `HAI_AI_*` 及有明确读取入口的厂商回退变量；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/ai/README.md)、[REFERENCE](../../../packages/ai/REFERENCE.md)、[共享使用参考](../../../packages/cli/templates/skills/hai-ai/reference.md) |
| vecdb / `vecdb` | [VecdbConfigSchema](../../../packages/vecdb/src/vecdb-config.ts) | [init](../../../packages/vecdb/src/vecdb-main.ts)、[Qdrant](../../../packages/vecdb/src/providers/vecdb-provider-qdrant.ts)、[pgvector](../../../packages/vecdb/src/providers/vecdb-provider-pgvector.ts)、[Chroma](../../../packages/vecdb/src/providers/vecdb-provider-chroma.ts)、[LanceDB](../../../packages/vecdb/src/providers/vecdb-provider-lancedb.ts) | `HAI_VECDB_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/vecdb/README.md)、[skill](../../../packages/cli/templates/skills/hai-vecdb/reference.md) |
| reach / `reach` | [ReachConfigSchema / Provider / 队列 / 模板](../../../packages/reach/src/reach-config.ts) | [init 与 Provider 装配](../../../packages/reach/src/reach-main.ts)、[模板渲染](../../../packages/reach/src/reach-template.ts)、[SMTP](../../../packages/reach/src/providers/reach-provider-smtp.ts)、[API](../../../packages/reach/src/providers/reach-provider-api.ts)、[短信](../../../packages/reach/src/providers/reach-provider-aliyun-sms.ts) | `HAI_REACH_PROVIDERS_<index>_*` 等；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/reach/README.md)、[skill](../../../packages/cli/templates/skills/hai-reach/reference.md) |
| feedback / `feedback` | [FeedbackConfigSchema](../../../packages/feedback/src/feedback-config.ts) | [生命周期](../../../packages/feedback/src/feedback-main.ts)、[会话操作](../../../packages/feedback/src/feedback-functions.ts)、[容量](../../../packages/api-contract/src/feedback/feedback-budget.ts) | `HAI_FEEDBACK_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/feedback/README.md)、[skill](../../../packages/cli/templates/skills/hai-feedback/SKILL.md) |
| payment / `payment` | [PaymentConfigSchema](../../../packages/payment/src/payment-config.ts) | [init](../../../packages/payment/src/payment-main.ts)、渠道签名、请求、通知验签及共享商户订单状态；tradeType 是每次订单输入，不能由配置表推断终端均可发起 | `HAI_PAYMENT_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/payment/README.md)、[skill](../../../packages/cli/templates/skills/hai-payment/reference.md) |
| audit / `audit` | [AuditInitConfigSchema](../../../packages/audit/src/audit-config.ts) | [init 与用户表字段映射](../../../packages/audit/src/audit-main.ts)、[日志查询](../../../packages/audit/src/audit-log-functions.ts)；可配置标识符仍须通过数据库标识符规则，不作为任意 SQL 片段 | `HAI_AUDIT_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/audit/README.md)、[skill](../../../packages/cli/templates/skills/hai-audit/reference.md) |
| runner / `runner` | [RunnerConfigSchema](../../../packages/runner/src/runner-config.ts) | 宿主先初始化 RelDB，再将配置传给 [runner.init](../../../packages/runner/src/runner-main.ts)。[执行器](../../../packages/runner/src/runner-execution.ts)管理轮询和续租，[持久任务存储](../../../packages/runner/src/runner-store.ts)核对容量、归属和租约 | `HAI_RUNNER_*`，见 [Agent 配置](../../../apps/agent/config/_runner.yml)、[宿主启动](../../../apps/agent/src/lib/server/init.ts)和[配置说明](../../../docs/usage/configuration/runner.md) |
| scheduler / `scheduler` | [SchedulerConfigSchema](../../../packages/scheduler/src/scheduler-config.ts) | [init](../../../packages/scheduler/src/scheduler-main.ts)、[runner 最终租约条件与日志投影](../../../packages/scheduler/src/scheduler-runner.ts)、[executor](../../../packages/scheduler/src/scheduler-executor.ts)；任务 JS 是可信应用代码，幂等声明不替代接收端持久去重 | `HAI_SCHEDULER_*`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/scheduler/README.md)、[skill](../../../packages/cli/templates/skills/hai-scheduler/reference.md) |
| deploy / `deploy` | [DeployConfigSchema](../../../packages/deploy/src/deploy-config.ts) | [init / 服务凭据分派](../../../packages/deploy/src/deploy-main.ts)、[中间件字段与连接生成](../../../packages/deploy/src/deploy-middleware.ts)、[制品执行脚本](../../../packages/deploy/src/container/deploy-scripts.ts)；provisioner 凭据按白名单传给对应服务，不是应用公开运行时配置 | `HAI_DEPLOY_*`；[CLI 创建部署说明](../../../packages/cli/src/commands/cli-create.ts)、[README](../../../packages/deploy/README.md)、[skill](../../../packages/cli/templates/skills/hai-deploy/middleware.md) |
| serv / `serv` | [ServConfigSchema 与解析函数](../../../packages/serv/src/serv-config.ts) | [createApp](../../../packages/serv/src/serv-app.ts)、[监听](../../../packages/serv/src/adapters/serv-adapter-node.ts)、[传输加密](../../../packages/serv/src/serv-transport.ts)；解析后的 server/http/cors/transport 分别驱动监听、路由、中间件，serv 没有 init/close 单例 | `HAI_SERV_*`、`HOST`/`PORT`；[CLI](../../../packages/cli/src/commands/cli-config-templates.ts)、[README](../../../packages/serv/README.md)、[skill](../../../packages/cli/templates/skills/hai-serv/reference.md) |
| kit / `kit` | [KitConfigSchema 与解析函数](../../../packages/kit/src/kit-config.ts) | [kit API](../../../packages/kit/src/kit-main.ts)、[transport 中间件](../../../packages/kit/src/modules/crypto/kit-transport-middleware.ts)；server 由 SvelteKit/Vite 构建适配入口消费，不会因加载 YAML 自动启动监听 | `HAI_KIT_*`、`HOST`/`PORT`；[README](../../../packages/kit/README.md)、[skill](../../../packages/cli/templates/skills/hai-kit/reference.md) |

## 跨模块配置约束

- Serv/Kit 的 transport.maxPlaintextBytes 支持显式 1 KiB～64 MiB 整数或 auto；auto 解析为 undefined。宿主将反馈预算作为 requiredPlaintextBytes 交给 crypto.crypto.transport.resolveBodyLimits，显式上限不足必须报错，不能覆盖；运行时、握手、代理、adapter-node 使用同一派生预算。
- Feedback consoleContent 默认 metadata，仅输出白名单标识与采集状态；summary 需显式选择，操作者自行评估摘要中的业务隐私。
- Reach API 默认 redirect:error，敏感消息始终拒绝重定向；生产敏感消息默认要求 HTTPS。requireHttps:false 是可信内网的显式例外；requireHttps:true 不能与 follow 组合。空成功回执可接受，非空必须是有界 JSON 对象。

## 代码调用参数与文件配置的边界

下表记录代码入口，不能作为 docs/usage/configuration 的参数清单；函数参数写入功能参考，公开响应写入数据参考。Capacitor 的实际 capacitor.config.ts、CLI 的 hai.json 和 Datapipe 被 _ai.yml.knowledge 消费的字段仍属于对应真实文件。

这些包没有统一的 `HAI_<包名>_*` 初始化约定。只有下面列出的显式入口才会读取环境变量，不能把任意函数选项添加到 `.env` 后声称已生效。

| 包 | 配置和消费边界 | 文档 |
| --- | --- | --- |
| api-client | [ApiClientConfig](../../../packages/api-client/src/api-client-types.ts) 由 [客户端工厂](../../../packages/api-client/src/api-client-factory.ts)和[HTTP 装配](../../../packages/api-client/src/api-client-link.ts) 消费；baseUrl、headers、fetch、超时、认证存储与加密适配器通过参数注入。PUBLIC_API_BASE 等属于应用读取入口。浏览器默认 httpOnly Cookie，不持久化敏感 Token 到 Web Storage | [README](../../../packages/api-client/README.md)、[skill](../../../packages/cli/templates/skills/hai-api-client/reference.md) |
| api-contract | 只有领域输入/输出 Schema 和 contract 工厂，没有连接配置或生命周期；其验证不代表鉴权、资源所有权或 Provider 已执行 | [README](../../../packages/api-contract/README.md)、[存储限制](../../../packages/storage/README.md#存储输入约束与跨端能力) |
| capacitor | [公开类型](../../../packages/capacitor/src/capacitor-types.ts) 与 [init](../../../packages/capacitor/src/capacitor-main.ts) 驱动原生能力；Push 的取消/超时/清理和安全 TokenStorage 按实际插件契约使用。CAPACITOR_SERVER_URL 是示例原生构建入口，不是服务端框架配置 | [README](../../../packages/capacitor/README.md)、[skill](../../../packages/cli/templates/skills/hai-capacitor/reference.md) |
| cli | [ModuleConfigs / FeatureId](../../../packages/cli/src/cli-types.ts) 由命令及 [配置生成器](../../../packages/cli/src/commands/cli-config-templates.ts) 消费；语言优先级 HAI_CORE_DEFAULTLOCALE → LC_ALL → LC_MESSAGES → LANG。命令与服务端配置不是同一生命周期 | [README](../../../packages/cli/README.md)、[应用创建 skill](../../../packages/cli/templates/skills/hai-app-create/development.md) |
| crypto | 纯运算、transport 工厂和共享 key registry 通过 [公开类型](../../../packages/crypto/src/crypto-types.ts) 与 [transport 类型](../../../packages/crypto/src/transport/crypto-transport-types.ts) 接收参数；没有 `_crypto.yml`，crypto.init 无文件配置；算法/传输/registry 参数写入功能参考，registry 统一使用 @h-ai/cache，TTL 默认 3600 秒且上限 86400，共享分钟登记/请求配额默认 10000/100000。transport 的 maxPlaintextBytes 默认 1 MiB、范围 1 KiB～64 MiB；serv/kit 的正式配置转发到服务端，握手同步客户端，crypto.transport.resolveBodyLimits 推导密文及代理预算，安全预算独立。服务端 keyring 由适配层显式读取 HAI_CRYPTO_TRANSPORT_SERVERKEYRING，绝不能下发给浏览器 | [README](../../../packages/crypto/README.md)、[skill](../../../packages/cli/templates/skills/hai-crypto/reference.md) |
| datapipe | [CleanOptionsSchema / ChunkOptionsSchema](../../../packages/datapipe/src/datapipe-config.ts) 在每次 clean/chunk 调用解析；独立 chunk 默认 overlap=0，AI Knowledge 父配置默认 overlap=200，不能把复用子 Schema 的默认值错写为消费者默认值 | [README](../../../packages/datapipe/README.md)、[skill](../../../packages/cli/templates/skills/hai-datapipe/reference.md) |
| tools | [tools.define 和 tools.createRegistry](../../../packages/tools/src/tools-main.ts) 接收工具定义和注册参数。Node 宿主通过 [tools.createArtifactTools](../../../packages/tools/src/tools-node-main.ts) 传入文件读写与授权回调 | [配置说明](../../../docs/usage/configuration/tools.md)、[使用参考](../../../packages/cli/templates/skills/hai-tools/reference.md) |
| tools-runner | 宿主向 [toolsRunner.createService](../../../packages/tools-runner/src/tools-runner-service-functions.ts) 传入已初始化的 Runner 和授权策略，通过 [toolsRunner.createJobTools](../../../packages/tools-runner/src/tools-runner-job-functions.ts) 绑定容器环境。节点容量和保留期由 Runner 配置 | [配置说明](../../../docs/usage/configuration/tools-runner.md)、[服务接入](../../../packages/cli/templates/skills/hai-tools/server-guide.md) |
| ui | Svelte props、store 工厂和主题/语言 API 通过调用参数配置；supportedLocales 属于 locale store 或应用翻译工程，不能写进 Core YAML 期待自动注册翻译。上传组件只负责交互，服务端校验不由 props 替代 | [README](../../../packages/ui/README.md)、[开发 skill](../hai-ui/SKILL.md)、[应用 skill](../../../packages/cli/templates/skills/hai-ui/reference.md) |

## 配置消费边界

- 删除没有运行时消费的 Core `debug`、`id` 以及示例 `_core.yml` 中的 `features` / `supportedLocales`。日志使用真实 `logging.level`，ID 前缀与长度使用每次 `core.id` 调用参数，业务开关放应用自己的 Schema；Core Schema 对未知字段明确失败。
- Logger 导入不修改 `LANG` / `LC_ALL` / `PYTHONIOENCODING`。Windows TTY 编码处理不能覆盖用户选择的消息语言或子进程协议。
- MySQL 与 PostgreSQL 的 pool 字段和范围分别定义；URL 优先级、获取连接期限及不支持的字段以实际驱动消费为准。不能用同名通用 pool 对象推断两个驱动都支持 `min` 或 `idleTimeout`。
- Redis Cluster 的主节点密码与配置拓扑分别处理；缓存 SET 的应用/未应用结果、互斥期限和单位不再用成功的 void 混淆。cache 期限以所用选项的秒/毫秒为准，不能跨选项套单位。
- 存储签名只支持 S3；公开 HTTP 入参不包含尚未消费的 `contentLength`。Node 流/checksum 选项不是上传签名能力；具体映射见[存储矩阵](../../../packages/storage/README.md#存储输入约束与跨端能力)。
- RelDB 操作日志不记录 SQL 原文、参数值、DDL 默认值或驱动原始错误。`maxLength` 限制安全数量摘要，0 表示省略摘要，不能描述为“截断后记录原 SQL/参数”。
- kit 限流内存限制同时识别 NODE_ENV 与 HAI_CORE_ENV 的 production。kit/serv 认证 Cookie 默认 Secure 同样识别两者，但不受 HAI_E2E/HAI_E2E_MOCK 放宽；serv 的显式 secure 参数仍优先。
- 生产共享后端、未知外部效果、租约/CAS 的最终提交与重试边界见[共享状态能力表](../../instructions/distributed-state.md)。获得数据库连接、写入缓存或拿到锁都不能替代这些保证。

三语 README 对应相同公开 API；本表集中记录源码消费链，不复制每个模块的完整用法。公开配置修改时必须同时更新实现、应用/CLI 模板、生成目录与环境示例、README、开发 skill、应用 skill 和 LLMS；静态生成检查与真实行为验证分别报告。
