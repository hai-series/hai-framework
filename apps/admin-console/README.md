# hai Admin Console

## 简介

一个可运行的 SvelteKit 管理后台示例，包含用户、角色、权限、审计和个人设置。也可以在组件展览和模块演示中试用框架能力。

管理台首次打开时使用浅色“液态玻璃”（`liquid-glass`）主题。可以从顶栏主题选择器或“系统设置 → 外观”切换主题，例如选择采用暖绿色背景和深色文字的“护眼”（`eye-care`）。浏览器会在刷新时恢复已保存的主题。

## 核心功能清单

- 一级菜单使用 `WorkspaceSidebar`，点击进入首个有权访问的子页。`WorkspaceNavigation` 按授权后页面、分组结构和可用宽度决定二级导航。组件库和个人中心固定纵向，便于浏览目录和角色。窄屏共用一个抽屉。参见[设计规范](../../docs/usage/design/README.md)与[接入代码](../../docs/usage/function/ui.md#workspace-navigation)。
- 从“个人中心”选择“个人资料”或“修改密码”。同一页面切换时保留未提交的输入，两个表单分别提交。头像菜单仍可直达个人资料。
- 从“身份与访问”进入用户、角色或权限管理。系统管理仅列出当前账号可用的页面。

### 后台能力

- 管理用户时，资料、角色和可选的新密码同时保存。初始账号只在对应角色存在时创建，已有同名账号不会自动获得新权限。
- 管理用户时仅提交相对打开表单时有变化的字段。新建用户必须填写邮箱，编辑时可留空。`PUT /api/iam/users/[id]` 省略 `email` 保留绑定，传空字符串解除绑定。删除用户会在同一事务内删除该账号的 API Key。
- 个人资料支持 JPG、PNG、WebP、GIF 头像，最大 2 MB。上传成功即绑定账号。JPEG 使用 `.jpg` 存储键，其他格式分别使用 `.png`、`.webp` 和 `.gif`。保存失败时先回查引用，读取失败则保留文件待核实。

- 🎨 **现代化 UI** — Svelte 5 Runes + TailwindCSS v4 + DaisyUI，主题切换
- 🔒 **API 传输加密** — 浏览器与 `/api/*` 默认通过 `@h-ai/crypto` 做密钥协商与请求/响应加解密
- 🔐 **完整认证流** — 登录 / 注册 / 忘记密码 / 重置密码，均基于 @h-ai/ui 场景组件
- 👥 **IAM 管理** — 用户、角色、权限 CRUD，操作审计日志；用户可按角色、账号状态和认证来源组合筛选，分页总数按匹配的用户计算
- 💬 **问题反馈** — 从顶栏提交和查看自身反馈，业务操作员可回复、请求补充及标记状态
- 🧩 **UI Gallery** — @h-ai/ui 组件的交互式展览（4 分类标签页）
- 校验错误演示由“显示校验提示”按钮触发，可清除并恢复；页面初始不推送预设错误，未配置加密示例按需打开。
- 🔧 **模块演示** — Core、DB、Cache、Storage、AI（含多厂商文生图）、Crypto 交互式示例
- 🌍 **国际化** — Paraglide 集成，中英日文消息，中英日文实时切换
- 📱 **响应式布局** — Sidebar + TopBar 自适应，移动端友好
- 🧩 **组件自动导入** — 页面中使用 @h-ai/ui 组件无需显式 import

### 页面入口

- 🔐 登录：用户名密码登录（`/auth/login`）
- 📝 注册：新用户注册（`/auth/register`）
- 🔑 忘记密码：邮箱验证找回密码（`/auth/forgot-password`）
- 🔄 重置密码：Token 验证重置密码（`/auth/reset-password`）
- 🏠 仪表盘（`/admin`）按权限显示用户启用率、角色和权限数、最近活动及近七天的操作分布。点击已启用人数可直接查看激活账号。快捷入口可进入模块示例、组件库、个人资料及有权访问的设置页。
- 配置管理员在 `/admin/credentials` 创建、授权和轮换服务凭证，在 `/admin/providers` 设置 LDAP、OAuth2 和 OIDC。先在私有环境注入 [服务端密钥环](../../docs/usage/configuration/credential.md)。数据库覆盖下次读取生效，移除后恢复文件配置。编辑提供方或打开凭证版本详情可查看最近更新时间和更新人。纯文件配置没有数据库操作记录。
- 👥 用户管理（`/admin/iam/users`）支持用户 CRUD 和角色分配。在「展开筛选」中选择「认证来源」并点击「查询」。按绑定显示 LDAP、OAuth2 或两者，无外部绑定显示为本地。列表显示已应用的筛选和匹配总数，移除单项会回到第一页并保留其他条件与排序。
  使用全部、激活、休眠或注销快捷筛选可回到第一页，并保留已提交的搜索、角色、认证来源、排序和每页条数。窄屏默认显示名片，目录右侧可随时切换完整表格。两个视图共用详情、编辑权限和删除确认。
  宽屏列表不额外嵌套卡片。新建和搜索位于左侧，查询、重置和筛选位于右侧。短列表的分页跟随最后一行。新建与编辑时，长表单只滚动正文。
  新建用户的用户名允许 3–20 位英文字母、数字或下划线。密码框显示当前 IAM 公开策略。失焦和提交时逐项校验，编辑时密码留空保留原值。临时账号需填写到期时间。登录时账号不存在、密码错误和账号停用显示相同提示。
  同一筛选也适用于 `GET /api/iam/users?authSource=ldap`。传 `local` 查询未绑定账号，省略参数查询全部。每条结果的 `authSources` 数组列出当前认证来源。
- 🎭 角色管理（`/admin/iam/roles`）支持角色 CRUD 和权限绑定。在详情中可按资源、名称或代码查找已分配权限，有用户读取权限时可查看该角色的成员。
- 🛡️ 权限管理（`/admin/iam/permissions`）区分匹配总数与本页统计。资源和操作卡可展开查看当前页的数量分布，未设置的值单列统计。用户和权限详情都展示全部关联角色，有角色读取权限时可按名称进入角色列表。
- 📋 审计日志（`/admin/logs`）可查看近七天统计，按时间顺序阅读本页或勾选的日志。在阅读视图中筛选不改变列表查询，翻页或重新查询会清空选择。
- 🧩 UI Gallery：组件交互式展示（4 标签页）（`/admin/ui-gallery`）
- 🔧 模块演示：Core / DB / Cache / Storage / AI（LLM、Audio、Image）/ Crypto 演示（`/admin/modules`）
- 💬 问题反馈：顶栏提交和查看本人反馈，首帖可带截图、日志、操作回放和短录屏，处理列表位于 `/admin/feedback`。
- ⚙️ 设置：业务公告、主题切换、语言切换（`/admin/settings`）

#### 角色与演示行为

角色使用独立 code，改名不改变标识。角色资料与权限集合在同一事务保存；权限列表传空数组会清空，省略则保持原值。

| 示例角色            | 职责                                              |
| ------------------- | ------------------------------------------------- |
| `admin`             | 系统账号、角色、权限与模块管理                    |
| `audit_admin`       | 审计查询、分类筛选、排序、最近 7 天统计和手动备份 |
| `config_admin`      | 基础业务配置，目前为公开业务公告                  |
| `business_operator` | 查看反馈、回复、请求补充和更新处理状态            |
| `user`              | 个人自助与提交本人反馈                            |

职责在 `src/lib/server/security-roles.ts` 中配置。系统管理员可创建、更新、重置密码和删除各类普通职责账号，因此账号管理权也能取得这些普通账号的身份；职责拆分不代表系统管理员与这些账号的凭据隔离。管理路由禁止授予 IAM `superAdminRole`，也禁止修改、重置密码或删除已拥有该超级角色的恢复账号。角色权限编辑和代发 API Key 仍受操作者自身权限范围限制，不能借此扩大委托权限。这些角色是应用示例，可按项目需求调整，不是框架 IAM 的固定角色模型。

创建自定义权限定义不会自动授予该权限；角色授权仍限制在管理员当前可授予范围。未分配的自定义定义可以清理，其他职责角色正在使用的权限定义受保护。

首次启动可分别注入 `HAI_AUDIT_ADMIN_PASSWORD`、`HAI_CONFIG_ADMIN_PASSWORD`、`HAI_BUSINESS_OPERATOR_PASSWORD` 创建对应同名账号。没有配置的账号不会创建；已有账号不会改密或重新分配角色。请为每个职责使用独立密码。

角色列表通过 `iam.authz.getRoleUserCounts(roleIds)` 一次聚合当前页角色的真实成员数，返回 `HaiResult<Map<string, number>>`。无关联为 0；查询失败显示加载错误，不生成零统计。

管理端在线加密演示直接调用 Crypto SM3/SM4 API，SM4 使用随机临时密钥和 IV，并在显示成功前解密校验；密钥不保存。输入改变即清空旧结果，禁止用随机摘要或 Base64 伪装算法结果。

## 默认问题反馈

`config/_feedback.yml` 提供应用 ID。Feedback 将反馈、对话与附件写入应用的关系数据库。普通用户拥有 `feedback:create` 时可从顶栏提交。在「我的反馈」中查看回复、补充请求和状态，也可附上图片或其他文件继续回复。

`business_operator` 角色有 `feedback:read` 和 `feedback:process`，可在 `/admin/feedback` 筛选同范围的反馈、回复或要求补充，并标记状态。应用通过已验证会话确定身份和业务范围。 [两账号验收流程](../../docs/usage/operations/feedback.md)

## 使用入门

加密登录或管理操作失败时，展开提示中的排查信息。复制 `traceId` 检索服务端日志和审计记录，按 `requestId` 核对单次请求。 [分布式追踪配置与验证](../../docs/usage/operations/tracing.md)

### 新手引导与帮助中心

登录后首次显示简短邀请，可开始、稍后或不再提醒。顶栏帮助按钮可搜索使用说明，随时重看后台导览或进入个人资料页进行操作导览。引导不会自动提交表单；完成状态通过 Cookie 按当前用户和引导版本保存。

内容定义在 `src/lib/guide/admin-guide.ts`，中英日文文案在应用 messages；为目标元素添加 data-guide 属性即可扩展步骤。交互、主题适配和安全 Markdown 渲染由 `@h-ai/ui/guide` 提供，根后台布局负责装配已有导航和 locale。浏览器用例覆盖首次完成、刷新、帮助搜索、跳转重看和手机暗色主题。

### 🚀 快速开始

#### 前置要求

- Node.js 22.23.4+ / 24.22.1+ / 26.12.1+
- pnpm ≥ 12.31.0

#### 安装与启动

传输加密默认启用，开发和测试从 `.env.dev`、`.env.test` 读取示例密钥环。生产通过服务端私有环境或 Secret Manager 注入独立的 `HAI_CRYPTO_TRANSPORT_SERVERKEYRING`，结构为 `{activeKeyId,keys:{id:{publicKey,privateKey}}}`。各生产实例使用同一个密钥环和共享 Redis 登记客户端公钥，客户端可在实例间继续使用已建立的加密会话。 [Crypto 传输说明](../../packages/crypto/README.md)

```bash
# 在 hai-framework monorepo 根目录
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter=admin-console^...

# 按 .env.example 的字段说明，在 .env.local 中仅填写需要覆盖的私有值

# 启动开发服务器
pnpm --filter admin-console dev
```

在浏览器打开终端显示的本地地址。

首次启动且用户表为空时，只有配置 `HAI_ADMIN_DEFAULT_PASSWORD` 才会自动创建管理员：

| 项目   | 值                                |
| ------ | --------------------------------- |
| 用户名 | `admin`                           |
| 密码   | 来自 `HAI_ADMIN_DEFAULT_PASSWORD` |

请通过本地 `.env.local` 或密钥管理注入强密码；启动日志只显示用户名与密码来源，不输出明文密码。

#### 构建

```bash
pnpm --filter admin-console build
pnpm --filter admin-console preview --mode test
```

本地预览加载 `.env.test`。部署运行使用实际生产环境配置。

### ⚙️ 配置

登录、首次改密、个人改密与敏感操作确认共用 `ui.authErrorMessage`：凭据错误统一提示，当前密码复用与复杂度不足分别说明，未知异常不显示原文并保留追踪编号。密码按原始字符串校验，改密失败保留会话，成功后重新登录。

安全增强在 `_iam.yml` 中按业务选择：账号生命周期与临时到期、闲置账号扫描、密码长度/字符类别/期限、轻量 ALTCHA 挑战、失败计数窗口与锁定、独立初始凭据邀请、首次改密、用途绑定再认证、登录时段/IP，以及闲置/绝对会话期限、并发上限和重复登录策略。增强项可关闭；密码校验、拒绝访问和会话撤销在服务端执行。启用邀请后可从用户管理发送一次性设置密码通知，通知结果未知时先检查已创建账号，避免重复创建。

敏感操作清单与 `reauthentication.operations` 对应，例如 `iam.users.create`、`iam.users.update`、`iam.users.delete`、`iam.users.invite`、`iam.roles.create`、`iam.roles.update`、`iam.roles.delete`、`iam.permissions.create`、`iam.permissions.delete`、`iam.apiKeys.create`、`iam.apiKeys.delete`、`iam.profile.update`、`iam.profile.avatar`、`business.settings.update`、`audit.backup`。界面按需弹出再认证框；凭据短期、单次且绑定当前会话与操作，不持久保存。

头像上传和绑定在同一个请求内完成。如果启用了相应的再认证，客户端为 `iam.profile.update` 和 `iam.profile.avatar` 分别申请单次凭据。提交失败后可重新选择文件，服务端会为本次上传生成独立地址。

旧客户端应从 `PUT /api/auth/profile` 的请求体中移除 `avatar`。包含该字段的请求会整笔拒绝，其他资料也不会写入。更换头像请用 `POST /api/auth/profile/avatar` 提交 `multipart/form-data` 的 `file` 字段。

自助换图会在文件上传后重新核验本人会话。换图或删除账号成功后，管理台只删除该账号在本站或所配置存储中托管的原头像。删除失败会重试一次，仍失败时记录警告，需核实剩余文件。

`session.endOnPageHide` 默认关闭；启用后浏览器离开页面时尝试撤销当前会话，包含整页刷新与导航，BFCache 暂存除外。页面关闭通知只能最佳努力，需结合服务端闲置与绝对期限。显式退出始终请求服务端撤销。

`_audit.yml` 控制采集、隐私脱敏、保留保护、备份与轻量告警。审计管理员可取得私有 JSONL 备份的 key、记录数和 SHA-256 回执，失败重试复用编号；`hai-private/audit-backups/` 不提供公开下载。自动任务复用 Scheduler，告警复用 Reach。归档不是数据库原子快照；严格时间点恢复须暂停写入/清理或使用数据库备份，并在独立环境核验、恢复。保留保护启用时清理不能突破最小保留时间；部署者仍须保护数据库和私有存储权限。

本目录 `.env.example` 完整说明字段用途、枚举和范围；`.env` 为公共基础，`.env.dev` / `.env.test` / `.env.prod` 为公共环境覆盖，均提交 Git。`.env.local` 保存本机私有覆盖，不提交。统一优先级为进程 > `.env.<mode>.local` > `.env.local` > `.env.<mode>` > `.env` > YAML。同源父 JSON 为基础、细项覆盖；高来源整段替换清掉低来源细项。模式私有文件不提交 Git。使用 `dev:test` / `dev:prod` 或 Node `start:test` / `start:prod` 切换，详见 [配置与环境变量](../../docs/usage/configuration/runtime.md)。

#### 环境变量

公共基础及环境文件已提交；将以下私有配置写入 `.env.local`，其他可选字段按 `.env.example` 启用：

```dotenv
# 用户表为空时创建 admin；仅在本机或目标部署环境注入。
HAI_ADMIN_DEFAULT_PASSWORD=<change-me-to-a-strong-local-password>
```

完整列表见 `.env.example`。

#### YAML 配置文件

- `config/_core.yml`：应用名称、版本、locale、功能开关
- `config/_db.yml`：数据库连接（SQLite / PostgreSQL / MySQL）
- `config/_cache.yml`：缓存类型与连接参数（memory / redis）
- `config/_iam.yml` 用于认证策略、密码策略、JWT、RBAC 和种子数据。
- `config/_credential.yml` 管理服务端凭证的写入密钥编号及密钥环。`GET /api/credentials` 需要 `credential:read`，支持[分页和组合筛选](../../docs/usage/function/credential.md#list)。管理台在 URL 中保留查询条件，返回的 `data.items` 附带提供方引用。
- [凭证管理 → 加密密钥](../../docs/usage/function/credential.md#console-keys) 通过 `GET /api/credentials/keys` 显示各编号的全库引用。`credential:read` 和独立的 `credential:reencrypt` 权限允许在 `POST /api/credentials/reencrypt` 预览、确认和续批。需要再次验证密码时，在 `_iam.yml` 启用再鉴别并将 `credential.reencrypt` 加入 `reauthentication.operations`。每批最多 100 个版本，离开页面后要重新预览剩余量。先[切换所有写入节点](../../docs/usage/configuration/credential.md#key-rotation)，清零后检查副本和备份，再移除旧密钥。
- `config/_kit.yml`：可信代理、访问规则、固定窗口限流和同源传输加密
- `config/_storage.yml`：存储类型及参数（local / S3）

每个 YAML 叶子项都可由
`HAI_<配置名>_<YAML 路径>` 环境变量覆盖，且环境变量优先于 YAML 值。
例如 `_db.yml` 的 `database` 对应 `HAI_DB_DATABASE`，`_ai.yml` 的
`llm.apiKey` 对应 `HAI_AI_LLM_APIKEY`。camelCase key 不拆词。
`config/_kit.yml` 在服务启动时加载环境引用并校验。默认密钥交换端点为 `POST /api/v1/_hai/key-exchange`。若通过 `HAI_KIT_TRANSPORT_KEYEXCHANGEPATH` 修改位置，填入从站点根开始的完整路径并同步网关路由。SSR 将公开的传输配置交给浏览器，修改运行时路径后重启服务即可。 [Kit 传输配置](../../docs/usage/configuration/kit.md#transport)

`http.trustedProxies` 指定可信代理，`http.access` 设置访问规则。`http.rateLimit` 默认允许每个可信客户端 IP 在 60 秒内发起 100 次请求，可用 `HAI_KIT_HTTP_RATELIMIT_MAXREQUESTS` 修改次数，或设置 `HAI_KIT_HTTP_RATELIMIT=false` 关闭。超限时查看 HTTP 429 和 `Retry-After`。 [Kit 限流配置](../../docs/usage/configuration/kit.md#rate-limit-config-example)

#### 认证页面

首次引导使用占位邮箱 `admin@example.invalid`。个人资料和角色编辑只提交改动的字段。清空显示名称后保存会移除原值。更换或清空邮箱、手机号后需重新登录。上传头像会保留尚未保存的资料草稿。

资料保存使用 IAM 提交结果和已校验的会话角色。页面刷新失败时保留保存结果。账号查询故障按原错误状态返回，注册冲突可按 `error.ext.field` 定位用户名、邮箱或手机号。

协议支持配置中的 userAgreementMarkdown/privacyPolicyMarkdown 正文及 URL；同主题优先 Markdown，由安全渲染器在弹窗显示。

服务端用 `config/_iam.yml` 管理登录方式、注册、重置、协议和品牌。布局通过 `iam.getPublicConfig()` 读取合并后的公开配置，交给 `AuthPanel`。多节点部署共享数据库和 Redis。

登录与注册页统一使用 `AuthPanel`，`ui` 可配置布局、标题、副标题、品牌、Logo 和配图。个人资料使用限宽布局与上下标签；用户名和邮箱规则通过 `UserProfile.fieldConstraints` 在失焦时显示，CRUD 新建/编辑也复用 UI 的失焦校验与错误修正。

[完整配置与安全约束](../../packages/iam/README.md)

- 在 `externalProviders` 配置 [LDAP 和 OAuth2](../../docs/usage/configuration/iam.md#example-ldap)，通过 `credentialRef` 引用已授权的服务凭证。默认 LDAP 客户端需在服务端安装 `ldapts`，也可注入 `ldapClientFactory`。
- 邮件和短信可使用 [Reach 标准模板或自定义发送回调](../../docs/usage/function/iam.md#使用可选-reach-自动发送)。自定义回调按 `context.idempotencyKey` 持久化去重，投递失败时拒绝 Promise。超时后先核对投递结果。

### 🌍 国际化 (i18n)

本应用使用 [Paraglide](https://inlang.com/m/gerre34r/library-inlang-paraglideJs) 实现国际化。

- **翻译文件**：`messages/zh-CN.json`、`messages/en-US.json` 和 `messages/ja-JP.json`，包含 中英日文消息
- **编译命令**：`pnpm paraglide:compile` （编译后输出到 `src/lib/paraglide/`）
- **运行时切换**：Settings 页面可实时切换语言
- **服务端中间件**：`hooks.server.ts` 中的 `i18nHandle` 自动检测请求语言（跳过 `/api/*`）

添加新翻译：在 `messages/zh-CN.json`、`messages/en-US.json`、`messages/ja-JP.json` 中同时添加对应 key 即可。

### 🧩 @h-ai/ui 组件自动导入

`vite.config.ts` 的 `sveltekit({...})` 中启用了 `@h-ai/ui/auto-import` 预处理器：

- 所有 `.svelte` 文件中使用 @h-ai/ui 组件标签时，自动注入 import 语句
- 无需手动编写 `import { Button } from '@h-ai/ui'`

### 🔧 扩展指南

#### 添加新页面

1. 在 `src/routes/admin/` 下创建目录和 `+page.svelte`
2. 页面可直接使用 @h-ai/ui 组件（自动导入）
3. 如需服务端数据，添加 `+page.server.ts` 配合 load 函数
4. 在 `src/routes/admin/+layout.svelte` 的 `allMenuItems` 中声明一级分组、子页、权限与三语标题。核对直达链接、首个有权访问的页面和手机抽屉。
5. 在 `messages/` 下的中英日三个语言文件中添加相关翻译 key

#### 添加新 API 端点

1. 在 `src/routes/api/` 下创建 `+server.ts`
2. 使用 @h-ai/kit 的 response helper 返回标准格式
3. 如需认证保护，路由会自动走 `hooks.server.ts` 中的 guard 逻辑（`/api/auth/*` 和 `/api/public/*` 除外）
4. 浏览器侧调用优先统一走 `#lib/utils/api.ts` 导出的 `apiFetch()`，以自动获得 CSRF + transport 加密
5. 若端点必须支持浏览器原生明文请求（如 `multipart/form-data` 上传、`<img src>` 公开文件、外部探活），需同步加入 `config/_kit.yml` 的 `transport.excludePaths`

#### 服务端错误处理

管理端数据读取在 HTTP 应用边界保留失败：查询异常返回 503 和可刷新错误页，分页任一页或权限关联失败均中止加载，禁止回退为空列表、零统计或空权限。未知权限代码返回 400，权限读取失败时不得继续写入。底层模块仍使用 HaiResult。

#### 添加新业务服务

1. 在 `src/lib/server/services/` 下创建服务文件
2. 在 `src/lib/server/services/index.ts` 中聚合导出

#### 表单布局

新增/编辑复用 `@h-ai/ui` 的 Form/FormLayout/FormField：可选一列或双列、标签独立成行或与控件同行，多行文本与多选自动跨列，窄容器自动收为一列。CRUD 使用 `form` 配置，字段可用 `colSpan` 覆盖。错误显示在字段附近并随 UI 语言更新。UI Gallery 的表单示例可切换四种布局；IAM 用户采用双列同行标签，角色采用双列顶部标签，个人资料与密码表单复用相同参数。

新建权限时资源和操作必填，权限名称留空时在提交阶段按 `resource:action` 生成；表单不会提前用名称必填校验阻止生成流程。

### 镜像构建与部署

在本应用目录执行，镜像定义为 `images/web.Dockerfile`，`hai.json` 的 `build.images` 指定文件与仓库根构建上下文。Web 运行配置位于 `images/web/`（如有）。容器角色为 web，项目身份来自本目录的 package.json.name；应用版本来自本目录的 `package.json.version`。

```sh
pnpm build:images                         # 只构建镜像并导出 tar
pnpm run deploy --env prod --build        # 构建、打包、上传、启动并检查访问
pnpm run deploy --env prod --build --bundle-only --output release-prod.tar
```

先准备 `.env.prod` 与项目根 `hai.json` 的 `deploy`；首次向导以说明文字收集服务器连接信息并保存到 `.env.local`。完整离线包包含应用和自建中间件镜像，目标 Linux 需预装容器引擎、Compose 与脚本要求的工具。把本次 `.hai/deploy/<环境>/bundle-*/` 整个目录复制到操作机（tar、配置和脚本均在其中），Windows 执行 `deploy.ps1`，Linux/macOS 执行 `deploy.sh`；完全隔离的服务器复制整个交付目录后执行 `sh deploy-local.sh`，自动解包并部署。

已有成功安装时，可用 `--services web` 只更新本应用；多个镜像的工程按服务名选择。局部发布保留其他容器和持久化卷，不执行整个项目 `down`，失败保留诊断并尝试恢复旧容器。相同版本允许重建，每次以独立构建 ID 区分内容。`images/dependencies/` 为忽略 Git 的依赖输入，配合引擎缓存和分层减少重复下载。

完整参数、缓存、版本与恢复说明见[构建指南](../../docs/usage/getting-started/build.md)。移动端和桌面端的原生安装包仍需在对应系统另行构建；容器部署交付的是 Web 页面。

### 🧪 开发命令

```bash
pnpm dev              # 启动开发服务器
pnpm build            # 构建生产版本
pnpm preview --mode test # 本地预览构建结果
pnpm check            # Svelte + TypeScript 类型检查
pnpm lint             # ESLint 代码检查
pnpm test             # 运行单元测试（Vitest）
pnpm test:e2e         # 运行 E2E 测试（Playwright）
pnpm paraglide:compile # 编译 i18n 翻译文件
```

### 🛠️ 技术栈

- **前端框架**：SvelteKit 2 + Svelte 5 (Runes)
- **样式**：TailwindCSS v4 + DaisyUI
- **语言**：TypeScript 6 / 7
- **构建工具**：Vite 6
- **i18n**：Paraglide
- **包管理**：pnpm

## 界面设计与交互示例

`/admin/ui-gallery/compounds` 的列表状态示例展示加载、空态、错误恢复、筛选、排序、分页与键盘操作。页面沿 [共享设计约定](../../.agents/instructions/ui-design.md) 和 hai-ui-design → hai-ui → hai-ui-review 工作流维护；浏览器测试覆盖实际渲染与交互，外部服务和原生平台另行验收。

`/admin/ui-gallery/scenes` 的 `CodeWorkspace` 示例展示异步目录、多标签和跨文件内容搜索。搜索 `confidential preview` 可打开尚未展开的文件并定位匹配内容。选中代码可标记选区，右击「检查此位置」可在右栏核对行列、视口坐标和原选区。打开 README.md 后点击「查看文档」，在新行输入 `/date` 插入日期，输入 `/h3` 可选三级标题。`/图片` 保留网络图片地址并显示替代文字。切换标签后仍可查看本地草稿。示例不写入文件。工作区用一个 `size="sm"` 调整操作、表格和小地图尺寸。

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                                        | 本应用相关能力                 |
| ----------------------------------------------------------- | ------------------------------ |
| [@h-ai/ai](../../packages/ai/README.md)                     | 模型、记忆与工具流程           |
| [@h-ai/api-client](../../packages/api-client/README.md)     | 类型安全的客户端调用           |
| [@h-ai/api-contract](../../packages/api-contract/README.md) | 共享接口与输入输出定义         |
| [@h-ai/audit](../../packages/audit/README.md)               | 审计事件与查询                 |
| [@h-ai/cache](../../packages/cache/README.md)               | 共享缓存与会话状态             |
| [@h-ai/core](../../packages/core/README.md)                 | 配置、日志、结果与国际化       |
| [@h-ai/crypto](../../packages/crypto/README.md)             | 认证加密传输和密码能力         |
| [@h-ai/datapipe](../../packages/datapipe/README.md)         | 文本清洗、分块与管线           |
| [@h-ai/feedback](../../packages/feedback/README.md)         | 反馈、对话和附件               |
| [@h-ai/credential](../../packages/credential/README.md)     | 服务凭证、授权与轮换           |
| [@h-ai/iam](../../packages/iam/README.md)                   | 身份、会话与权限               |
| [@h-ai/kit](../../packages/kit/README.md)                   | SvelteKit 路由、请求与页面集成 |
| [@h-ai/reach](../../packages/reach/README.md)               | 邮件、短信与通知               |
| [@h-ai/reldb](../../packages/reldb/README.md)               | 关系型数据库与事务             |
| [@h-ai/scheduler](../../packages/scheduler/README.md)       | 定时任务与执行恢复             |
| [@h-ai/storage](../../packages/storage/README.md)           | 私有文件与对象存储             |
| [@h-ai/ui](../../packages/ui/README.md)                     | 页面、表单和交互组件           |
| [@h-ai/vecdb](../../packages/vecdb/README.md)               | 向量集合与检索                 |

## 开发测试

运行 `pnpm --filter admin-console test:e2e` 验证界面。主配置读取实际 `.env.test`，包括其中的开发测试密钥环；不会自动生成替代密钥。普通认证和安全策略场景位于 [e2e/](e2e/README.md)，只在测试期间切换 `.env.test`，退出后恢复。登录用例读取实际配置中的初始密码。

仓库根目录 `pnpm test:startup` 单独执行全部示例应用的真实 `pnpm dev`，不注入应用配置。开发密钥环保存在可提交的 `.env.dev`，生产使用独立私有密钥。固定测试端口被其它进程占用时先释放端口，不复用未知开发服务器。

```sh
pnpm --filter admin-console typecheck
pnpm --filter admin-console lint
pnpm --filter admin-console build
pnpm --filter admin-console test
```

## 许可证

Apache-2.0
