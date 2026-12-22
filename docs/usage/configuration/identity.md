# 登录、密码、会话与权限策略

[简体中文](identity.md) · [English](identity.en.md) · [日本語](identity.ja.md)

[登录方式、注册与协议](#sign-in) · [密码复杂度、初始密码与复用](#password) · [会话有效期与终端配额](#session-limits) · [锁定、验证码与登录来源](#windows) · [权限、二次认证与 API Key](#authorization) · [账号生命周期与管理](#accounts) · [登录页外观](#appearance)

[配置手册](README.md) · [认证页面和账号操作](../development/authentication.md)

认证配置同时影响服务端判断和用户看到的步骤。先初始化 RelDB 和 Cache，再初始化 IAM。浏览器只接收 `await iam.getPublicConfig()` 的成功结果，不能下发完整服务端配置；同步 `iam.publicConfig` 是文件快照，不能代替数据库合并后的实际策略。

把需要的示例合并到 `config/_iam.yml`。例如，只调整登录方式时只修改 `login`。服务重启后会读取新设置，旧会话和旧账号是否受影响要按具体策略确认。[IAM 字段和默认值](iam.md#配置清单) · [登录页能收到的配置](../data/api-contract.md#public-settings)

<a id="sign-in"></a>

## 登录方式、注册与协议

企业应用可关闭公开注册；需要先人工激活时，设置 `register.defaultAccountStatus: dormant`。OTP 登录还需应用提供发送回调或接入 Reach。协议 Markdown 与 URL 由应用维护并选择展示位置。

```yaml schema=@h-ai/iam:IamConfigSchema
login: { password: true, otp: false, ldap: false, apikey: false }
register: { enabled: false, defaultAccountStatus: active }
agreements:
  showOnRegister: true
  showOnLogin: true
  userAgreementUrl: https://app.example.invalid/terms
  privacyPolicyUrl: https://app.example.invalid/privacy
```

用未登录账号打开登录页，确认只有配置的登录方式和协议入口；直接调用被关闭的注册/登录方式也应被服务端拒绝。本例不代替 OTP/LDAP 实际连通验收。

只使用密码与权限管理时，不需要初始化 Reach。需要验证码或密码重置时，应用在调用 `iam.init()` 时提供发送函数。也可以先用 `reach.init()` 连接邮件或短信渠道，再由发送函数调用 Reach。发送函数和模板的用法见 [IAM 通知接入](../function/iam.md#使用可选-reach-自动发送)。Console 日志不代表用户已收到验证码。

### 使用组织目录登录

已有 LDAP 目录的应用可启用 `login.ldap`，由服务账号查找用户，再验证用户自己的目录密码。前置条件是目录可达、服务账号拥有必要的查询权限，以及应用信任目录证书；仅打开登录方式不会自动提供这些条件。

| `ldap` 配置 | 框架默认 | 用途与取值影响 |
| --- | --- | --- |
| `directoryId` | 启用 LDAP 时必填 | 目录的稳定标识。连接同一目录的所有服务节点使用相同值 |
| `url` | 必填，无默认 | 目录地址，协议为 ldap 或 ldaps；LDAPS 直接建立 TLS 连接 |
| `bindDn` / `bindPassword` | 必填，无默认 | 查询目录所用服务账号及密码；使用最小查询权限，密码放私有环境或 Secret |
| `searchBase` | 必填，无默认 | 用户查询的起始 DN；范围过窄找不到用户，范围过宽应核对唯一性 |
| `searchFilter` | `(uid={{username}})` | 账号查找规则；占位符由框架替换并转义，按目录实际属性配置 |
| `usernameAttribute` | uid | 目录条目中作为应用用户名的属性 |
| `emailAttribute` / `displayNameAttribute` | mail / cn | 同步邮箱和显示名称所读取的属性；不改变目录侧权限 |
| `useTls` | `false` | 对 `ldap://` 连接启用 StartTLS；`ldaps://` 已使用 TLS，不重复执行 StartTLS |
| `connectTimeout` | 5000 毫秒 | 连接及目录操作的超时预算，最小 1000；提高值会延长依赖故障时的等待 |

```yaml schema=@h-ai/iam:IamConfigSchema
login: { ldap: true }
ldap:
  directoryId: company-directory
  url: ldaps://directory.example.invalid:636
  bindDn: cn=app-reader,ou=services,dc=example,dc=invalid
  bindPassword: ${HAI_IAM_LDAP_BINDPASSWORD}
  searchBase: ou=people,dc=example,dc=invalid
  searchFilter: '(uid={{username}})'
  usernameAttribute: uid
  emailAttribute: mail
  displayNameAttribute: cn
  useTls: false
  connectTimeout: 5000
```

将域名和 DN 换成实际目录信息，在私有配置中提供绑定密码。重启应用后，用专用目录账号验证正确密码、错误密码、不存在用户、目录不可达和超时；同时检查会话与应用角色。不要以 Schema 校验成功代替目录连通证明，也不要向浏览器下发绑定密码。本文示例未连接真实组织目录，证书和目录策略须在目标环境核验。

<a id="password"></a>

## 密码复杂度、初始密码与复用

密码复杂度同时使用显式字符类别规则和最少类别数。首次改密限制适用于带初始凭据标记的账号。开启期限限制前，先接入改密和恢复流程。[密码字段](iam.md#password)

```yaml schema=@h-ai/iam:IamConfigSchema
password:
  minLength: 12
  maxLength: 128
  requireUppercase: true
  requireLowercase: true
  requireNumber: true
  requireSpecialChar: false
  minCharacterClasses: 3
  requireInitialChange: true
  preventSamePassword: true
  expirationDays: 0
```

在隔离环境创建受管账号并发初始凭据，登录应进入改密；复用当前密码被拒绝，换不同的新密码后可重新登录。字符串按原始值比较，不裁剪或做 Unicode 归一化。字段提示统一为 Toast，保留错误边框及读屏关联；用户关闭提示后再次提交相同无效内容，仍会重新提示。

![初始凭据场景的实际拒绝与操作入口](../images/auth-initial-password-390.png)

### 邀请和密码重置

`initialCredentials.enabled` 对象内默认 false；true 使用一次性邀请设密，需要联系方式、密码重置入口和真实通知通道。`passwordReset` 可省略，对象内默认 `enabled`=true、`mode`=`email`、`tokenExpiresIn`=3600秒、`maxAttempts`=3；`resetUrl` 无默认，必须是可信 HTTP(S) 地址。`mode`=phone 使用对应手机号流程，不能沿用邮件接收假设。

```yaml schema=@h-ai/iam:IamConfigSchema
initialCredentials: { enabled: true }
passwordReset:
  enabled: true
  mode: email
  resetUrl: https://app.example.invalid/auth/reset-password
  tokenExpiresIn: 3600
  maxAttempts: 3
```

用专用收件箱检查邀请/重置链接、过期、错误尝试和单次使用。Schema 通过不证明邮件发出；通知结果未知先查接收端和任务回执。

<a id="session-limits"></a>

## 会话有效期与终端配额

访问和刷新凭据分别计时。自动刷新不延长业务闲置期限，滑动续期仍受会话绝对期限约束。浏览器页面关闭时发送结束会话通知属于尽力送达，应同时配置服务端期限。[会话字段](iam.md#session)

```yaml schema=@h-ai/iam:IamConfigSchema
session:
  maxAge: 1800
  refreshTokenMaxAge: 604800
  sliding: true
  idleTimeout: 900
  absoluteTimeout: 28800
  maxSessions: 3
  terminalLimits: { web: 2, app: 1 }
  terminalLimitMode: reject
  endOnPageHide: false
```

操作：重新登录建立新会话，开独立浏览器上下文直到达到配额；确认额外登录被拒绝，退出一个会话后可恢复。再用可控时钟核对闲置/绝对期限。生产验证使用共享 DB/Redis，不用进程内 `memory` 冒充多节点会话。

### `terminalLimits`：同一账号可在哪些终端登录

上例允许一个账号同时保留两个浏览器会话和一个 App 会话，总数仍受 `maxSessions: 3` 限制。终端名只接受 `web`、`app`、`desktop`、`api`；数字表示该类终端最多保留多少个会话，必须是正整数。

- `terminalLimits: {}`：不按终端类别限额，仍检查总会话数和单设备策略。
- `terminalLimits: { web: 2, app: 1 }`：只允许 Web 和 App 新登录，未列出的 Desktop、API 终端会被拒绝。
- `terminalLimitMode: reject`：达到该类终端的配额时，拒绝新登录；`replace` 则让旧会话退出，为新会话腾出位置。

前端登录请求应使用正确的终端类别。终端名是客户端声明的类别，不是物理设备识别；需要限制总登录数量时同时设置 `maxSessions`。

![同一账号的 Web、App 会话配额与未列出终端的处理](../images/iam-terminal-limits.svg)

<a id="windows"></a>

## 锁定、验证码与登录来源

按实际登录流量选择失败累计窗口、阈值和锁定期，并在入口配置限流。启用计算挑战时，标准 AuthPanel 会提交证明；自定义界面要按用途生成证明并测试低性能设备。OTP 发出后分别受重发、过期和验证次数约束。

```yaml schema=@h-ai/iam:IamConfigSchema
security:
  lockoutEnabled: true
  failureWindow: 300
  maxLoginAttempts: 3
  lockoutDuration: 600
captcha: { enabled: true, ttlSeconds: 120, cost: 5000, maxCounter: 100 }
otp: { email: true, sms: false, length: 6, expiresIn: 300, maxAttempts: 3, resendInterval: 60 }
```

在隔离账号上测试错误尝试、锁定、等待后恢复、挑战过期、用途不匹配和重复提交同一证明；避免对正常用户账号做阈值试验。

公开登录和初始改密统一显示“用户名或密码不正确”。不存在、无本地口令、休眠、注销、到期和锁定账号都采用同一反馈；受限期间即使输入正确密码也不能登录或换密，且不会继续累计失败次数。这能避免通过提示或锁定期间的密码尝试判断账号状态和密码是否命中。用户确认凭据无误后，应联系管理员；管理员在已认证的账号管理中核对生命周期、有效期和锁定状态，再按实际原因处理。密码计算、数据库等依赖故障保留为系统错误供开发人员追踪，不误计为用户输错密码。

`loginAccess` 可省略，默认 `enabled`=false、`allowIps`/`denyIps`/`windows`为空、`timezone`=UTC。启用后按可信地址和时间窗限制新登录；days 使用1–7，时段是 HH:mm，时区必须明确。应用应先配置 Serv 或 Kit 识别受信代理，确保 IAM 得到真实客户端 IP，再应用下面的例子，文档网段必须替换：

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  allowIps: [192.0.2.0/24]
  denyIps: []
  timezone: Asia/Shanghai
  windows:
    - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
```

从允许/拒绝网络分别验证直接和代理请求，不能信任凭据 JSON 或任意 X-Forwarded-For。时间窗结束不自动撤销已有会话。

### `windows`：只在指定时段允许新登录

上例按北京时间，只允许周一至周五的 09:00（包含）至 18:00（不包含）登录。先将 `loginAccess.enabled` 设为 `true`，再填写时段；只写时段而未启用策略不会生效。

| 字段 | 填写方法 |
| --- | --- |
| `timezone` | IANA 时区，例如 `Asia/Shanghai`。默认 `UTC`，不能把北京时间直接填进 UTC 时段 |
| `windows` | 允许时段的数组，空数组 `[]` 表示不限制登录时间；多个时段满足任意一个即可 |
| `days` | 周一为 `1`，周日为 `7`，例如 `[1, 3, 5]` 表示周一、三、五 |
| `start` / `end` | 用引号包住的 24 小时时间，例如 `'09:00'`。开始与结束不能相同 |

跨午夜时，星期按**开始日**填写。例如只允许周五 22:00 到周六 02:00：

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  timezone: Asia/Shanghai
  windows:
    - days: [5]
      start: '22:00'
      end: '02:00'
```

时间依据服务器时钟计算，浏览器改时间不能改变规则。这一策略只检查新登录；需要限制已登录用户的每次请求时，使用 [HTTP 请求访问策略](request-access.md)。

![登录时段按指定时区和开始日判断](../images/iam-login-windows.svg)

<a id="authorization"></a>

## 权限、二次认证与 API Key

公开注册使用满足运行需要的最小权限角色。为敏感接口和对应按钮使用同一个操作 ID。服务端验证这次操作的再认证证明，并只接受一次。API Key 的 `scopes` 只能进一步缩小账号已有权限。

```yaml schema=@h-ai/iam:IamConfigSchema
rbac: { enabled: true, superAdminRole: super_admin, defaultRole: user }
reauthentication:
  enabled: true
  operations: [iam.users.delete]
  ttlSeconds: 300
apikey: { maxKeysPerUser: 10, defaultExpirationDays: 30, prefix: 'orders_' }
```

`apikey.prefix` 只是新生成 Key 的开头。例如 `orders_` 会生成形如 `orders_<随机内容>` 的 Key，便于区分应用；它不增加权限，也不应包含密码。修改前缀只影响之后创建的 Key，已有 Key 不会被重写。

UI 使用 `ui.createSensitiveActions` 和 `ReauthenticationDialog`。服务端同时校验证明是否属于当前用户、会话、操作和资源，并将证明标记为已使用。取消验证不发送敏感业务请求。通过普通用户、管理员和跨资源 ID 的实际请求验证授权边界。

<a id="accounts"></a>

## 账号生命周期与管理

应用开发者先核对统一字段和管理接口；配置人员决定注册默认状态、休眠期限和初始改密要求；运维在升级前核对备份；安全审查人员重点验证会话撤销与职责隔离。以下管理页面能力由 Admin Console 和 Fullstack 模板提供，框架本身不规定每个业务项目的角色名称。

### 账号只有一种生命周期状态

账号统一使用 `accountStatus`，列表、筛选、排序和管理接口使用同一个字段。

| 状态 | 用户会遇到什么 | 管理人员如何处理 |
| --- | --- | --- |
| `active`，激活 | 可以继续按密码、时间、来源、权限和有效期等策略进行鉴别和访问 | 核对其他策略；激活本身不授予业务权限 |
| `dormant`，休眠 | 拒绝新登录及旧 `access` / `refresh` 凭据 | 核实身份和使用需求后激活，用户重新登录 |
| `closed`，注销 | 拒绝鉴别与既有凭据，保留账号记录 | 按业务注销及个人数据保留流程处理；物理删除另用 `deleteUser` |

账号默认类型为 `permanent`（长期），状态为 `active`。`temporary`（临时）账号必须提供将来的 `accountExpiresAt`；到期后不能继续使用原会话。改变账号状态、类型或有效期会撤销已有会话。重新激活后，用户也需要重新登录。只保存没有变化的状态和资料不会无故登出用户。

在 Fullstack 的“用户管理”中编辑账号，“账号状态”只提供激活、休眠、注销三个选项。保存后核对列表中的状态；选择休眠或注销后，目标用户需要先由管理员恢复为激活，再重新登录。前端隐藏菜单不能代替这些服务端检查。

![编辑账号时选择唯一的生命周期状态](../images/account-lifecycle-options.png)

`register.defaultAccountStatus` 默认 active；设为 dormant 后，自助注册创建休眠账号，认证页提示等待管理员激活。该字段不接受 closed，也不会修改已有账号。管理员创建用户可以明确选择状态，不受自助注册默认状态控制。公开注册请求不能自行决定这些管理字段。

自动休眠配置位于 `accounts`。省略该对象不启动扫描；对象内 `dormantAfterDays` 默认 0，表示关闭自动休眠，`scanIntervalSeconds` 默认 3600 秒。设置正数天数后，框架根据最后成功登录时间、无登录记录时的创建时间寻找不活跃账号，并按周期转为休眠。需要立即核对时，从可信后台调用 `iam.user.scanInactiveAccounts()` 并检查返回结果；不能仅凭配置文件判断已经扫描完成。

```yaml schema=@h-ai/iam:IamConfigSchema
register: { defaultAccountStatus: dormant }
accounts: { dormantAfterDays: 90, scanIntervalSeconds: 3600 }
```

此例的 90 天是示例值。生效后，新自助注册账号等待激活，已有长期不活跃账号在扫描后休眠；两项分别作用，不会自动给用户分配更多权限。

### 系统管理员统一管理账号

以下以 Fullstack 为例：以系统管理员登录，进入“用户管理”，点击“新增用户”。填写账号和初始密码，再选择实际承担的职责；默认模板提供系统管理员、审计管理员、配置管理员、业务操作员和普通用户五种角色。创建后可以编辑其资料、角色和生命周期。授权项目自定义角色时，以该项目实际配置为准。

![创建账号时可选择模板提供的全部五种角色](../images/account-role-choices.png)

Admin Console 和 Fullstack 模板采用相同的账号管理边界。Fullstack 每个账号选择一个角色；Admin Console 允许基础角色组合，但同一账号不能混合多个内置管理职责，也不能通过管理页面分配隐式超级角色。

业务接口仍按操作时账号的权限鉴权：系统管理员的账号管理权限不自动包含审计读取、审计备份或业务配置权限。角色权限定义、API Key 委托和账号资料管理分别检查，不能用“可以编辑该账号”推导出“可以代发该账号全部业务权限的 Key”。

为防止误操作，当前管理员不能删除自己，或在用户管理中把自己的职责、状态和有效期改为不可继续管理的状态。这些变更应由另一个系统管理员完成；个人资料仍可在个人设置中修改。

### 管理员重置密码

重置允许针对所有职责，以及激活、休眠和注销状态的账号。服务端不要求目标用户的旧密码，但必须先验证操作者的账号管理权限；开启敏感操作证明后，还需验证当前管理员自己的密码。

重置成功会撤销目标用户的旧会话，**不会把休眠或注销账号自动激活**。`password.requireInitialChange: true` 时，用户用新分配的初始密码进入更换流程；false 不额外要求这一步。向用户交付密码时使用项目认可的安全渠道，审计只记录重置事件和目标账号，不记录密码。

验证时使用独立的审计或配置账号：先登录建立会话，由系统管理员重置密码，再确认旧会话失效、新密码按首次更换策略处理；把目标账号设为休眠后再重置，确认它仍然不能登录。

Fullstack 的操作顺序如下：

1. 在目标用户行点击“重置密码”，核对弹窗中的账号，输入新密码并再次确认。输入不一致或不满足策略时，通过统一 Toast 提示原因；修正后再提交。
2. 成功后弹窗关闭，列表显示成功 Toast。核对目标账号状态，例如休眠账号重置后仍显示休眠；自己的管理会话继续使用。
3. 需要恢复使用时，再将目标账号设为激活。目标用户使用新密码重新登录，按初始改密策略完成后续步骤。不要把新密码写入截图、日志或工单。

![重置目标用户密码的公共表单及会话影响说明](../images/account-password-reset.png)

![重置成功后提示旧会话失效，休眠账号仍保持休眠](../images/account-password-reset-success.png)

![390像素屏幕下的账号列表和管理入口](../images/account-lifecycle-mobile.png)

截图展示 Fullstack 项目的管理入口和状态变化，账号均为演示数据。页面底部版本来自应用自己的配置；实际部署填写业务应用版本。状态操作后仍应通过登录和受保护请求核对会话是否按策略失效。

### 账号数据备份与恢复

变更账号策略或恢复业务环境前，备份数据库并记录账号、状态、有效期和角色清单。应用代码、数据库结构与配置必须匹配；容器制品回退不会恢复数据库内容。数据恢复按维护窗口执行，停止写入后恢复匹配的数据及配置，再检查登录、状态、角色和业务记录。不要通过编辑会话或凭据代际重新启用已经撤销的登录。

<a id="appearance"></a>

## 登录页外观

`ui.variant` 对象内默认 card；split 显示品牌区。`title`/`subtitle`/`brandTitle`/`brandText`/`logoUrl`/`illustrationUrl` 无配置默认，图片接受可信 HTTP(S) 或站内绝对路径。外观不改变认证策略。

```yaml schema=@h-ai/iam:IamConfigSchema
ui:
  variant: split
  brandTitle: IAM flow branding
  illustrationUrl: /iam-illustration.svg
```

![split桌面布局](../images/auth-login-split.png)

![同一配置在390像素下的布局](../images/auth-login-mobile.png)

先把图片放应用静态目录，重启后检查桌面和窄屏；再切换三语，确认表单保持可操作。密码错误、改密和追踪信息流程见[认证操作指南](../development/authentication.md)。
