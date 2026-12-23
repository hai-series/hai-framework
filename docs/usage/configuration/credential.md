# @h-ai/credential 配置

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.md)

[最小接入](../function/credential.md#quick-start) · [接口参考](../function/credential.md#api-reference) · [数据结构](../data/credential.md) · [配置项与归属](#configuration-fields)

<a id="configuration-entry"></a>

## 配置入口

服务端用 `config/_credential.yml` 里的同一把密钥加密和解密凭证。**保存时按 `activeKeyId` 选密钥，使用时按数据库记录的 `key_id` 找回原密钥。** 应用用 `credential.create` 保存凭证，授权后用 `credential.use` 使用。见[用一把密钥保存和读取报表库密码](#first-key)。

Core 将文件加载为 `credential`。先连接 RelDB，主数据库的连接密码由部署环境另行提供。IAM 在密钥配置非空时自动初始化凭证库。独立服务将 `core.config.get('credential')` 的结果校验后传给 [credential.init](../function/credential.md#lifecycle)。

示例应用的覆盖优先级从高到低为进程环境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML。启动脚本加载 dotenv 文件，`core.init` 自身不读取 dotenv。密钥只放在服务端私有环境或密钥管理服务，禁止使用 `PUBLIC_` 或 `VITE_` 前缀。

<a id="configuration-fields"></a>

## 配置清单

| 路径 | 类型与约束 | 缺省或必填条件 | 作用 |
| --- | --- | --- | --- |
| `credential.activeKeyId` · `HAI_CREDENTIAL_ACTIVEKEYID` | 字符串，须在 `keys` 中存在 | 初始化必填，模板填 `v1` | `create`、`rotate` 和 `reencrypt` 使用它选取写入密钥，将编号存入 `key_id`。只切换编号不会改写历史版本。 |
| `credential.keys` · `HAI_CREDENTIAL_KEYS` | 编号到密钥的映射，环境变量传 JSON 对象 | 初始化必填，模板填 `{}` | 保存当前和历史密钥。`use` 根据目标版本的 `key_id` 取密钥。缺少该编号时返回 `UNAVAILABLE`。 |
| `credential.keys.<编号>` | 每把密钥独立生成 32 个随机字节，转为标准 Base64，44 个字符，以一个 `=` 结尾 | 每个已使用的编号必填 | 用于 AES-256-GCM 加解密。已经投入使用的编号要保持原值，否则该编号下的历史密文无法解密。 |

编号遵循 `^[a-z0-9][a-z0-9._-]{0,95}$`，`v1`、`v2` 都是自定义名称。凭证 ID、凭证版本号和密钥编号的对应关系见[两张表的记录](../data/credential.md#record-example)。[payload 字节布局](../data/credential.md#payload)

<a id="configuration-examples"></a>

## 配置示例

<a id="first-key"></a>

### 用一把密钥保存和读取报表库密码

为报表库凭证 `reports` 配置服务端加密密钥。生成一次 32 字节随机数并转为 Base64，可用 Node.js 的 `node:crypto` 模块执行 `randomBytes(32).toString('base64')`。将结果保存在服务端私有环境变量 `HAI_CREDENTIAL_KEYS_V1` 中。所有连接同一数据库的节点使用相同的值，重启时保留它。

在 `config/_credential.yml` 中引用这把密钥。

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v1
keys:
  v1: '${HAI_CREDENTIAL_KEYS_V1}'
```

`v1` 是自定义编号。Core 启动时将 `${HAI_CREDENTIAL_KEYS_V1}` 替换为变量的值，`keys.v1` 就是实际密钥。数据库只记录密钥编号。

| 操作 | 模块如何使用配置 | 结果 |
| --- | --- | --- |
| [保存](../function/credential.md#create) | `credential.create` 读到 `activeKeyId: v1`，用 `keys.v1` 加密整个 `value`，包括用户名 `reader` 和密码。 | [版本表](../data/credential.md#example-credential-version)写入 `key_id = 'v1'` 和加密后的 `payload`。 |
| [使用](../function/credential.md#use) | 经 `credential.authorize('reports', true)` 授权后，`credential.use` 校验用途和时效，按该行的 `key_id = 'v1'` 取 `keys.v1`，校验并解密 `payload`。 | 服务端回调收到 `reader` 和原密码，用它们连接报表库。 |

重启后再次连接即可验证配置。将 `activeKeyId` 改为 `v2` 后，这条记录在[重加密](#key-rotation)前仍依赖 `keys.v1`。缺少旧密钥或密钥值不匹配时，`use` 返回 `UNAVAILABLE`，不会执行回调。

示例应用默认保留 `activeKeyId: v1` 和 `keys: {}`。也可不改文件，在服务端用 `HAI_CREDENTIAL_KEYS='{"v1":"<BASE64_V1>"}'` 一次提供整个映射，将占位符替换为同一把密钥。两种配置方式选一种。映射为空时 IAM 跳过初始化，直接调用 `credential.init` 会返回 `CONFIG_ERROR`。

<a id="rotation-triggers"></a>

### 什么时候需要轮换

| 发生的情况 | 要换什么 | 操作 |
| --- | --- | --- |
| PostgreSQL 密码到期、GitLab Token 即将失效或 LDAP 绑定账号改密 | 第三方服务凭证 | 在对应服务准备新值，用 [`credential.rotate`](../function/credential.md#rotation) 为原 ID 新增版本，核对生效时间并验证连接。 |
| 到达组织规定的密钥使用期限或接近用量上限 | 凭证库加密密钥 | 按下文将写入编号从 `v1` 切到 `v2`。轮换周期由部署方确定。 |
| 私有配置泄露、密钥可能被复制，或持有密钥的人员离岗后无法确认副本已清除 | 受影响的加密密钥及可能暴露的服务凭证 | 先收回受影响的访问权限，在受控环境更换密钥。在各目标服务撤销或替换旧凭证，按新编号保存新版本并核验连接。单独切换加密编号无法让已泄露的密码失效。 |

密钥使用期限和轮换依据可参考 [OWASP 密钥生命周期指南](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html#key-lifetimes-and-rotation)。

<a id="key-rotation"></a>

### 从 v1 切换到 v2

1. 保留 `v1` 的原值，生成独立的 `v2`。先给所有节点分发两把密钥并重新初始化，保持 `activeKeyId: v1`。
2. 全部节点都能读两把密钥后，再将写入编号改为 `v2`，重新初始化。继续使用整段环境变量时，`HAI_CREDENTIAL_KEYS` 必须同时包含 `v1` 和 `v2`。也可以改为下面的分项配置，移除整段覆盖和旧的活动编号覆盖。

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v2
keys:
  v1: '${HAI_CREDENTIAL_KEYS_V1}'
  v2: '${HAI_CREDENTIAL_KEYS_V2}'
```

3. 确认所有写入节点和后台任务都已切到 `v2`，使用 `v1` 的在途写入已经结束。用已授权的 `reports` 验证旧密码仍能使用。切换写入编号只影响之后的写入。
4. 保留两把密钥，执行[分批重加密示例](../function/credential.md#reencrypt)。第 1 版仍是第 1 版，`keyId` 变成 `v2`。如果任何一批失败，保留 `v1`，排查后重试。直接修改数据库中的 `key_id` 会导致[认证失败](../data/credential.md#payload-aad)。

管理台用户也可以在[凭证管理页预览并分批执行](../function/credential.md#console-keys)。可用 [`credential.keyUsage()`](../function/credential.md#key-usage) 检查各编号的引用数量和当前进程实际加载的编号。

<a id="remove-old-key"></a>

### 从在线配置移除 v1

重新调用 `credential.reencrypt({ fromKeyId: 'v1', dryRun: true })`。确认 `success` 为 `true`、`data.toKeyId` 为 `v2`、`data.remaining` 为 `0`，并用 `credential.use` 验证连接。检查需要读取凭证的副本已追上写入进度。此时可从在线配置移除 `v1`。

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v2
keys:
  v2: '${HAI_CREDENTIAL_KEYS_V2}'
```

若使用 `HAI_CREDENTIAL_KEYS` 覆盖整个映射，也要移除其中的 `v1`。保留 `v2` 的原值，重新初始化各节点，再验证连接。IAM 提供方热更新不会重载密钥环。

接口只处理当前数据库，无法改写旧备份。仍需恢复旧备份时，按恢复策略单独保管受限访问的旧密钥，并验证恢复流程。

如果初始化失败，先检查 RelDB、编号和编码。若只有某个版本不可用，先核对该版本的 `keyId`、授权、完整用途和有效期。诊断只记录错误码和追踪编号。
