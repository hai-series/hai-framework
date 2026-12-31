# @h-ai/iam

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

身份与访问管理模块，提供统一的 `iam` 对象实现认证、会话、授权与用户管理。

[框架首页](../../README.md) · [@h-ai/audit](../audit/README.md) · [@h-ai/cache](../cache/README.md) · [@h-ai/core](../core/README.md) · [@h-ai/credential](../credential/README.md) · [@h-ai/crypto](../crypto/README.md) · [@h-ai/reldb](../reldb/README.md) · [@h-ai/reach](../reach/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/cache @h-ai/iam @h-ai/crypto
```

[依赖与接入顺序](../../docs/usage/function/iam.md#module-dependencies) · [初始化身份服务并验证一个登录会话](../../docs/usage/function/iam.md#quick-start)

## 配置清单

生成的项目在 `config/_iam.yml` 中设置可用的登录方式、密码规则和会话期限。应用启动代码读取该文件，把配置对象传给 `iam.init(config)`。

在[模块配置清单](../../docs/usage/configuration/iam.md)中查阅配置入口、默认值、取值限制和生效条件。

生产首次启动前，在共享 Redis 初始化权限读缓存代次。写入登记滞留时按维护步骤核对数据库事务并换代。[初始化与恢复](../../docs/usage/data/iam.md#iam-read-cache-recovery)

## 功能说明

`iam.user.updateCurrentUser` · 本人和管理员通过 `metadata` 按键合并扩展属性。传入 `{ metadata: { theme: 'dark' } }` 保留语言等其他设置。传入 `{ metadata: { theme: null } }` 删除主题。 普通资料更新拒绝 `avatar` 和 `avatarUrl`，更换头像请使用专用上传接口。

服务端更换头像用 `iam.user.replaceAvatar`。删除账号并取得头像地址用 `iam.user.deleteUser`。应用在提交成功后清理自己托管的旧文件。

密码登录和找回密码优先匹配原始用户名，再匹配唯一的邮箱或手机号。手机号可省略空白和连字符。

验证码首次注册会生成独立用户名。`iam.user.inviteUser` 在创建账号前校验 `passwordReset.mode` 指定的邮箱或手机号。

`iam.user.deleteUser` 在同一事务中删除账号、角色关联及该账号的全部 API Key。任一步失败都会回滚。

空库用 `iam.user.bootstrapAdministrator` 登记初始管理员。多节点管理写入通过 `iam.user.runAdminMutation` 核验授权、代次与可选租约，失效时回滚当前事务。休眠扫描按数据库 UTC 时间计算。

使用 Core 的配置热更新时，向 `iam.init` 传递已校验的配置，并保留 `externalProviders` 对象引用。

| 任务                   | 调用入口                                         | 专节                                                         |
| ---------------------- | ------------------------------------------------ | ------------------------------------------------------------ |
| 验证账号并登录         | `iam.auth.login`                                 | [用法](../../docs/usage/function/iam.md#authentication)      |
| 外部登录和同名绑定     | `iam.auth.loginWithLdap`、`iam.auth.startOAuth2` | [用法](../../docs/usage/function/iam.md#external-login)      |
| 启停提供方与查询更新人 | `iam.providers.list`、`iam.providers.save`       | [用法](../../docs/usage/function/iam.md#provider-management) |
| 在服务端检查业务权限   | `iam.authz.checkPermission`                      | [用法](../../docs/usage/function/iam.md#authorization)       |
| 查询或撤销会话         | `iam.session.get`、`iam.session.deleteByUserId`  | [用法](../../docs/usage/function/iam.md#sessions)            |
| 按认证来源筛选用户     | `iam.user.listUsers`                             | [用法](../../docs/usage/function/iam.md#users)               |

[全部接口、参数与示例](../../docs/usage/function/iam.md#api-reference)

<a id="可选-ldap-与通知接入"></a>

[可选 LDAP 与通知接入](../../docs/usage/function/iam.md#可选-ldap-与通知接入)

<a id="使用可选-reach-自动发送"></a>

[用 Reach 发送通知](../../docs/usage/function/iam.md#使用可选-reach-自动发送)

## 数据结构

管理用户时，`iam.user.updateUserWithRoles` 可将资料、角色和可选的 `resetPassword` 一次提交。RelDB 保存账号、角色、权限和锁定版本。共享 Redis 保存会话、登录失败计数和一次性凭据。[查看数据结构](../../docs/usage/data/iam.md)

## 开发测试

在仓库根目录执行。

公开示例从 `@h-ai/iam` 导入，区分可省略默认值的 `IamConfigInput` 与 Schema 解析后的 `IamConfig`。服务端依赖先初始化；`HaiResult` 先检查 `success`，会话修改使用读取到的 `version`，通知复用持久幂等键。内部策略/仓储示例标记为“模块内部上下文”，不作为应用的深层导入入口。检查器只验证示例类型；真实 Redis/数据库、LDAP 和通知投递仍需对应集成测试。见[模块 JSDoc 约定](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

```bash
pnpm --filter @h-ai/iam typecheck
pnpm --filter @h-ai/iam lint
pnpm --filter @h-ai/iam build
pnpm --filter @h-ai/iam test
node scripts/check-module-jsdoc.mjs --package iam
```

## 许可证

Apache-2.0
