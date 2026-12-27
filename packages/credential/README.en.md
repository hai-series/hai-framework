# @h-ai/credential

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Store server-side credentials for LDAP, OAuth2, PostgreSQL and GitLab. Authorize a service, target and purpose, then rotate versions without changing the credential ID.

[Framework home](../../README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/reldb](../reldb/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/credential @h-ai/reldb @h-ai/core
```

[Dependencies and setup order](../../docs/usage/function/credential.en.md#module-dependencies) · [Create and use a reporting credential](../../docs/usage/function/credential.en.md#quick-start)

## Configuration Reference

[Configure the server key](../../docs/usage/configuration/credential.en.md#first-key). Writes select a key by `activeKeyId`. Reads select the original key by the version’s `key_id`.

See the [configuration reference](../../docs/usage/configuration/credential.en.md) for configuration entry points, defaults, accepted values and when changes take effect. [When to rotate service credentials or encryption keys](../../docs/usage/configuration/credential.en.md#rotation-triggers)

[Check key usage · `credential.keyUsage`](../../docs/usage/function/credential.en.md#key-usage) · [`credential.reencrypt`](../../docs/usage/function/credential.en.md#reencrypt) · [Console workflow](../../docs/usage/function/credential.en.md#console-keys) · [Remove the old key](../../docs/usage/configuration/credential.en.md#remove-old-key)

## Features

| Task                          | Entry point                                                          | Guide                                                         |
| ----------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| Load and release the key ring | `credential.init`, `credential.close`                                | [Usage](../../docs/usage/function/credential.en.md#lifecycle) |
| Register, approve and suspend | `credential.create`, `credential.authorize`, `credential.setEnabled` | [Usage](../../docs/usage/function/credential.en.md#create)    |
| Page and filter metadata      | `credential.list`                                                    | [Usage](../../docs/usage/function/credential.en.md#list)      |
| Scoped access                 | `credential.use`                                                     | [Usage](../../docs/usage/function/credential.en.md#use)       |
| Rotation and revocation       | `credential.rotate`, `credential.revoke`                             | [Usage](../../docs/usage/function/credential.en.md#rotation)  |

[All APIs, parameters and examples](../../docs/usage/function/credential.en.md#api-reference)

## Data Structures

RelDB stores metadata and encrypted versions. Lists omit ciphertext. Usernames and client IDs are encrypted as well. `CredentialValueSchema` describes the object encrypted in `hai_credential_versions.payload`. [Sample rows](../../docs/usage/data/credential.en.md#record-example) · [Concurrent writes and lock waits](../../docs/usage/data/credential.en.md#write-locks) · [Payload layout](../../docs/usage/data/credential.en.md#payload)

## Development and Testing

The three database tests require Docker or Podman.

```bash
pnpm --filter @h-ai/credential typecheck
pnpm --filter @h-ai/credential lint
pnpm --filter @h-ai/credential build
pnpm --filter @h-ai/credential test
```

## License

Apache-2.0
