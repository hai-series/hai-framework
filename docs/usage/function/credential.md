# @h-ai/credential 功能说明

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/credential.md) · [数据结构](../data/credential.md)

[分页筛选](#list) · [轮换与吊销](#rotation) · [密钥引用](#key-usage) · [历史版本重加密](#reencrypt) · [管理台](#console) · [管理台重加密](#console-keys) · [payload 字节布局](../data/credential.md#payload)

服务端为 LDAP、OAuth2、PostgreSQL 和 GitLab 等连接保管系统凭证。按服务、地址和用途授权，按版本轮换。应用只保存稳定的凭证 ID。

<a id="module-dependencies"></a>

## 依赖

先连接 RelDB，再初始化 credential，最后启动使用凭证的服务。IAM 在发现非空密钥环且凭证模块尚未启动时负责初始化并在退出时关闭它。

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| Node.js | 在服务端加密和解密凭证。 | 服务端使用 Node.js 22.23.4、24.22.1 或 26.12.1 及各自主版本内的更高版本。 | 在服务端加载密钥环。 |
| `@h-ai/core` | 读取配置并提供结果类型。 | 随模块安装。 | 应用使用共享配置时先初始化 Core。 |
| `@h-ai/reldb` | 保存元数据和加密版本。 | 必需，支持 SQLite、PostgreSQL 和 MySQL。 | 先启动 RelDB，关闭时先停 Credential。 |

<a id="quick-start"></a>

## 快速开始

将下例保存为 `demo.mts`，在 Node.js 下执行 `node demo.mts`。示例只使用内存数据库和临时随机值。实际应用从[服务端配置](../configuration/credential.md#first-key)读取密钥环，先检查操作者权限，再分别创建和授权。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/credential @h-ai/reldb @h-ai/core
```

```ts
import { randomBytes } from 'node:crypto'
import { core } from '@h-ai/core'
import { credential } from '@h-ai/credential'
import { reldb } from '@h-ai/reldb'

const db = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!db.success) throw new Error(db.error.message)
try {
  const ready = await credential.init({
    activeKeyId: 'v1', keys: { v1: randomBytes(32).toString('base64') },
  })
  if (!ready.success) throw new Error(ready.error.message)
  const scope = { id: 'reports', service: 'postgresql', target: 'db.example.org:5432/reports', purpose: 'read' }
  const created = await credential.create({
    ...scope, name: 'Reports',
    value: { type: 'password', username: 'reader', password: randomBytes(32).toString('base64') },
  })
  if (!created.success) throw new Error(created.error.message)
  const allowed = await credential.authorize(scope.id, true)
  if (!allowed.success) throw new Error(allowed.error.message)
  const result = await credential.use(scope, async (_value, version) => core.ok(version))
  if (!result.success) throw new Error(result.error.message)
  process.stdout.write(String(result.data))
}
finally {
  await credential.close()
  await reldb.close()
}
```

输出 `1` 表示服务端已获准使用首个版本。下面的示例分别展示数据库连接器和 GitLab 客户端的接入方式。

<a id="api-reference"></a>

## 接口参考

返回 `HaiResult` 的操作先检查 `success`。`HaiResult<void>` 成功时 `data` 为 `undefined`，`reencrypt` 成功时返回[本批进度](../data/credential.md#reencryption-result)。失败时用 `error.code` 和 `error.traceId` 定位问题。以下示例在服务端运行。

<a id="lifecycle"></a>

### 加载并释放密钥环 · `credential.init`、`credential.close`

应用自己启动凭证库时，在 RelDB 就绪后执行一次。由 IAM 启动时，关闭也交给 IAM。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.init(config)` | 初始化 | `CredentialConfigSchema` | `HaiResult<void>` | `await credential.init(config)` |
| `credential.isInitialized` | 检查就绪状态 | `—` | `boolean` | `credential.isInitialized` |
| `credential.close()` | 等待当前调用结束 | `—` | `Promise<void>` | `await credential.close()` |

#### 场景：独立服务启动并完成一次任务

先完成[密钥配置](../configuration/credential.md#first-key)。下面假设调用方已连接 RelDB，并传入一项异步任务。

```ts
import { core } from '@h-ai/core'
import { credential, CredentialConfigSchema } from '@h-ai/credential'

async function runJob(job: () => Promise<void>) {
  core.init({ configDir: './config' })
  const config = CredentialConfigSchema.safeParse(core.config.get('credential'))
  if (!config.success) throw new Error('Invalid credential configuration')
  const ready = await credential.init(config.data)
  if (!ready.success) throw new Error(String(ready.error.code))
  try {
    if (credential.isInitialized) await job()
  }
  finally {
    await credential.close()
  }
}
```

重复初始化或在关闭期间初始化会返回 `CONFLICT`。关闭后拒绝新调用，等待已进入的任务结束后才能关闭 RelDB。

<a id="create"></a>

### 登记和批准服务凭证 · `credential.create`、`credential.authorize`、`credential.setEnabled`

以下场景都假设凭证库已经初始化。先检查操作者权限及资产归属。新建时自动写入第 1 版，默认启用、未授权。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.create(input)` | 创建未授权凭证 | `CreateCredentialSchema` | `HaiResult<void>` | `await credential.create(input)` |
| `credential.authorize(id, authorized)` | 授予或撤销使用权 | `string, boolean` | `HaiResult<void>` | `await credential.authorize('reports', true)` |
| `credential.setEnabled(id, enabled)` | 暂停或恢复 | `string, boolean` | `HaiResult<void>` | `await credential.setEnabled('reports', false)` |

| 输入 | 规则与用途 |
| --- | --- |
| `id` / `service` / `purpose` | 必填。稳定凭证 ID、服务标识和用途标识，均匹配 `^[a-z0-9][a-z0-9._-]{0,95}$` |
| `name` / `target` | 必填。名称去除首尾空白后 1–120 个字符。目标 1–1024 个字符，使用时逐字匹配。两者都可见，禁止放口令。 |
| `value` | 必填。[六种输入形状](../data/credential.md#credential-value)由 `CredentialValueSchema` 校验。 |
| `validFrom` / `expiresAt` | 可选 Unix 毫秒整数。生效时间默认当前时刻，含起点。过期时间默认不限，不含终点，填写时须晚于生效时间和写入时刻。 |

#### 场景：创建报表库账号并单独授权

数据库管理员先在 PostgreSQL 创建只读账号。`password` 从安全输入取得。分别在创建和审批操作中调用下面两个函数。

```ts
import { credential } from '@h-ai/credential'

async function register(password: string) {
  const created = await credential.create({
    id: 'reports', name: 'Reports', service: 'postgresql',
    target: 'db.example.org:5432/reports', purpose: 'read',
    value: { type: 'password', username: 'reader', password },
  })
  if (!created.success) return created.error.code
  return 'reports'
}

async function approve() {
  const granted = await credential.authorize('reports', true)
  if (!granted.success) return granted.error.code
  return 'approved'
}
```

同一 ID 重复创建返回 `CONFLICT`。审批前调用 `use` 返回 `UNAVAILABLE`，审批后还需通过范围和有效期检查。

#### 场景：维护时暂停，结束后恢复或撤权

```ts
import { credential } from '@h-ai/credential'

async function changeAccess(action: 'pause' | 'resume' | 'withdraw') {
  const result = action === 'withdraw'
    ? await credential.authorize('reports', false)
    : await credential.setEnabled('reports', action === 'resume')
  if (!result.success) return result.error.code
  return action
}
```

`pause` 仅关闭 `enabled`，`resume` 仅恢复该开关。`withdraw` 清除 `authorized`，再次启用仍需重新审批。变更从下一次 `use` 生效，应用自行释放已建立的连接。

<a id="list"></a>

### 分页与组合筛选 · `credential.list`

按凭证 ID 升序分页。所有筛选先在数据库执行，每页保留各凭证完整的版本元数据。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.list(options?)` | 查询元数据 | `ListCredentialsSchema` · `page=1` · `pageSize=20` | `HaiResult<PaginatedResult<CredentialMetadata>>` | `await credential.list({ service: 'ldap' })` |

| 可选字段 | 含义 |
| --- | --- |
| `page` / `pageSize` | 从 1 开始的整数页码，每页 1–100 条。越界页返回空 `items` 和真实 `total`。 |
| `keyword` | 去掉首尾空白后最多 1024 个字符，空串忽略。匹配 ID、名称、服务、类型、目标或用途中的子串。`%` 和 `_` 按字面量匹配。 |
| `keywordIds` | 仅模块接收 `string[]`。有关键词时，业务侧可补充引用方命中的凭证 ID，与上面的文本匹配取并集。 |
| `id` / `service` / `type` / `target` / `purpose` | 精确匹配，与其余条件取交集。`type` 取上述六种类型之一。 |
| `enabled` / `authorized` | 独立布尔值，省略不限，`false` 分别筛选停用或未授权。 |
| `status` | 没有已到生效时间的版本为 `pending`。否则按已生效的最高版本号判断，依次为已吊销 `revoked`、已过期 `expired`、当前有效 `active`。与启停和授权独立。 |

#### 场景：查询已授权的报表凭证

```ts
import { credential } from '@h-ai/credential'

async function findReports(page = 1) {
  const result = await credential.list({
    page, pageSize: 20, keyword: 'reports', service: 'postgresql',
    type: 'password', purpose: 'read', enabled: true, authorized: true, status: 'active',
  })
  if (!result.success) return result.error.code
  const { items, total, pageSize } = result.data
  return { ids: items.map(item => item.id), total, hasNext: page * pageSize < total }
}
```

只有上面的 `reports` 时，`findReports()` 返回 `ids: ['reports']`、`total: 1`、`hasNext: false`。若有 23 条匹配，`findReports(2)` 返回 3 个 ID，`total` 仍为 23。见[响应样例](../data/credential.md#list-response)。

[试用凭证筛选和分页](https://framework.hai-infra.com/ui/table-toolbar/) 演示页只使用虚构的元数据。实际管理台请求按服务端返回的总数翻页，不要再对 `items` 切片。

<a id="use"></a>

### 按用途使用 · `credential.use`

应用先核实用户能否访问资产，再从可信资产记录读取完整范围。仅在服务端回调里使用明文。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.use(scope, consume)` | 在回调内使用 | `CredentialScope, (value, version) => Promise<HaiResult<T>>` | `HaiResult<T>` | `await credential.use(scope, connect)` |

`scope` 的 `id`、`service`、`target` 和 `purpose` 必须逐项完全匹配。回调的第二个参数是实际选中的版本号。

#### 场景：用报表库密码查询行数，用 GitLab Token 读取项目

使用上面已授权的 `reports`。第二个函数另需一个已授权的 `git-read`，`value.type` 选 `token`。`connect` 和 `list` 由业务侧提供，分别访问下列固定目标。

```ts
import type { HaiResult } from '@h-ai/core'
import { core, HaiCommonError } from '@h-ai/core'
import { credential } from '@h-ai/credential'

async function readReports(connect: (user: string, password: string) => Promise<HaiResult<number>>) {
  const result = await credential.use<number>({
    id: 'reports', service: 'postgresql', target: 'db.example.org:5432/reports', purpose: 'read',
  }, async value => value.type === 'password'
    ? connect(value.username, value.password)
    : core.err(HaiCommonError.VALIDATION_ERROR))
  if (!result.success) return result.error.code
  return result.data
}

async function readProjects(list: (token: string) => Promise<HaiResult<string[]>>) {
  const result = await credential.use<string[]>({
    id: 'git-read', service: 'gitlab', target: 'https://git.example.org', purpose: 'read',
  }, async value => value.type === 'token'
    ? list(value.token)
    : core.err(HaiCommonError.VALIDATION_ERROR))
  if (!result.success) return result.error.code
  return result.data
}
```

成功时得到行数或项目名称。将 `purpose` 改为 `write` 会返回 `UNAVAILABLE`，回调不会执行。连接池由应用按版本号更新。

<a id="rotation"></a>

### 轮换与吊销 · `credential.rotate`、`credential.revoke`

轮换只接收原 `id`、同类型的新 `value` 和可选时间。模块分配递增版本号，保持原授权和范围。吊销指定版本不可撤回。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.rotate(input)` | 新增同类型版本 | `RotateCredentialSchema` | `HaiResult<void>` | `await credential.rotate(input)` |
| `credential.revoke(id, version)` | 永久吊销指定版本 | `string, number` | `HaiResult<void>` | `await credential.revoke('reports', 1)` |

#### 场景：预置新密码并按版本号吊销

假设目前只有第 1 版。先在目标服务准备好新密码。下面的 `schedule` 将其安排在一小时后生效，有效期一天。需要吊销时，从管理台或 `list` 核对版本号，再单独调用 `revokeVersion`。

```ts
import { credential } from '@h-ai/credential'

async function schedule(password: string) {
  const validFrom = Date.now() + 3_600_000
  const saved = await credential.rotate({
    id: 'reports', value: { type: 'password', username: 'reader', password },
    validFrom, expiresAt: validFrom + 86_400_000,
  })
  if (!saved.success) return saved.error.code
  const page = await credential.list({ id: 'reports' })
  if (!page.success) return page.error.code
  return page.data.items[0]?.versions
}

async function revokeVersion(version: number) {
  const result = await credential.revoke('reports', version)
  if (!result.success) return result.error.code
  return version
}
```

| 时间或操作 | 下一次 `use` 的结果 |
| --- | --- |
| `schedule` 后，尚未到生效时间 | 列表顺序为 2、1，实际仍用第 1 版。 |
| 到达 `validFrom` | 使用第 2 版。 |
| 第 2 版生效后执行 `revokeVersion(2)` 或到达 `expiresAt` | 返回 `UNAVAILABLE`。不会回退到第 1 版。需另行轮换一版有效凭证。 |

<a id="key-usage"></a>

### 统计全库密钥引用 · `credential.keyUsage`

服务端合并当前进程已加载的密钥编号与版本表中的编号。当前写入编号排在第一位，其余编号升序排列。统计不受凭证列表的分页、启停或授权筛选影响，不读取 `payload`。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.keyUsage()` | 统计全库密钥引用 | `—` | [`HaiResult<CredentialKeyUsage[]>`](../data/credential.md#key-usage-result) | `await credential.keyUsage()` |

#### 场景：找出需要恢复配置的密钥

```ts
import { credential } from '@h-ai/credential'

async function missingKeys() {
  const result = await credential.keyUsage()
  if (!result.success) return result.error.code
  return result.data.filter(row => !row.configured).map(row => row.keyId)
}
```

例如 `v3` 仍有 7 个版本，但 `configured` 为 `false`。先按原编号恢复原密钥，再重新初始化服务。`configured: true` 只说明已加载该编号，不保证能解开历史版本。

<a id="reencrypt"></a>

### 用新密钥重加密历史版本 · `credential.reencrypt`

如果报表库的密码没变，只想移除旧加密密钥 `v1`，用 `reencrypt` 保留凭证 ID、版本号、密码和使用条件。更换报表库本身的密码时用 [`rotate`](#rotation) 新增版本。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `credential.reencrypt(input)` | 统计或改写一批版本 | `ReencryptCredentialsSchema`。`fromKeyId` 必填，`batchSize` 为 1–500 的整数，默认 100，`dryRun` 默认 `false`，`expected` 可选。 | [`HaiResult<CredentialReencryptionResult>`](../data/credential.md#reencryption-result) | `await credential.reencrypt({ fromKeyId: 'v1' })` |

仅供有权限的服务端维护任务调用。范围是当前数据库中引用 `fromKeyId` 的**所有版本**，包括尚未生效、已过期、已吊销以及未授权或停用凭证的版本。`dryRun: true` 只统计引用，不读取密文，也不验证旧密钥能否解密。实际写入固定使用 `activeKeyId`，来源与目标相同会返回 `INVALID_INPUT`。

确认执行时可把预览的目标编号和剩余数传给 `expected`，例如 `{ toKeyId: 'v2', remaining: 230 }`。`remaining` 是非负整数。模块核对写入编号，执行时在事务内锁定主记录后核对数量。任一条件变化返回 `CONFLICT`，本批不写入，需重新预览。省略 `expected` 时直接处理仍引用原编号的版本。

#### 场景：把旧密钥 v1 下的 230 个版本改用 v2

先按[配置步骤](../configuration/credential.md#key-rotation)让全部写入节点使用 `v2`，同时保留 `v1`。确认旧请求已结束。下面的任务先预览，再逐批提交，最后重新统计。

```ts
import { credential } from '@h-ai/credential'

async function reencryptV1() {
  const fromKeyId = 'v1'
  const preview = await credential.reencrypt({ fromKeyId, dryRun: true })
  if (!preview.success) return preview.error.code
  if (preview.data.toKeyId !== 'v2') return 'check-active-key'

  let remaining = preview.data.remaining
  while (remaining > 0) {
    const batch = await credential.reencrypt({
      fromKeyId, batchSize: 100, expected: { toKeyId: 'v2', remaining },
    })
    if (!batch.success) return batch.error.code
    remaining = batch.data.remaining
  }

  const check = await credential.reencrypt({ fromKeyId, dryRun: true })
  if (!check.success) return check.error.code
  return check.data.toKeyId === 'v2' ? check.data.remaining : 'check-active-key'
}
```

单个任务运行期间没有其他写入时，三批分别处理 100、100、30 个版本。`reencryptV1()` 返回 `0` 后，按[移除旧密钥的步骤](../configuration/credential.md#remove-old-key)验证服务。若返回 `check-active-key`，核对维护进程的写入编号。若返回 `CONFLICT` 或正数，先检查是否还有节点用 `v1` 写入。

每批独立提交。多个任务同时处理同一凭证时，模块加锁后复查原编号，已完成的版本不会重复写入。缺少原密钥或认证失败返回 `UNAVAILABLE`。发生冲突或数据库错误时，当前批次回滚，已提交批次保留。修复原因后用相同的 `fromKeyId` 重新执行，无需维护页码。

<a id="console"></a>

### 在管理台配置

1. 配置管理员打开 `/admin/credentials`，创建凭证并授权。读取、写入、授权、轮换、吊销分别对应 `credential:read`、`credential:write`、`credential:authorize`、`credential:rotate`、`credential:revoke`。
2. 用 `system:settings` 权限打开 `/admin/providers`，选择凭证 ID 并保存。用新的浏览器会话验证外部登录。
3. 点击凭证名称，核对引用方、版本和最近更新时间与更新人。抽屉按生效时间和过期时间刷新状态。主记录和各个版本分别返回 `createdAt`、`createdBy`、`updatedAt`、`updatedBy`。[授权前后示例](../data/credential.md#list-response)

展开筛选，可按服务、类型、用途、启停、授权、版本状态组合查询。提交或重置回到第 1 页。翻页和刷新保留已提交的条件。关键词也匹配引用方 ID 与名称。

```http
GET /api/credentials?page=1&pageSize=20&service=ldap&purpose=login&enabled=true&authorized=true&status=active
```

管理台接口要求 `credential:read`。布尔参数写 `true` 或 `false`，无效条件返回 HTTP 400。返回的 `data.items` 额外包含 `references`，列出引用该凭证的提供方 ID。

| 外部认证 | `service` / `purpose` | `type` | `target` |
| --- | --- | --- | --- |
| LDAP | `ldap` / `login` | `password` · `username` = Bind DN | `url` |
| OAuth2 / OIDC | `oauth2` / `login` | `clientSecret` | `tokenEndpoint` |

在 [IAM 配置](../configuration/iam.md#ldap) 用 `credentialRef` 引用凭证 ID。本地用户密码由 IAM 在 `hai_iam_users.password_hash` 保存单向摘要。登录验证、改密和重置均由 IAM 处理。需要给用户关联第三方服务时，由业务表保存用户 ID、凭证 ID 和授权范围。

<a id="console-keys"></a>

### 在凭证管理页重加密

1. 按[换钥步骤](../configuration/credential.md#key-rotation)切换所有写入节点。打开「凭证管理 → 加密密钥」。`credential:read` 可查看[全库统计](#key-usage)。点击凭证名称可查看每个版本的密钥编号。
2. 另有 `credential:reencrypt` 权限的管理员可以在有引用的历史密钥旁选择「预览重加密」。核对 `v1 → v2`、120 条凭证和 230 个版本。预览只统计数量。当前写入、配置缺失或零引用的编号不能发起任务。
3. 选择「开始重加密」，在确认框中再次核对并确认。如果启用了 IAM 再鉴别且选中了 `credential.reencrypt`，还需验证当前账号密码。首批提交 100 个版本后显示已提交 100 / 230、剩余 130。
4. 收起抽屉会继续执行。「本批结束后停止」保留已提交的批次。刷新或离开页面后不会再发送下一批，已发送的请求可能提交。遇到失败、网络中断、票据过期或 `CONFLICT`，先查看最新引用数，再预览并确认剩余版本。清零后按[移除旧密钥](../configuration/credential.md#remove-old-key)复查。管理台不会修改配置或删除密钥。

| 管理台接口 | 请求 | 结果 |
| --- | --- | --- |
| `GET /api/credentials/keys` | 无参数 | [密钥引用数组](../data/credential.md#key-usage-result) |
| `POST /api/credentials/reencrypt` | `{ "action": "preview", "fromKeyId": "v1" }` | 来源、目标、凭证数、剩余版本数、批量及单次票据 |
| 同上 | `{ "action": "confirm", "ticket": "…" }` | [本批进度](../data/credential.md#reencryption-result)，还有剩余时返回 `next` |
| 同上 | `{ "action": "continue", "ticket": "…" }` | 用 `next.ticket` 执行下一批，最后一批提交后复查引用 |

票据绑定当前操作者、会话与本批范围，有效期 120 秒，`expiresAt` 为 Unix 毫秒。预览票据只供首批确认使用。每次请求都要通过权限检查。多实例部署共享 IAM 票据缓存。审计记录编号、处理量和结果，不记录票据、密钥或凭证值。

[在 Progress 示例中试用预览、确认和停止](https://framework.hai-infra.com/ui/progress/)。示例只使用本地模拟数据。

### 失败时检查什么 · `HaiCredentialError`

- `NOT_INITIALIZED` / `CONFIG_ERROR` · 检查 RelDB、密钥环和启动顺序。
- `INVALID_INPUT` / `CONFLICT` · 检查字段、有效期、重复 ID 或重复初始化。
- `UNAVAILABLE` · 检查凭证 ID、授权、启停、范围、时间、吊销和旧密钥。
- `OPERATION_FAILED` · 用追踪编号定位存储或回调失败。避免记录 `value` 或密钥。
