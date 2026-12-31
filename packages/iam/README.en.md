# @h-ai/iam

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Identity and access management through a unified `iam` object for authentication, sessions, authorization, and user management.

[Framework home](../../README.en.md) · [@h-ai/audit](../audit/README.en.md) · [@h-ai/cache](../cache/README.en.md) · [@h-ai/core](../core/README.en.md) · [@h-ai/credential](../credential/README.en.md) · [@h-ai/crypto](../crypto/README.en.md) · [@h-ai/reldb](../reldb/README.en.md) · [@h-ai/reach](../reach/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/cache @h-ai/iam @h-ai/crypto
```

[Dependencies and setup order](../../docs/usage/function/iam.en.md#module-dependencies) · [Start the identity service and verify a sign-in session](../../docs/usage/function/iam.en.md#quick-start)

## Configuration Reference

Generated projects define allowed sign-in methods, password rules, and session lifetimes in `config/_iam.yml`. At startup, the application reads the file and passes the settings object to `iam.init(config)`.

See the [configuration reference](../../docs/usage/configuration/iam.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

Initialize the authorization cache revision in shared Redis before the first production start. For a stuck writer registration, verify database transactions and replace the generation during maintenance. [Initialization and recovery](../../docs/usage/data/iam.en.md#iam-read-cache-recovery)

## Features

`iam.user.updateCurrentUser` · Profile updates by users and administrators merge `metadata` by key. Send `{ metadata: { theme: 'dark' } }` to keep other preferences or `{ metadata: { theme: null } }` to remove the theme. Profile updates reject `avatar` and `avatarUrl`. Use the dedicated upload endpoint for avatars.

On the server, use `iam.user.replaceAvatar` to change an avatar or `iam.user.deleteUser` to delete an account and retrieve its last avatar URL. After a successful commit, the app can remove the previous file from its own storage.

Password sign-in and reset try the original username first, then a unique email address or phone number. Whitespace and hyphens in phone numbers are optional.

OTP registration generates a separate username. `iam.user.inviteUser` validates the email or phone number selected by `passwordReset.mode` before creating an account.

`iam.user.deleteUser` removes the account, its role assignments and all its API keys in one transaction. If any step fails, the transaction rolls back.

Initialize an empty database with `iam.user.bootstrapAdministrator`. Use `iam.user.runAdminMutation` to check the grant, generation and optional lease before a protected transaction commits. Inactivity uses UTC database time.

For Core configuration updates, pass the validated settings to `iam.init` and preserve the `externalProviders` object reference.

| Task                                           | Entry point                                      | Guide                                                            |
| ---------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------- |
| Authenticate an account                        | `iam.auth.login`                                 | [Usage](../../docs/usage/function/iam.en.md#authentication)      |
| External sign-in and linking                   | `iam.auth.loginWithLdap`, `iam.auth.startOAuth2` | [Usage](../../docs/usage/function/iam.en.md#external-login)      |
| Enable providers and inspect the last operator | `iam.providers.list`, `iam.providers.save`       | [Usage](../../docs/usage/function/iam.en.md#provider-management) |
| Check permissions on the server                | `iam.authz.checkPermission`                      | [Usage](../../docs/usage/function/iam.en.md#authorization)       |
| Look up or revoke sessions                     | `iam.session.get`, `iam.session.deleteByUserId`  | [Usage](../../docs/usage/function/iam.en.md#sessions)            |
| Filter by authentication source                | `iam.user.listUsers`                             | [Usage](../../docs/usage/function/iam.en.md#users)               |

[All APIs, parameters and examples](../../docs/usage/function/iam.en.md#api-reference)

## Data Structures

RelDB stores accounts, roles, permissions and the lockout version. Shared Redis stores sessions, sign-in failure counts and one-time credentials. [See the data reference](../../docs/usage/data/iam.en.md)

## Development and Testing

Run these commands from the repository root.

Public examples import from `@h-ai/iam` and distinguish defaultable `IamConfigInput` from parsed `IamConfig`. Initialize server dependencies, check `HaiResult.success`, update sessions with their observed `version`, and reuse persistent notification idempotency keys. Strategy/repository examples marked as internal context do not define application deep imports. The checker verifies types only; Redis/database, LDAP and delivery behavior still require their integration tests. See the [JSDoc conventions (Chinese)](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

```bash
pnpm --filter @h-ai/iam typecheck
pnpm --filter @h-ai/iam lint
pnpm --filter @h-ai/iam build
pnpm --filter @h-ai/iam test
node scripts/check-module-jsdoc.mjs --package iam
```

## License

Apache-2.0
