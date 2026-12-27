# @h-ai/credential

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

服务端为 LDAP、OAuth2、PostgreSQL 和 GitLab 等连接保管系统凭证。按服务、地址和用途授权，按版本轮换。应用只保存稳定的凭证 ID。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md) · [@h-ai/reldb](../reldb/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/credential @h-ai/reldb @h-ai/core
```

[依赖与接入顺序](../../docs/usage/function/credential.md#module-dependencies) · [创建并使用一条报表库凭证](../../docs/usage/function/credential.md#quick-start)

## 配置清单

[在服务端配置密钥](../../docs/usage/configuration/credential.md#first-key)后，写入时按 `activeKeyId` 选密钥，读取时按版本行的 `key_id` 找回原密钥。

在[模块配置清单](../../docs/usage/configuration/credential.md)中查阅配置入口、默认值、取值限制和生效条件。 [何时更换服务密码或加密密钥](../../docs/usage/configuration/credential.md#rotation-triggers)

[查询密钥引用 · `credential.keyUsage`](../../docs/usage/function/credential.md#key-usage) · [`credential.reencrypt`](../../docs/usage/function/credential.md#reencrypt) · [管理台操作](../../docs/usage/function/credential.md#console-keys) · [移除旧密钥](../../docs/usage/configuration/credential.md#remove-old-key)

## 功能说明

| 任务             | 调用入口                                                             | 专节                                                      |
| ---------------- | -------------------------------------------------------------------- | --------------------------------------------------------- |
| 加载并释放密钥环 | `credential.init`、`credential.close`                                | [用法](../../docs/usage/function/credential.md#lifecycle) |
| 登记、授权和启停 | `credential.create`、`credential.authorize`、`credential.setEnabled` | [用法](../../docs/usage/function/credential.md#create)    |
| 分页与组合筛选   | `credential.list`                                                    | [用法](../../docs/usage/function/credential.md#list)      |
| 按用途使用       | `credential.use`                                                     | [用法](../../docs/usage/function/credential.md#use)       |
| 轮换与吊销       | `credential.rotate`、`credential.revoke`                             | [用法](../../docs/usage/function/credential.md#rotation)  |

[全部接口、参数与示例](../../docs/usage/function/credential.md#api-reference)

## 数据结构

RelDB 保存元数据和按版本加密的凭证。列表不查询密文，用户名和 Client ID 也在密文内。`CredentialValueSchema` 描述加密写入 `hai_credential_versions.payload` 的对象。[两张表的样例](../../docs/usage/data/credential.md#record-example) · [并发写入与锁等待](../../docs/usage/data/credential.md#write-locks) · [payload 字节布局](../../docs/usage/data/credential.md#payload)

## 开发测试

三库测试需要 Docker 或 Podman。

```bash
pnpm --filter @h-ai/credential typecheck
pnpm --filter @h-ai/credential lint
pnpm --filter @h-ai/credential build
pnpm --filter @h-ai/credential test
```

## 许可证

Apache-2.0
