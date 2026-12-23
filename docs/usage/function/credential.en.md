# @h-ai/credential API Reference

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/credential.en.md) · [Data structures](../data/credential.en.md)

[Page and filter](#list) · [Rotate and revoke](#rotation) · [Key usage](#key-usage) · [Re-encrypt versions](#reencrypt) · [Admin console](#console) · [Re-encrypt in the console](#console-keys) · [Payload layout](../data/credential.en.md#payload)

Store server-side credentials for LDAP, OAuth2, PostgreSQL and GitLab. Authorize a service, target and purpose, then rotate versions without changing the credential ID.

<a id="module-dependencies"></a>

## Dependencies

Connect RelDB first, then initialize credential and start consumers. IAM starts and closes the module when it finds a nonempty key ring and the host has not initialized it.

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Node.js | Encrypt and decrypt credentials on the server. | The server uses Node.js 22.23.4, 24.22.1, or 26.12.1 or a later release in the same major version. | Load the key ring on the server. |
| `@h-ai/core` | Read configuration and provide result types. | Installed with the module. | Initialize Core first for shared configuration. |
| `@h-ai/reldb` | Store metadata and encrypted versions. | Required. SQLite, PostgreSQL or MySQL. | Start RelDB first and close it after Credential. |

<a id="quick-start"></a>

## Quick start

Save as `demo.mts` and run `node demo.mts`. This example uses an in-memory database and ephemeral random values. In an application, load the key ring from [server configuration](../configuration/credential.en.md#first-key) and check the operator’s permissions before creation and approval.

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

Output `1` confirms that the server could use the first version. The examples below show where to call a database connector or GitLab client.

<a id="api-reference"></a>

## API Reference

Check `success` on each `HaiResult`. A successful `HaiResult<void>` has `undefined` data. A successful `reencrypt` returns [batch progress](../data/credential.en.md#reencryption-result). Check `error.code` and `error.traceId` on failure. Run these examples on the server.

<a id="lifecycle"></a>

### Load and release the key ring · `credential.init`, `credential.close`

For application-owned instances, initialize once after RelDB starts. IAM closes the instance if IAM started it.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.init(config)` | Initialize | `CredentialConfigSchema` | `HaiResult<void>` | `await credential.init(config)` |
| `credential.isInitialized` | Check readiness | `—` | `boolean` | `credential.isInitialized` |
| `credential.close()` | Wait for pending calls | `—` | `Promise<void>` | `await credential.close()` |

#### Scenario: Run one job in a standalone service

Prepare the [server keys](../configuration/credential.en.md#first-key) first. The caller has connected RelDB and supplies an asynchronous job.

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

Starting twice or during shutdown returns `CONFLICT`. Shutdown refuses new calls and waits for work already in progress. Close RelDB afterwards.

<a id="create"></a>

### Register and authorize a credential · `credential.create`, `credential.authorize`, `credential.setEnabled`

The remaining scenarios assume a running store. Check operator permissions and asset ownership first. Creation writes version 1, enabled and awaiting approval.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.create(input)` | Create an unapproved credential | `CreateCredentialSchema` | `HaiResult<void>` | `await credential.create(input)` |
| `credential.authorize(id, authorized)` | Grant or withdraw approval | `string, boolean` | `HaiResult<void>` | `await credential.authorize('reports', true)` |
| `credential.setEnabled(id, enabled)` | Pause or resume | `string, boolean` | `HaiResult<void>` | `await credential.setEnabled('reports', false)` |

| Field | Rules and purpose |
| --- | --- |
| `id` / `service` / `purpose` | Required. Stable credential ID, service and purpose. Each matches `^[a-z0-9][a-z0-9._-]{0,95}$` |
| `name` / `target` | Required. Trimmed display name of 1–120 characters and exact target of 1–1024 characters. Both are visible. Keep secrets out. |
| `value` | Required. `CredentialValueSchema` validates [six value shapes](../data/credential.en.md#credential-value). |
| `validFrom` / `expiresAt` | Optional Unix milliseconds. Start defaults to now, inclusive. End defaults to no expiry, exclusive when specified, and must be later than both start and write time. |

#### Scenario: Register a reporting account and approve it separately

A database administrator provisions a read-only PostgreSQL account first. Obtain `password` from secure input. Call these functions in separate registration and approval actions.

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

Duplicate IDs return `CONFLICT`. Until approved, `use` returns `UNAVAILABLE`. After approval, scope and validity checks still apply.

#### Scenario: Pause during maintenance, then resume or withdraw access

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

`pause` clears `enabled` and `resume` restores it. `withdraw` clears `authorized` and requires fresh approval even after resuming. Changes apply to the next `use`. The application closes existing connections.

<a id="list"></a>

### Page and filter metadata · `credential.list`

Filter in the database and page by credential ID in ascending order. Each item includes all its version metadata.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.list(options?)` | Query metadata | `ListCredentialsSchema` · `page=1` · `pageSize=20` | `HaiResult<PaginatedResult<CredentialMetadata>>` | `await credential.list({ service: 'ldap' })` |

| Optional field | Meaning |
| --- | --- |
| `page` / `pageSize` | Pages start at 1. Choose 1–100 items per page. Beyond the last page, `items` is empty and `total` is preserved. |
| `keyword` | Trimmed substring up to 1024 characters. Empty means no search. Matches ID, name, service, type, target or purpose. `%` and `_` are literal. |
| `keywordIds` | Module-only `string[]`. With a keyword, add credential IDs matched through related records to the text matches. |
| `id` / `service` / `type` / `target` / `purpose` | Exact matches combined with all other conditions. `type` accepts one of the six value types. |
| `enabled` / `authorized` | Independent booleans. Omit for either state. `false` selects disabled or unapproved records respectively. |
| `status` | `pending` if no version has started. Otherwise evaluate the highest started version in order of precedence, `revoked`, `expired`, then `active`. Independent of enablement and approval. |

#### Scenario: Find approved reporting credentials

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

With only `reports`, `findReports()` returns one ID, `total: 1` and `hasNext: false`. With 23 matches, `findReports(2)` returns three IDs and `total: 23`. See the [response](../data/credential.en.md#list-response).

[Try the filter and pagination demo](https://framework.hai-infra.com/ui/en/table-toolbar/) The demo uses fictional metadata. In the console, use the server total for paging and display `items` directly.

<a id="use"></a>

### Scoped access · `credential.use`

Check user access to the asset first, then read the scope from the trusted asset record. Keep plaintext within the server callback.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.use(scope, consume)` | Use inside a callback | `CredentialScope, (value, version) => Promise<HaiResult<T>>` | `HaiResult<T>` | `await credential.use(scope, connect)` |

All four scope fields must match exactly. The callback receives the selected version number as its second argument.

#### Scenario: Read a report count and list GitLab projects

Use the authorized `reports` entry above. For the second function, approve a separate `git-read` with `value.type` set to `token`. Supply application callbacks `connect` and `list` bound to the targets below.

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

Success returns a count or project names. Changing `purpose` to `write` returns `UNAVAILABLE` without invoking the callback. Use the version number to refresh application connection pools.

<a id="rotation"></a>

### Rotation and revocation · `credential.rotate`, `credential.revoke`

Rotation takes the original `id`, a new `value` of the same type and optional times. It assigns the next version and preserves scope and approval. Revocation permanently invalidates a specific version.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.rotate(input)` | Add a version of the same type | `RotateCredentialSchema` | `HaiResult<void>` | `await credential.rotate(input)` |
| `credential.revoke(id, version)` | Revoke a version permanently | `string, number` | `HaiResult<void>` | `await credential.revoke('reports', 1)` |

#### Scenario: Schedule a password and revoke by version

Start with version 1 and prepare a new password at the target service. `schedule` starts it in one hour for one day. Before separately calling `revokeVersion` confirm the exact version number in the console or `list`.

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

| Time or action | Next `use` |
| --- | --- |
| After `schedule`, before activation | List order is 2, 1. The callback receives version 1. |
| At `validFrom` | Use version 2. |
| After activation, call `revokeVersion(2)` or reach `expiresAt` | Returns `UNAVAILABLE`. Version 1 stays superseded. Rotate to a new valid version. |

<a id="key-usage"></a>

### Count references across the database · `credential.keyUsage`

The server combines key IDs loaded by this process with IDs referenced by stored versions. The current write key comes first, followed by the other IDs in ascending order. This query ignores list filters and pagination and never reads `payload`.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.keyUsage()` | Count references across the database | `—` | [`HaiResult<CredentialKeyUsage[]>`](../data/credential.en.md#key-usage-result) | `await credential.keyUsage()` |

#### Scenario: Find missing keys

```ts
import { credential } from '@h-ai/credential'

async function missingKeys() {
  const result = await credential.keyUsage()
  if (!result.success) return result.error.code
  return result.data.filter(row => !row.configured).map(row => row.keyId)
}
```

If seven versions use `v3` and `configured` is `false`, restore the original key under that ID and reinitialize the service. A configured ID alone does not prove that old versions can be decrypted.

<a id="reencrypt"></a>

### Re-encrypt existing versions · `credential.reencrypt`

If the reporting password is unchanged and you want to retire `v1`, use `reencrypt` to keep the credential ID, version, password and access rules intact. Use [`rotate`](#rotation) to save a new password as another version.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `credential.reencrypt(input)` | Count references or rewrite one batch | `ReencryptCredentialsSchema`. Required `fromKeyId`, integer `batchSize` from 1 to 500 (default 100), `dryRun` defaults to `false`. Optional `expected`. | [`HaiResult<CredentialReencryptionResult>`](../data/credential.en.md#reencryption-result) | `await credential.reencrypt({ fromKeyId: 'v1' })` |

Run this only in an authorized server maintenance task. It covers **every version** in this database using `fromKeyId`, including scheduled, expired and revoked versions and credentials that are disabled or lack approval. `dryRun: true` counts references without reading payloads or checking whether the old key works. Writes always use `activeKeyId`. A write with the same source and destination ID returns `INVALID_INPUT`.

To bind a batch to a preview, pass `expected` with a target ID and a nonnegative integer count, for example `{ toKeyId: 'v2', remaining: 230 }`. The module checks the write key and verifies the count after locking the parent rows in the transaction. A mismatch returns `CONFLICT` with no writes in that batch. Preview again. Omit `expected` to process versions still using the source ID without the preview check.

#### Scenario: Move 230 versions from v1 to v2

Follow the [configuration steps](../configuration/credential.en.md#key-rotation) to switch every writer to `v2` while keeping `v1` available. Wait for outstanding writes with the old key to finish. The task previews the count, commits each batch, then checks the count again.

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

With one worker and no other writes, the three batches process 100, 100 and 30 versions. Once `reencryptV1()` returns `0`, follow the [key removal steps](../configuration/credential.en.md#remove-old-key). For `check-active-key`, verify the maintenance process’s active key. For `CONFLICT` or a positive number, check for nodes still writing with `v1`.

Each batch commits separately. Concurrent tasks lock the affected credentials and recheck the source ID so completed versions are skipped. A missing key or failed authentication returns `UNAVAILABLE`. A failure rolls back the current batch, including on conflict or database error. Earlier commits remain. After resolving the problem, run again with the same `fromKeyId`. No page number is needed.

<a id="console"></a>

### Admin console

1. Open `/admin/credentials`, create a credential and approve its use. Permissions for reading, writing, approving, rotating and revoking are `credential:read`, `credential:write`, `credential:authorize`, `credential:rotate` and `credential:revoke`.
2. With `system:settings`, open `/admin/providers`, select the credential ID and save. Verify login in a new browser session.
3. Select the name to review references, versions, the last change and its operator. The drawer updates statuses at activation and expiry. The credential and each version return `createdAt`, `createdBy`, `updatedAt` and `updatedBy`. [Example before and after approval](../data/credential.en.md#list-response)

Expand filters for service, type, purpose, enablement, approval and version status. Submit or reset to return to page 1. Paging and reload keep applied criteria. Keywords also match provider IDs and names.

```http
GET /api/credentials?page=1&pageSize=20&service=ldap&purpose=login&enabled=true&authorized=true&status=active
```

The console endpoint requires `credential:read`. Use `true` or `false` for boolean parameters. Invalid queries return HTTP 400. Each `data.items` entry adds `references` listing provider IDs.

| Provider | `service` / `purpose` | `type` | `target` |
| --- | --- | --- | --- |
| LDAP | `ldap` / `login` | `password` · `username` = Bind DN | `url` |
| OAuth2 / OIDC | `oauth2` / `login` | `clientSecret` | `tokenEndpoint` |

Set `credentialRef` to the credential ID in [IAM settings](../configuration/iam.en.md#ldap). IAM stores a one-way local password hash in `hai_iam_users.password_hash` and handles verification, changes and resets. For user access to third-party services store user ID, credential ID and scope in an application relation.

<a id="console-keys"></a>

### Re-encrypt in the admin console

1. [Switch all writers](../configuration/credential.en.md#key-rotation) before starting. Open **Credentials → Encryption keys**. With `credential:read` you can view [database-wide counts](#key-usage). Select a credential name to see the key ID for each version.
2. With `credential:reencrypt` as well, select **Preview re-encryption** on a previous key with references. Verify `v1 → v2`, 120 credentials and 230 versions. The preview counts references only. Current, missing and unused keys have no action.
3. Select **Start re-encryption**, review the dialog and confirm. If IAM reauthentication is enabled for `credential.reencrypt`, verify your current password. After the first commit the panel shows 100 / 230 versions committed and 130 remaining.
4. Closing the drawer keeps processing. **Stop after this batch** preserves committed batches. Refreshing or leaving the page stops new requests. An in-flight request can still commit. After a failure, interrupted connection, expired ticket or `CONFLICT`, check fresh counts, preview and confirm the remainder. Follow the [key removal checks](../configuration/credential.en.md#remove-old-key) after the count reaches zero. The console never edits configuration or deletes keys.

| Console endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/credentials/keys` | No parameters | [Key usage array](../data/credential.en.md#key-usage-result) |
| `POST /api/credentials/reencrypt` | `{ "action": "preview", "fromKeyId": "v1" }` | Source, target, credential count, versions remaining, batch size and a single-use ticket |
| Same endpoint | `{ "action": "confirm", "ticket": "…" }` | [Batch progress](../data/credential.en.md#reencryption-result) and `next` if work remains |
| Same endpoint | `{ "action": "continue", "ticket": "…" }` | Use `next.ticket` for each subsequent batch. The server checks the count after the final commit. |

Each single-use ticket is bound to the operator, session and batch scope for 120 seconds. `expiresAt` is in Unix milliseconds. The preview ticket is only valid for confirmation. Every request checks permissions. Multiple instances must share the IAM ticket cache. Audit events include IDs, counts and outcomes. They omit tickets, keys and credential values.

[Try previewing, confirming and stopping in the Progress demo](https://framework.hai-infra.com/ui/en/progress/). It uses local sample data only.

### Troubleshooting · `HaiCredentialError`

- `NOT_INITIALIZED` / `CONFIG_ERROR` · Check RelDB, key ring and initialization order.
- `INVALID_INPUT` / `CONFLICT` · Check fields, validity, duplicate IDs and repeated initialization.
- `UNAVAILABLE` · Check ID, approval, enablement, scope, timing, revocation and historical keys.
- `OPERATION_FAILED` · Use the trace ID to diagnose storage or callback failures. Never log `value` or keys.
