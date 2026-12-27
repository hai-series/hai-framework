# @h-ai/credential Data Structures

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.en.md)

[Quick start](../function/credential.en.md#quick-start) · [API reference](../function/credential.en.md#api-reference) · [Configuration](../configuration/credential.en.md)

[Stored rows](#record-example) · [Payload layout](#payload) · [Additional authenticated data](#payload-aad) · [Page response](#list-response) · [Key usage](#key-usage-result) · [Re-encrypt versions](#reencryption-result)

Consider `reports`, a read-only account for a reporting database. A single `credential.create` transaction writes the credential and its first version. `credential.rotate` appends another version under the same ID. `credential.list` selects metadata only. `credential.use` checks the scope before decrypting the selected version.

`CredentialValueSchema` describes the entire `value` object before encryption into `hai_credential_versions.payload`. The module also copies `value.type` to `hai_credentials.kind` for filtering and validation. Usernames, client IDs and private keys have no separate plaintext columns.

## Database

`credential.init` prepares two tables through [RelDB](reldb.en.md). A dash in the SQL default column means there is no explicit default.

| Table | Purpose |
| --- | --- |
| [`hai_credentials`](#table-hai-credentials) | Record credential type, scope and authorization status. |
| [`hai_credential_versions`](#table-hai-credential-versions) | Store the encrypted payload, key ID and validity of each version. |

<a id="table-hai-credentials"></a>

### `hai_credentials`

Business records reference the stable `id`. The application sets the enabled and authorized flags at creation.

| Column | Type | Nullable | SQL default | Meaning | Example |
| --- | --- | --- | --- | --- | --- |
| `id` | `VARCHAR(96)` | No | — | Stable primary key referenced by applications. | `reports` |
| `name` | `VARCHAR(120)` | No | — | Display name in the console. | `Reports` |
| `service` | `VARCHAR(96)` | No | — | Service identifier supplied by the caller. | `postgresql` |
| `target` | `TEXT` | No | — | Exact target allowed for this credential. | `db.example.org:5432/reports` |
| `purpose` | `VARCHAR(96)` | No | — | Operation the caller is allowed to perform. | `read` |
| `kind` | `VARCHAR(32)` | No | — | Credential type copied from `value.type` on creation. | `password` |
| `enabled` | `INTEGER` | No | — | Set to `1` on creation and `0` when disabled. | `1` |
| `authorized` | `INTEGER` | No | — | Set to `0` on creation and `1` when authorized. | `0` |
| `created_at` | `BIGINT` | No | — | Creation time in Unix milliseconds. | `1800000000000` |
| `created_by` | `VARCHAR(255)` | Yes | — | User ID of the creator. | `admin-7` |
| `updated_at` | `BIGINT` | No | — | Last update in Unix milliseconds. | `1800000000000` |
| `updated_by` | `VARCHAR(255)` | Yes | — | User ID of the last operator. | `admin-7` |

The module reads the operator from `core.context.get().userId`. Without a user context the operator is `NULL`. Enabling, disabling and approval update the parent row. Rotation inserts a version. Revocation and re-encryption update existing versions. All three operations update the parent in the same transaction. Listing and use leave these fields unchanged.

<a id="write-locks"></a>

Rotation, revocation and re-encryption acquire write access before reading versions. On SQLite, an update that matches no rows waits for the other writer before the first read. This avoids upgrading a stale snapshot. PostgreSQL and MySQL lock the affected credential rows in primary key order. A lock timeout still returns a failure. The module does not replay the write.

<a id="record-example"></a>

#### Example · Register a read-only reporting account

The two rows below come from one `credential.create` call in SQLite. The password field contains the literal string `<demo>`. After validating `value` with `CredentialValueSchema`, the module serializes it with `JSON.stringify(value)`. The complete plaintext JSON below occupies **59 UTF-8 bytes**.

```text
{"type":"password","username":"reader","password":"<demo>"}
```

The parent row stores display data and scope. The version row links to that parent through `credential_id = reports`. Version 1 identifies this write. Both rows are shown before approval.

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

The composite primary key is `(credential_id, version)`. The foreign key `credential_id` references `hai_credentials.id`. All time columns use Unix milliseconds. Deleting the parent row cascades to its versions. Revocation records the time and operator and keeps the history.

The `hai_credential_versions_key_idx (key_id, credential_id, version)` index supports counting key references and selecting the next batch in credential ID and version order.

| Column | Type | Nullable | SQL default | Meaning | Example |
| --- | --- | --- | --- | --- | --- |
| `credential_id` | `VARCHAR(96)` | No | — | Primary key of the parent credential. | `reports` |
| `version` | `INTEGER` | No | — | Starts at `1` and increases on rotation. | `1` |
| `key_id` | `VARCHAR(96)` | No | — | ID of the key used to encrypt and read this version. | `v1` |
| `payload` | `TEXT` | No | — | Base64 of the IV, tag and ciphertext. MySQL uses `MEDIUMTEXT`. | [Full example and layout](#payload) |
| `valid_from` | `BIGINT` | No | — | Time from which the version is eligible. | `1800000000000` |
| `expires_at` | `BIGINT` | Yes | — | Expiry time. `NULL` means no expiry. | `NULL` |
| `revoked_at` | `BIGINT` | Yes | — | Revocation time. `NULL` means still unrevoked. | `NULL` |
| `created_at` | `BIGINT` | No | — | Creation time in Unix milliseconds. | `1800000000000` |
| `created_by` | `VARCHAR(255)` | Yes | — | User ID of the creator. | `admin-7` |
| `updated_at` | `BIGINT` | No | — | Last update in Unix milliseconds. | `1800000000000` |
| `updated_by` | `VARCHAR(255)` | Yes | — | User ID of the last operator. | `admin-7` |

<a id="example-credential-version"></a>

#### Example · Store the first reporting password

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

`version: 1` is the first password version. `key_id: "v1"` selects `keys.v1` for encryption and decryption. Rotating the password creates version 2, which still has `key_id: "v1"` if the write key is unchanged.

After [`credential.reencrypt`](../function/credential.en.md#reencrypt) moves this row to `v2`, `credential_id = reports` and `version = 1` remain unchanged. The module replaces `payload` with a fresh IV, tag and ciphertext, sets `key_id = v2` and updates `updated_at` and `updated_by` on both rows. Creation details, validity, revocation and approval remain intact.

<a id="payload"></a>

#### What is in `hai_credential_versions.payload`

The module encrypts with AES-256-GCM, joins three parts in the order below and encodes them as a single Base64 string. **The module handles all three parts. Configure only the [key and its ID](../configuration/credential.en.md#first-key).**

The 116 characters in the `reader` example decode to 87 bytes.

| Part | Size in this example | Purpose |
| --- | --- | --- |
| Initialization vector (IV) | First 12 bytes | A fresh random value for each write. Saving the same password twice produces different ciphertext. |
| Authentication tag (authTag) | Next 16 bytes | Checks that the key matches and the data is intact. Editing the expiry directly, for example, causes verification to fail. |
| Ciphertext | Remaining 59 bytes | The encrypted [original JSON](#record-example). Its length depends on `value`. |

Base64 decoding yields only these bytes. Recovering the username and password requires the key named by the version’s `key_id`. See [authenticated decryption in Node.js](https://nodejs.org/api/crypto.html#deciphersetauthtagbuffer).

<a id="payload-aad"></a>

#### Which columns the tag also authenticates

The module collects eight values in a fixed order, serializes the array with `JSON.stringify` and encodes it as UTF-8. AES-256-GCM takes these bytes as additional authenticated data (AAD). The module reconstructs AAD from the rows. It occupies no bytes in `payload`.

| Index | Source | Column order |
| --- | --- | --- |
| `0–3` | `hai_credentials` | `id`, `service`, `target`, `purpose` |
| `4–7` | `hai_credential_versions` | `version`, `key_id`, `valid_from`, `expires_at` |

This is the exact UTF-8 text for this record. Versions and times are JSON numbers. A missing expiry stays `null`.

```text
["reports","postgresql","db.example.org:5432/reports","read",1,"v1",1800000000000,null]
```

After authentication the module parses the JSON, validates it with `CredentialValueSchema` and checks `value.type === hai_credentials.kind`. If the key is missing, verification fails or the type differs, `credential.use` returns `HaiCredentialError.UNAVAILABLE` without invoking the callback. The temporary example key was discarded. Neither the list nor the admin API returns `payload`.

<a id="credential-value"></a>

#### `CredentialValueSchema`

These fields describe the decrypted `value`. Every type uses the [same binary layout](#payload). The table lists content fields in addition to `type`.

| type | Encrypted fields |
| --- | --- |
| `password` | `username`, `password` |
| `usernameToken` | `username`, `token` |
| `token` | `token` |
| `clientSecret` | `clientId`, `clientSecret` |
| `key` | `key` |
| `keyPair` | `privateKey`, `publicKey?`, `passphrase?` |

A trailing `?` marks an optional field. Every object requires `type` and rejects extra fields. `username` and `clientId` take 1–1024 characters, other content fields take 1–16384. Angle brackets mark redactions in these five other shapes.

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

## Files and runtime data

The server loads the key ring from [credential settings](../configuration/credential.en.md#configuration-fields). `credential.close` releases in-process references. The module maintains no separate cache or data files.

<a id="public-responses"></a>

## Public API responses

<a id="list-response"></a>

### List credentials by page · `credential.list`

After authorization run the [page query](../function/credential.en.md#list). Integer flags become booleans and times are Unix milliseconds.

Query parameters

```json schema=@h-ai/credential:ListCredentialsSchema
{
  "id": "reports",
  "page": 1,
  "pageSize": 20
}
```

Returned `result.data`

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

Here `admin-7` created the credential and `admin-9` approved it a minute later. The parent’s `updatedBy` is now `admin-9`. Version 1 still shows `admin-7` because approval leaves the encrypted value unchanged.

`items` holds the current page. `total` counts matching credentials. Each `versions` array is in descending version order and may start with a scheduled version. The `use` callback receives the decrypted `value` and the selected version number. Return only the business result.

<a id="key-usage-result"></a>

### Key usage · `credential.keyUsage`

Here is `data` from a successful [`credential.keyUsage()`](../function/credential.en.md#key-usage) call. Each row is a `CredentialKeyUsage`.

```json
[
  { "keyId": "v2", "active": true, "configured": true, "credentialCount": 65, "versionCount": 80 },
  { "keyId": "v0", "active": false, "configured": true, "credentialCount": 0, "versionCount": 0 },
  { "keyId": "v1", "active": false, "configured": true, "credentialCount": 120, "versionCount": 230 },
  { "keyId": "v3", "active": false, "configured": false, "credentialCount": 3, "versionCount": 7 }
]
```

`keyId` identifies the key. `active` marks the write key for this process. `configured` indicates that the key ID is loaded. `credentialCount` counts distinct credentials per key and `versionCount` counts all versions. Here `v1` covers 230 versions of 120 credentials, `v0` is unused and `v3` is missing. A credential can use several keys across versions, so adding credential counts can double count it.

<a id="reencryption-result"></a>

### Re-encryption progress · `credential.reencrypt`

Suppose 230 versions use `v1` and the active key is `v2`. A successful call to `credential.reencrypt({ fromKeyId: 'v1', batchSize: 100 })` returns this `CredentialReencryptionResult` in `data`.

```json
{
  "fromKeyId": "v1",
  "toKeyId": "v2",
  "processed": 100,
  "remaining": 130
}
```

`fromKeyId` and `toKeyId` identify the source and destination keys. `processed` counts versions committed by this call. `remaining` counts versions still using the source key. Three versions of one credential count as three. A preview before this batch would report `0` and `230` respectively. The response omits credential values, ciphertext and keys.
