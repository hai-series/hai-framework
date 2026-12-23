# @h-ai/credential Configuration

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.en.md)

[Quick start](../function/credential.en.md#quick-start) · [API reference](../function/credential.en.md#api-reference) · [Data structures](../data/credential.en.md) · [Settings and owners](#configuration-fields)

<a id="configuration-entry"></a>

## Configuration entry

The server uses the same key from `config/_credential.yml` to encrypt and decrypt a credential. **Writes select a key by `activeKeyId`. Reads look up the original key by the row’s `key_id`.** Call `credential.create` to save a credential and `credential.use` to use it after approval. See [how to store and read a reporting password](#first-key).

Core loads the file as `credential`. Connect RelDB first using a database password supplied by the deployment. IAM initializes the store automatically when keys are configured. Standalone services validate `core.config.get('credential')` and pass the result to [credential.init](../function/credential.en.md#lifecycle).

In the example apps, process variables take precedence over `.env.<mode>.local`, `.env.local`, `.env.<mode>`, `.env` and YAML, in that order. The launch scripts load dotenv files. `core.init` does not load them. Use a private server environment or a secret manager. Never use `PUBLIC_` or `VITE_` for keys.

<a id="configuration-fields"></a>

## Configuration reference

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `credential.activeKeyId` · `HAI_CREDENTIAL_ACTIVEKEYID` | String identifying an entry in `keys` | Required at initialization. Template value `v1` | `create`, `rotate` and `reencrypt` select this key and store its ID in `key_id`. Changing the setting alone leaves existing versions untouched. |
| `credential.keys` · `HAI_CREDENTIAL_KEYS` | Map of IDs to keys. Supply a JSON object in the environment | Required at initialization. Template value `{}` | Holds current and historical keys. `use` looks up the version’s `key_id`. A missing ID results in `UNAVAILABLE`. |
| `credential.keys.<id>` | Generate 32 independent random bytes per key, encoded as 44 standard Base64 characters ending in one `=` | Required for each ID in use | AES-256-GCM encryption and decryption. Keep the original bytes under each ID so existing records stay readable. |

IDs match `^[a-z0-9][a-z0-9._-]{0,95}$`. Names such as `v1` and `v2` are examples. See [sample rows](../data/credential.en.md#record-example) for the distinction between a credential ID, version number and key ID. [Payload layout](../data/credential.en.md#payload)

<a id="configuration-examples"></a>

## Configuration examples

<a id="first-key"></a>

### Store and read a reporting password with one key

For the `reports` credential, generate 32 random bytes once and encode them in Base64, for example with `randomBytes(32).toString('base64')` using `node:crypto` in Node.js. Save the result in the private server variable `HAI_CREDENTIAL_KEYS_V1`. Use the same value on every node connected to this database and preserve it across restarts.

Reference the key in `config/_credential.yml`.

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v1
keys:
  v1: '${HAI_CREDENTIAL_KEYS_V1}'
```

You choose the ID `v1`. At startup Core replaces `${HAI_CREDENTIAL_KEYS_V1}` with the variable’s value, so `keys.v1` holds the key. The database stores only its ID.

| Operation | How the module uses the configuration | Result |
| --- | --- | --- |
| [Store](../function/credential.en.md#create) | `credential.create` sees `activeKeyId: v1` and uses `keys.v1` to encrypt the entire `value`, including the username `reader` and its password. | The [version row](../data/credential.en.md#example-credential-version) stores `key_id = 'v1'` and the encrypted `payload`. |
| [Use](../function/credential.en.md#use) | After approval with `credential.authorize('reports', true)`, `credential.use` checks the scope and validity, looks up `keys.v1` using `key_id = 'v1'`, then verifies and decrypts `payload`. | The server callback receives `reader` and the original password to connect to the reporting database. |

Reconnect after a restart to verify the setup. When `activeKeyId` changes to `v2`, this row still needs `keys.v1` until you [re-encrypt it](#key-rotation). If that key is missing or incorrect, `use` returns `UNAVAILABLE` without invoking the callback.

The sample applications ship with `activeKeyId: v1` and `keys: {}`. Alternatively, leave the file unchanged and set `HAI_CREDENTIAL_KEYS='{"v1":"<BASE64_V1>"}'` on the server, substituting the same key. Choose one approach. With an empty map, IAM skips initialization and a direct call to `credential.init` returns `CONFIG_ERROR`.

<a id="rotation-triggers"></a>

### When to rotate

| Situation | What to replace | Action |
| --- | --- | --- |
| A PostgreSQL password expires, a GitLab token is about to expire or the LDAP bind account changes its password | Service credential | Prepare the value at the service and call [`credential.rotate`](../function/credential.en.md#rotation) for the same ID. Confirm activation and test the connection. |
| The key reaches your organization’s lifetime or approaches its usage limit | Store encryption key | Switch writes from `v1` to `v2` as described below. The operator sets the rotation policy. |
| Private settings leak, the key may have been copied or a departing key holder may retain a copy | Affected encryption keys and potentially exposed credentials | Revoke affected access first. Replace the key in a controlled environment. Revoke or replace old credentials at their services, store new versions with the new key and verify connectivity. Changing the key ID alone leaves exposed passwords valid. |

For criteria, see [OWASP key lifetimes and rotation](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html#key-lifetimes-and-rotation).

<a id="key-rotation"></a>

### Switch writes from v1 to v2

1. Preserve `v1`, generate an independent `v2` and distribute both to every node. Reinitialize all nodes with `activeKeyId: v1`.
2. Once all nodes can read both keys, change the active ID to `v2` and reinitialize. When overriding the entire map, include both keys in `HAI_CREDENTIAL_KEYS`. To use individual variables instead, remove the whole-map and active ID overrides and use this file.

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v2
keys:
  v1: '${HAI_CREDENTIAL_KEYS_V1}'
  v2: '${HAI_CREDENTIAL_KEYS_V2}'
```

3. Confirm that all writers, including background tasks, use `v2` and that pending writes with `v1` have finished. Verify that the approved `reports` credential still works. Changing the active ID affects subsequent writes only.
4. Keep both keys and run the [batch re-encryption example](../function/credential.en.md#reencrypt). Version 1 stays at version 1 and its `keyId` becomes `v2`. If a batch fails, keep `v1`, resolve the problem and retry. Direct edits to `key_id` break [authentication](../data/credential.en.md#payload-aad).

You can also [preview and run batches in the console](../function/credential.en.md#console-keys). Use [`credential.keyUsage()`](../function/credential.en.md#key-usage) to see reference counts and the key IDs actually loaded in the current process.

<a id="remove-old-key"></a>

### Remove v1 from the online configuration

Run `credential.reencrypt({ fromKeyId: 'v1', dryRun: true })` again. Confirm that `success` is `true`, `data.toKeyId` is `v2` and `data.remaining` is `0`. Check the connection with `credential.use` and make sure replicas serving reads have caught up. You can now remove `v1` from the online configuration.

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v2
keys:
  v2: '${HAI_CREDENTIAL_KEYS_V2}'
```

If `HAI_CREDENTIAL_KEYS` overrides the entire key map, remove `v1` there as well. Keep the original `v2` value, reinitialize every node and test the connection again. IAM provider hot reload leaves the key ring unchanged.

The operation updates only the current database. If older backups must remain recoverable, keep the old key separately with restricted access according to your recovery policy and test restoration.

For startup failures check RelDB, the active ID and encoding. For an unavailable version check its `keyId`, scope, authorization and validity. Log only error codes and trace IDs.
