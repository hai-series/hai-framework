# @h-ai/credential 数据结构

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.md)

[最小接入](../function/credential.md#quick-start) · [接口参考](../function/credential.md#api-reference) · [配置](../configuration/credential.md)

[凭证记录](#record-example) · [payload 字节布局](#payload) · [附加认证数据](#payload-aad) · [分页响应](#list-response) · [密钥引用](#key-usage-result) · [历史版本重加密](#reencryption-result)

以报表库的只读账号 `reports` 为例。`credential.create` 在一次事务里写入一条凭证和第一个版本。`credential.rotate` 为同一 ID 追加版本。`credential.list` 只查询元数据，`credential.use` 校验使用范围后才读取并解密指定版本。

`CredentialValueSchema` 对应 `hai_credential_versions.payload` 加密前的整个 `value` 对象。`value.type` 还写入 `hai_credentials.kind`，用于检索和校验。用户名、客户端 ID、私钥等没有单独的明文列。

<a id="database"></a>

## 数据库

`credential.init` 通过 [RelDB](reldb.md) 准备两张表。SQL 默认值的「—」表示建表语句未显式设置默认值。

| 表名 | 用途 |
| --- | --- |
| [`hai_credentials`](#table-hai-credentials) | 登记凭证的类型、使用范围和授权状态。 |
| [`hai_credential_versions`](#table-hai-credential-versions) | 按版本保存密文、密钥编号和有效期。 |

<a id="table-hai-credentials"></a>

### `hai_credentials`

业务表通过稳定的 `id` 关联凭证。下表中的启用和授权标记由应用在创建时写入。

| 字段 | 类型 | 可空 | SQL 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `VARCHAR(96)` | 否 | — | 稳定主键，供应用引用。 | `reports` |
| `name` | `VARCHAR(120)` | 否 | — | 管理台显示名称。 | `Reports` |
| `service` | `VARCHAR(96)` | 否 | — | 调用方声明的服务标识。 | `postgresql` |
| `target` | `TEXT` | 否 | — | 获准访问的目标，使用时须完全匹配。 | `db.example.org:5432/reports` |
| `purpose` | `VARCHAR(96)` | 否 | — | 调用方获准执行的操作。 | `read` |
| `kind` | `VARCHAR(32)` | 否 | — | 创建时从 `value.type` 写入的凭证类型。 | `password` |
| `enabled` | `INTEGER` | 否 | — | 是否启用。创建时写入 `1`，停用后为 `0`。 | `1` |
| `authorized` | `INTEGER` | 否 | — | 是否授权使用。创建时写入 `0`，授权后为 `1`。 | `0` |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1800000000000` |
| `created_by` | `VARCHAR(255)` | 是 | — | 创建人用户 ID。 | `admin-7` |
| `updated_at` | `BIGINT` | 否 | — | 最近更新时间，Unix 毫秒。 | `1800000000000` |
| `updated_by` | `VARCHAR(255)` | 是 | — | 最后一次操作的用户 ID。 | `admin-7` |

模块从 `core.context.get().userId` 读取操作者。没有用户上下文时操作者为 `NULL`。启停和授权更新主记录。轮换时插入新版本。吊销和重加密更新已有版本。三种操作都会在同一事务内更新对应主记录。读取和消费不改写这些字段。

<a id="write-locks"></a>

轮换、吊销和重加密会先取得写入权，再读取凭证版本。在 SQLite 上，事务先执行一条不匹配任何行的更新，等其他连接释放写锁后再读，避免从旧快照升级为写事务。PostgreSQL 和 MySQL 按主键顺序锁定对应的凭证主记录。等待超时仍返回失败，模块不会自动重放写入。

<a id="record-example"></a>

#### 示例 · 登记报表库只读账号

下面两行来自 `credential.create` 在 SQLite 中写入的同一条演示凭证。输入的密码字段使用字面量 `<demo>`，没有使用真实账号密码。保存前，模块用 `CredentialValueSchema` 校验 `value`，再执行 `JSON.stringify(value)`。下面这一行就是本例加密前的完整 JSON，按 UTF-8 编码共 **59 字节**。

```text
{"type":"password","username":"reader","password":"<demo>"}
```

主表保存显示信息和使用范围。版本表用 `credential_id = reports` 关联主表的 `id`，用 `version = 1` 标识这一次写入。以下是授权前的记录。

```json
{
  "id": "reports",
  "name": "Reports",
  "service": "postgresql",
  "target": "db.example.org:5432/reports",
  "purpose": "read",
  "kind": "password",
  "enabled": 1,
  "authorized": 0,
  "created_at": 1800000000000,
  "created_by": "admin-7",
  "updated_at": 1800000000000,
  "updated_by": "admin-7"
}
```

<a id="table-hai-credential-versions"></a>

### `hai_credential_versions`

联合主键为 `(credential_id, version)`，外键 `credential_id` 引用 `hai_credentials.id`。时间字段使用 Unix 毫秒。删除主表记录时级联删除版本。吊销记录时间和操作者，模块不会自动清理历史版本。

索引 `hai_credential_versions_key_idx (key_id, credential_id, version)` 用于统计某把密钥的引用数，并按凭证 ID、版本号选取下一批。

| 字段 | 类型 | 可空 | SQL 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `credential_id` | `VARCHAR(96)` | 否 | — | 所属凭证的主键。 | `reports` |
| `version` | `INTEGER` | 否 | — | 从 `1` 开始，每次轮换递增。 | `1` |
| `key_id` | `VARCHAR(96)` | 否 | — | 写入时使用的密钥编号，读取时据此选择密钥。 | `v1` |
| `payload` | `TEXT` | 否 | — | IV、认证标签和密文整体的 Base64 编码。MySQL 使用 `MEDIUMTEXT`。 | [完整样例和字节布局](#payload) |
| `valid_from` | `BIGINT` | 否 | — | 该版本开始可用的时间。 | `1800000000000` |
| `expires_at` | `BIGINT` | 是 | — | 到期时间。`NULL` 表示不设期限。 | `NULL` |
| `revoked_at` | `BIGINT` | 是 | — | 吊销时间。`NULL` 表示尚未吊销。 | `NULL` |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1800000000000` |
| `created_by` | `VARCHAR(255)` | 是 | — | 创建人用户 ID。 | `admin-7` |
| `updated_at` | `BIGINT` | 否 | — | 最近更新时间，Unix 毫秒。 | `1800000000000` |
| `updated_by` | `VARCHAR(255)` | 是 | — | 最后一次操作的用户 ID。 | `admin-7` |

<a id="example-credential-version"></a>

#### 示例 · 保存报表库的第一版密码

```json
{
  "credential_id": "reports",
  "version": 1,
  "key_id": "v1",
  "payload": "vTsV0BbK2HIc4QLEbwSDYQkjkL9jRfWeXPJWjvSppEoU8QHfedjPfy/8VJu/N7TIMzh/BhucpmBzWeo8FFiyYs5b7S4QahoU9nlFftFBdi54+gSc+/UW",
  "valid_from": 1800000000000,
  "expires_at": null,
  "revoked_at": null,
  "created_at": 1800000000000,
  "created_by": "admin-7",
  "updated_at": 1800000000000,
  "updated_by": "admin-7"
}
```

`version: 1` 表示第一版密码，`key_id: "v1"` 指定用于加解密的 `keys.v1`。轮换密码会生成第 2 版，继续使用同一把加密密钥时，其 `key_id` 仍为 `v1`。

用 [`credential.reencrypt`](../function/credential.md#reencrypt) 将上例改用 `v2` 后，`credential_id = reports`、`version = 1` 保持不变。模块重新生成 `payload` 和其中的 IV、认证标签，写入 `key_id = v2`，并更新本行和主记录的 `updated_at`、`updated_by`。创建信息、有效期、吊销时间和授权状态都保留。

<a id="payload"></a>

#### `hai_credential_versions.payload` 里有什么

程序只读写一个 `payload` 字符串。模块用 AES-256-GCM 加密，再把下面三段按顺序拼起来，整体转为 Base64。**三段都由模块处理，配置文件只需提供[密钥和编号](../configuration/credential.md#first-key)。**

上面 `reader` 的 `payload` 有 116 个字符。解码后共 87 字节。

| 内容 | 本例占用 | 用途 |
| --- | --- | --- |
| IV（初始化向量） | 开头 12 字节 | 每次保存都生成新的随机值。同一个密码保存两次，密文也会不同。 |
| 认证标签（authTag） | 接着 16 字节 | 解密时用来检查密钥是否匹配、数据是否被改动。例如有人直接改了过期时间，校验就会失败。 |
| 密文（ciphertext） | 剩余 59 字节 | [原始 JSON](#record-example) 加密后的内容。长度随 `value` 变化。 |

Base64 解码只能得到这三段字节。还原账号和密码需要版本行的 `key_id` 对应的密钥。校验过程见 [Node.js 认证加密接口](https://nodejs.org/api/crypto.html#deciphersetauthtagbuffer)。

<a id="payload-aad"></a>

#### 认证标签还校验哪些列

模块将下面 8 个值按固定顺序放入数组，调用 `JSON.stringify` 后编码成 UTF-8，作为附加认证数据（AAD）传给 AES-256-GCM。AAD 由两张表的列重建，不占用 `payload` 的字节。

| 数组下标 | 来源 | 字段顺序 |
| --- | --- | --- |
| `0–3` | `hai_credentials` | `id`, `service`, `target`, `purpose` |
| `4–7` | `hai_credential_versions` | `version`, `key_id`, `valid_from`, `expires_at` |

在本例中，实际参与认证的 UTF-8 文本如下。版本和时间使用 JSON 数字，未设置过期时间时保留 `null`。

```text
["reports","postgresql","db.example.org:5432/reports","read",1,"v1",1800000000000,null]
```

通过认证后，模块解析 JSON，用 `CredentialValueSchema` 校验内容，并检查 `value.type === hai_credentials.kind`。缺少密钥、认证失败或类型不一致时，`credential.use` 返回 `HaiCredentialError.UNAVAILABLE`，不会执行回调。示例的临时密钥已丢弃。列表和管理台接口均不返回 `payload`。

<a id="credential-value"></a>

#### `CredentialValueSchema`

这里的字段描述解密后的 `value`。每种类型都使用[同一个二进制布局](#payload)，下表只列出 `type` 之外的内容字段。

| type | 加密字段 |
| --- | --- |
| `password` | `username`, `password` |
| `usernameToken` | `username`, `token` |
| `token` | `token` |
| `clientSecret` | `clientId`, `clientSecret` |
| `key` | `key` |
| `keyPair` | `privateKey`, `publicKey?`, `passphrase?` |

字段表中的 `?` 表示可省略。每种对象都必须包含 `type`，不接受多余字段。`username` 和 `clientId` 为 1–1024 个字符，其余内容字段为 1–16384 个字符。以下是五种其他输入形状，尖括号内容均为占位符。

```json
[
  {
    "type": "usernameToken",
    "username": "bot",
    "token": "<token>"
  },
  {
    "type": "token",
    "token": "<token>"
  },
  {
    "type": "clientSecret",
    "clientId": "reports-app",
    "clientSecret": "<secret>"
  },
  {
    "type": "key",
    "key": "<key>"
  },
  {
    "type": "keyPair",
    "privateKey": "<private>",
    "publicKey": "<public>",
    "passphrase": "<passphrase>"
  }
]
```

<a id="file-and-runtime-data"></a>

## 文件和运行时数据

服务端从[凭证配置](../configuration/credential.md#configuration-fields)加载密钥环，`credential.close` 释放进程内的引用。模块不另建缓存或数据文件。

<a id="public-responses"></a>

## 公开接口响应

<a id="list-response"></a>

### 分页查询凭证 · `credential.list`

对上面这条记录授权后执行 [分页查询](../function/credential.md#list)。整数标记映射为布尔值，时间均为 Unix 毫秒。

查询参数

```json schema=@h-ai/credential:ListCredentialsSchema
{
  "id": "reports",
  "page": 1,
  "pageSize": 20
}
```

返回的 `result.data`

```json
{
  "items": [
    {
      "id": "reports",
      "name": "Reports",
      "service": "postgresql",
      "target": "db.example.org:5432/reports",
      "purpose": "read",
      "type": "password",
      "enabled": true,
      "authorized": true,
      "createdAt": 1800000000000,
      "createdBy": "admin-7",
      "updatedAt": 1800000060000,
      "updatedBy": "admin-9",
      "versions": [
        {
          "version": 1,
          "keyId": "v1",
          "createdAt": 1800000000000,
          "createdBy": "admin-7",
          "updatedAt": 1800000000000,
          "updatedBy": "admin-7",
          "validFrom": 1800000000000,
          "expiresAt": null,
          "revokedAt": null
        }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

本例由 `admin-7` 创建，1 分钟后 `admin-9` 授权。主记录的 `updatedBy` 变为 `admin-9`，第 1 版仍为 `admin-7`。授权只改变使用权限，密文保持原值。

`items` 只包含当页凭证。`total` 统计匹配的凭证数。每条的 `versions` 按版本号降序排列，第一项可能尚未生效。`use` 回调接收解密后的 `value` 和实际选中的版本号，调用方只返回业务结果。

<a id="key-usage-result"></a>

### 密钥引用 · `credential.keyUsage`

以下是 [`credential.keyUsage()`](../function/credential.md#key-usage) 成功时的 `data`。每个元素的类型是 `CredentialKeyUsage`。

```json
[
  { "keyId": "v2", "active": true, "configured": true, "credentialCount": 65, "versionCount": 80 },
  { "keyId": "v0", "active": false, "configured": true, "credentialCount": 0, "versionCount": 0 },
  { "keyId": "v1", "active": false, "configured": true, "credentialCount": 120, "versionCount": 230 },
  { "keyId": "v3", "active": false, "configured": false, "credentialCount": 3, "versionCount": 7 }
]
```

`keyId` 是密钥编号。`active` 表示当前进程用该编号写入，`configured` 表示已加载该编号。`credentialCount` 按本行涉及的凭证 ID 去重，`versionCount` 统计全部引用版本。例如 `v1` 的 120 条凭证共有 230 个版本待处理，`v0` 已加载但没有引用，`v3` 缺少配置。同一凭证的不同版本可能使用不同密钥，不能把每行的凭证数相加当作凭证总数。

<a id="reencryption-result"></a>

### 重加密进度 · `credential.reencrypt`

假设有 230 个版本引用 `v1`，当前写入密钥为 `v2`。调用 `credential.reencrypt({ fromKeyId: 'v1', batchSize: 100 })` 成功后，`data` 是 `CredentialReencryptionResult`。

```json
{
  "fromKeyId": "v1",
  "toKeyId": "v2",
  "processed": 100,
  "remaining": 130
}
```

`fromKeyId` 和 `toKeyId` 分别是来源和目标密钥编号。`processed` 只统计本次提交的版本数，`remaining` 统计仍引用旧密钥的版本数。一个凭证的三个版本按三条计。上例执行前若只预览，两个计数分别是 `0` 和 `230`。接口不返回凭证值、密文或密钥。
