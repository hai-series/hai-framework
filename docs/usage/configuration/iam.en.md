# @h-ai/iam Configuration

[简体中文](iam.md) · [English](iam.en.md) · [日本語](iam.ja.md) · [README](../../../packages/iam/README.en.md)

[Quick start](../function/iam.en.md#quick-start) · [API reference](../function/iam.en.md#api-reference) · [Data structures](../data/iam.en.md) · [Settings and owners](#configuration-fields) · [Policy scenarios](identity.en.md)

## Configuration entry

Generated projects with IAM enabled store settings in `config/_iam.yml` in the server workspace. Startup loads the file through `core.init({ configDir: './config', configSchemas: { iam: IamConfigSchema } })`, reads `core.config.getOrThrow('iam')`, and passes the settings and runtime dependencies to `iam.init()`. Initialize RelDB and Cache first. IAM reuses Crypto or initializes it when needed. Accept requests after initialization succeeds. [Provider changes](#ldap) can take effect at runtime. Other settings require IAM to be initialized again. [Dependencies and startup order](../function/iam.en.md#module-dependencies)

Before starting IAM for the first time in production, initialize the permission read cache generation in shared Redis. [Initialization and recovery](../data/iam.en.md#iam-read-cache-recovery)

Core overlays the YAML with a JSON setting in `HAI_IAM` or individual `HAI_IAM_*` variables. Within a single source it applies whole objects before individual fields. For example, `HAI_IAM_SESSION_MAXAGE=1800` sets `session.maxAge` to 1,800 seconds. It then expands any remaining `${VAR}` placeholders and validates types. The process environment takes precedence over environment files. Reference an LDAP bind account through its service credential ID. [Environment sources and precedence (Chinese)](runtime.en.md#sources)

If schema validation fails in `iam.init()`, it returns `CONFIG_ERROR`. Check `error.ext.fields` for the rejected field paths and the server log's `issues` array for the corresponding errors. The browser obtains available login methods and page settings through the initialized client's `client.iam.auth.publicConfig()`. The host still verifies sessions and permissions for protected routes. [Public settings and authentication](../function/iam.en.md#authentication)

<a id="configuration-fields"></a>

## Configuration reference

The tables show framework defaults. Fields with defaults can be omitted. The listed password and session defaults apply when either whole section is absent. The CLI can write different values. For example, its regular template disables OTP sign-in and account lockout and relaxes password character requirements. Check the target service's file and environment overrides.

<a id="configuration-examples"></a>

Merge the relevant snippet into the server's `config/_iam.yml` and verify the workflow as described in that section.

### `login`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `login.password` | Boolean | `true` | Enables ordinary password sign-in. |
| `login.otp` | Boolean | `true` | Enables the OTP switch. The `otp` object and at least one working delivery channel are also required. |
| `login.apikey` | Boolean | `false` | Enables API key verification, sign-in, and key management. Applications authorize key management operations. |

### `register`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `register.enabled` | Boolean | `true` | Permits public registration and first-time OTP registration. Existing users keep their enabled sign-in methods and administrators can still create accounts. First-time OTP registration generates a username independent of the email address or phone number. |
| `register.defaultAccountStatus` | `active` or `dormant` | `active` | Initial status for public registration, first-time OTP registration, and new external accounts. An administrator must activate a dormant account before it can sign in. |

<a id="password"></a>

### Password policy

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `password.minLength` | Integer from 1 to `password.maxLength` | `8` | Minimum length of newly set passwords, measured by JavaScript string length. |
| `password.maxLength` | Integer from `password.minLength` to 256 | `128` | Maximum length of newly set passwords. |
| `password.requireUppercase` | Boolean | `true` | Requires an ASCII uppercase letter in a new password. |
| `password.requireLowercase` | Boolean | `true` | Requires an ASCII lowercase letter in a new password. |
| `password.requireNumber` | Boolean | `true` | Requires a digit from 0 to 9 in a new password. |
| `password.requireSpecialChar` | Boolean | `false` | Requires supported punctuation, such as `!` or `#`. |
| `password.minCharacterClasses` | Integer, 0–4 | `0` | Minimum number of uppercase, lowercase, digit and punctuation classes represented. Applies alongside individual requirements. |
| `password.expirationDays` | Nonnegative integer, days | `0` | Lifetime from the last password change. Zero disables expiration. After expiration, the user renews the password before signing in. |
| `password.preventSamePassword` | Boolean | `false` | Rejects reuse of the current password. Expiration or mandatory first-change policies also reject reuse. |
| `password.requireInitialChange` | Boolean | `false` | Marks administrator-created or administrator-reset passwords for a mandatory change before establishing a session. |

### `otp`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `otp` | Object | Required to use OTP sign-in. `{}` suffices. | Creates the OTP strategy. |
| `otp.email` | Boolean | `true` | Allows email delivery with `onOtpSendEmail` or the Reach `otp_email` template. |
| `otp.sms` | Boolean | `true` | Allows SMS delivery with `onOtpSendSms` or the Reach `otp_sms` template. |
| `otp.length` | Integer, 4–8 digits | `6` | Number of digits in each code. |
| `otp.expiresIn` | Integer, at least 60 seconds | `300` | Code lifetime from issuance. |
| `otp.maxAttempts` | Positive integer | `3` | Verification attempts per issued code. When exhausted, the user needs a new code. |
| `otp.resendInterval` | Integer, at least 30 seconds | `60` | Minimum time between codes for the same normalized contact. The cooldown continues after the code is used. |

For email code delivery and initial password setup together, see the [email OTP and invitation example](#example-email-otp-invite).

<a id="ldap"></a>

### `externalProviders`

Pass the configuration loaded by Core to `iam.init` and preserve the `externalProviders` object reference to watch provider changes in `_iam.yml`. Invalid updates leave the last valid file settings in use. Each read merges [database settings](../data/iam.en.md#table-hai-iam-auth-providers) by ID, giving database fields precedence.

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `externalProviders` | Object keyed by provider ID | `{}` | Define sign-in options. Choose each `<id>` to match `^[a-z0-9][a-z0-9._-]{0,95}$`. |
| `externalProviders.<id>.kind` | `ldap` / `oauth2` | Required | Choose the sign-in protocol. |
| `externalProviders.<id>.label` | String, 1–80 characters | Required | Name shown on the sign-in page. |
| `externalProviders.<id>.enabled` | Boolean | `true` | Database `enabled` inherits the file value when `NULL`. Use `0` to disable or `1` to enable. Disabling hides the option and rejects new sign-ins, callbacks and linking. Existing sessions and links remain. |
| `externalProviders.<id>.credentialRef` | Credential ID with the same format as `<id>` | Required for LDAP. For OAuth2 specify this or `clientId` | Select a `password` for LDAP or a `clientSecret` for a confidential OAuth2 client. |

#### LDAP directory

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `externalProviders.<id>.url` | `ldap://` / `ldaps://` | Required | Directory URL matching the credential target. |
| `externalProviders.<id>.searchBase` | String | Required | Base DN for user searches. |
| `externalProviders.<id>.identityAttribute` | `entryUUID` / `objectGUID` | `entryUUID` | Read an immutable entry ID. Use `objectGUID` for Active Directory. |
| `externalProviders.<id>.searchFilter` | String · `{{username}}` | `(uid={{username}})` | Include the placeholder for the escaped username. Exactly one entry must match. |
| `externalProviders.<id>.usernameAttribute` | String | `uid` | Username used for collision checks and account creation. |
| `externalProviders.<id>.emailAttribute` | String | `mail` | Email attribute requested from the directory. IAM preserves local recovery contacts. |
| `externalProviders.<id>.displayNameAttribute` | String | `cn` | Display name for new accounts. |
| `externalProviders.<id>.useTls` | Boolean | `false` | When `true`, the default client uses StartTLS for `ldap://`. `ldaps://` already uses TLS. |
| `externalProviders.<id>.connectTimeout` | Integer, at least 1000 ms | `5000` | Connection and operation timeout for the default client. |

#### OAuth2 / OIDC

Use HTTPS. HTTP is allowed only for `localhost`, `127.0.0.1` and `[::1]`. Each endpoint accepts up to 2048 characters. Omit user information, query strings and fragments from endpoints and LDAP URLs.

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `externalProviders.<id>.issuer` | Endpoint URL | Required | Authorization server issuer identifier. |
| `externalProviders.<id>.authorizationEndpoint` | Endpoint URL | Required | Browser destination for authorization. |
| `externalProviders.<id>.tokenEndpoint` | Endpoint URL | Required | Exchange the code for tokens here. Match the credential target. |
| `externalProviders.<id>.redirectUri` | Endpoint URL | Required | Application callback registered with the provider. |
| `externalProviders.<id>.clientId` | String, 1–256 characters | Required without `credentialRef` | ID of a public client. Confidential clients read both ID and secret from the credential. |
| `externalProviders.<id>.clientAuth` | `basic` / `post` | `basic` | Send client credentials using HTTP Basic or form fields. |
| `externalProviders.<id>.scope` | Space-separated, up to 1024 characters | `openid profile` | Use OIDC when `openid` is present and plain OAuth2 otherwise. |
| `externalProviders.<id>.jwksUri` | Endpoint URL | Required for OIDC | Fetch public keys to verify ID token signatures. |
| `externalProviders.<id>.userInfoEndpoint` | Endpoint URL | Required for plain OAuth2 | Read the profile. With OIDC this can supplement ID token claims. |
| `externalProviders.<id>.subjectAttribute` | String, 1–96 characters | `sub` | Stable subject field for plain OAuth2. OIDC always uses `sub`. |
| `externalProviders.<id>.usernameAttribute` | String, 1–96 characters | `preferred_username` | Username field for collision checks and account creation. |

See the [LDAP](../data/iam.en.md#provider-settings-ldap) and [OAuth2](../data/iam.en.md#provider-settings-oauth2) examples for the stored JSON.

<a id="example-ldap"></a>

#### Offer the company directory and GitLab on one sign-in page

First [register and authorize the credentials](../function/credential.en.md#console). Use `staff-bind` for the bind DN and password and `git-client` for the client ID and secret. Add this to `config/_iam.yml` and replace the URLs, search base and callback. The application chooses `staff` and `git` as provider IDs.

```yaml schema=@h-ai/iam:IamConfigSchema
externalProviders:
  staff:
    kind: ldap
    label: Staff
    credentialRef: staff-bind
    url: ldaps://directory.example.org
    searchBase: ou=people,dc=example,dc=org
    identityAttribute: entryUUID
  git:
    kind: oauth2
    label: GitLab
    credentialRef: git-client
    issuer: https://git.example.org
    authorizationEndpoint: https://git.example.org/oauth/authorize
    tokenEndpoint: https://git.example.org/oauth/token
    userInfoEndpoint: https://git.example.org/api/v4/user
    clientAuth: post
    scope: read_user
    subjectAttribute: id
    usernameAttribute: username
    redirectUri: https://app.example.org/auth/login
```

Reload the sign-in page to see Staff and GitLab. Disable `staff` in External authentication. The next `iam.getPublicConfig()` returns only `git` in `externalProviders`. Removing the override restores Staff. [Sign-in and linking](../function/iam.en.md#external-login)

### `apikey`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `apikey.maxKeysPerUser` | Positive integer | `10` | Maximum number of stored keys per user. |
| `apikey.defaultExpirationDays` | Nonnegative integer, days | `0` | Default validity for a new key. Zero means no expiration. |
| `apikey.prefix` | String | `hai_` | Visible prefix of new keys. Use an application identifier. |

### `passwordReset` and `initialCredentials`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `passwordReset.enabled` | Boolean | `true` | Enables password recovery when a custom delivery callback or the corresponding Reach template is available. |
| `passwordReset.mode` | `email` or `phone` | `email` | The default sender uses the account's email or phone and selects `password_reset` or `password_reset_sms` respectively. |
| `passwordReset.resetUrl` | Absolute HTTP(S) URL | Optional | The default sender adds the token as the `token` query parameter. If omitted, the `resetUrl` template variable contains the token itself. |
| `passwordReset.tokenExpiresIn` | Integer, at least 300 seconds | `3600` | Token lifetime for password recovery and initial password invitations. |
| `passwordReset.maxAttempts` | Positive integer | `3` | Submissions allowed per valid reset token. A failed password-policy check counts as an attempt. |
| `initialCredentials.enabled` | Boolean | `false` | Allows an administrator to send a one-time password setup invitation. Password recovery and a delivery channel for the account are required. Before creating the account, IAM validates the normalized email address or phone number required by `passwordReset.mode`. |

<a id="example-email-otp-invite"></a>

#### Sign in by email code and send a password setup invitation

Set up a Reach email provider and its `otp_email` and `password_reset` templates, then pass the initialized Reach module to IAM. Applications with their own email delivery can supply the corresponding callbacks.

```yaml schema=@h-ai/iam:IamConfigSchema
login: { password: true, otp: true }
register: { enabled: false }
otp: { email: true, sms: false, expiresIn: 300, resendInterval: 60 }
initialCredentials: { enabled: true }
passwordReset: { enabled: true, mode: email, resetUrl: https://app.example.invalid/auth/reset-password }
```

Replace the reset URL with the actual application page. Check that public settings enable email OTP, recovery and invitations. Sign in with a code for a unique, registered test address. Then invite a test user through the authorized management feature and verify they can open the password setup page and use the token once. [OTP and notification integration](../function/iam.en.md#authentication)

### `captcha` and `security`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `captcha.enabled` | Boolean | `false` | Enables the ALTCHA challenge for password, OTP and LDAP sign-in, self-registration, code issuance, password reset requests, and password renewal. |
| `captcha.ttlSeconds` | Integer, 1–600 seconds | `120` | Lifetime of a single-use challenge. |
| `captcha.cost` | Integer, 100–50,000 | `5000` | ALTCHA work factor per calculation. |
| `captcha.maxCounter` | Integer, 1–2,000 | `100` | Upper bound for the random ALTCHA solution counter. |
| `security.lockoutEnabled` | Boolean | `true` | Counts account-level failures and enables temporary lockout. Turning it off bypasses past locks. |
| `security.failureWindow` | Integer, 1–31,536,000 seconds | `86400` | Fixed counting window starting at the first failure. |
| `security.maxLoginAttempts` | Positive integer | `5` | Number of failures in the window that locks the account. Wrong password, LDAP and issued-code OTP attempts share the account policy. |
| `security.lockoutDuration` | Integer, at least 60 seconds | `900` | Length of the lockout after reaching the threshold. |

All nodes share account lockout state in Redis. Authentication protected by this policy fails when Redis cannot read or write that state. In production, use the same Redis with reliable persistence and `noeviction` on every node. [See how counting, lockout and password reset work](../data/iam.en.md#cache-iam-login-failures)

<a id="login-access"></a>

### `loginAccess`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `loginAccess.enabled` | Boolean | `false` | Restricts establishment of new login sessions. The Serv or Kit host configures request access for signed-in users. |
| `loginAccess.allowIps` | Array of IPv4, IPv6 or CIDR strings, at most 1,000 entries | `[]` | A nonempty list requires a matching trusted address. |
| `loginAccess.denyIps` | Array of IPv4, IPv6 or CIDR strings, at most 1,000 entries | `[]` | Rejects matching addresses before applying the allowlist. Setting either address list also requires a trusted source address. |
| `loginAccess.timezone` | IANA timezone string | `UTC` | Interprets sign-in windows using the server clock. |
| `loginAccess.windows` | Object array, at most 100 entries | `[]` | Time windows that allow sign-in. An empty array allows any time. |
| `loginAccess.windows[].days` | 1–7 integers, each from 1 to 7 | Required for each window | Starting days, Monday 1 to Sunday 7. |
| `loginAccess.windows[].start` | `HH:mm`, 00:00–23:59 | Required for each window | Inclusive start time. |
| `loginAccess.windows[].end` | `HH:mm`, 00:00–23:59, different from `start` | Required for each window | Exclusive end time. An earlier time ends the window after midnight. |

<a id="example-login-access"></a>

#### Allow new sign-ins on the corporate network during office hours

Replace the sample subnet with the actual entry subnet and verify the host's trusted proxy configuration. You can apply a separate host policy to requests made within existing sessions.

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  allowIps: [192.0.2.0/24]
  denyIps: [192.0.2.20]
  timezone: Asia/Shanghai
  windows:
    - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
```

Sign in on a weekday morning from an allowed address. Try again from a denied source or outside the window and expect `LOGIN_ACCESS_DENIED`. Verify the boundaries with the same test account. The window includes 09:00 and excludes 18:00. [Test an overnight sign-in window](identity.en.md#windows)

### `reauthentication`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `reauthentication.enabled` | Boolean | `false` | Enables reauthentication for selected sensitive operations. The current session holder verifies their password to obtain a one-time ticket. |
| `reauthentication.operations` | At most 1,000 strings of 1–128 characters after trimming | `[]` | Operation IDs from the file. The effective list also includes sensitive operations assigned in the RBAC database. |
| `reauthentication.ttlSeconds` | Integer, 1–900 seconds | `300` | Ticket lifetime. Each ticket is bound to the current session, user and operation. |

<a id="example-sensitive-operation"></a>

#### Verify an administrator's password before deleting a user

Use an application that integrates the `iam.users.delete` guard. Use the same operation ID for the server guard and the client reauthentication flow.

```yaml schema=@h-ai/iam:IamConfigSchema
reauthentication:
  enabled: true
  operations: [iam.users.delete]
  ttlSeconds: 120
```

Use an authorized test administrator and a test user. A request without a ticket should fail. After the administrator confirms their password, the specified operation can consume the ticket once within two minutes. The host continues to deny requests without permission. [Reauthentication API](../function/iam.en.md#authentication)

<a id="session"></a>

### Sessions

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `session.maxAge` | Integer, at least 60 seconds | `86400` | Default access lifetime for new sessions. Trusted server code can override it when creating a session. Sliding expiry and refresh use that session's own lifetime. |
| `session.refreshTokenMaxAge` | Integer, at least 3,600 seconds | `604800` | Lifetime of each issued refresh token. An expired access token can still be refreshed during the other applicable lifetimes. |
| `session.sliding` | Boolean | `true` | Enables activity-based extension of access expiry. |
| `session.touchMinInterval` | Nonnegative integer, seconds | `5` | Minimum interval between sliding renewal writes. Applies only with `sliding: true` and `idleTimeout: 0`. Set to 0 to write each change in activity time. |
| `session.singleDevice` | Boolean | `false` | Allows one active session per account when enabled. |
| `session.singleDeviceMode` | `replace` or `reject` | `replace` | In single-session mode, replaces the prior session or keeps it and rejects the new sign-in. |
| `session.maxSessions` | Integer, 0–10,000 | `0` | Global active-session cap per user, including sessions that can still refresh. Zero disables the cap. |
| `session.terminalLimits` | Object keyed by `web`, `app`, `desktop`, `api`, with integer values from 1 to 10,000 | `{}` | Per-terminal caps. An empty object disables grouping. A nonempty object blocks new sessions in unlisted groups. Ordinary sign-ins default to `web` and API key sign-ins default to `api`. |
| `session.terminalLimitMode` | `reject` or `replace` | `reject` | In multi-session mode, reject a new sign-in at the terminal cap or replace the oldest session in the same group. The global cap still applies. |
| `session.idleTimeout` | Integer, 0–31,536,000 seconds | `0` | Idle timeout. Zero disables it. Access verification records activity. Automatic refresh preserves the idle deadline. |
| `session.absoluteTimeout` | Integer, 0–31,536,000 seconds | `0` | Absolute lifetime from the first sign-in. Zero disables it. Refresh preserves the original start time. |
| `session.endOnPageHide` | Boolean | `false` | Publishes a best-effort page exit setting for the browser. It takes effect when the app wires the page-exit handler. Server timeouts provide the fallback. |

The write interval is the smaller of `touchMinInterval` and one tenth of the session's own `maxAge`. For example, a 10-second session created by the server uses a one-second interval with default settings. Requests within the interval still check shared session state and return the last stored activity and expiry times. A valid access token nearing expiry can renew immediately.

<a id="session-deadlines"></a>

#### How session deadlines combine

- `refreshTokenMaxAge` is how long each refresh token can be used. A successful refresh starts a new lifetime for the new refresh token.
- `idleTimeout` is how long a session can go without activity. Sign-in and successful access-token verification both count, including verification on background requests. Refreshing tokens alone or syncing roles and permissions leaves the idle deadline in place.
- `absoluteTimeout` is the maximum length of one sign-in. It starts at the original sign-in and stays fixed through visits and refreshes.

Each token stops working at the earliest of its own expiry, the idle deadline, and the absolute deadline. An expired access token can still be replaced using a valid refresh token. If the refresh token expires first, a valid access token can still be used. Set idle or absolute timeout to `0` to disable that limit. Even with `sliding` off, successful access-token verification pushes back an enabled idle deadline. `TokenPair.expiresIn` reports the issued access lifetime. Idle and absolute limits can end it sooner.

<a id="example-password-session"></a>

#### Use passwords with a 30-minute idle timeout

Add this to the application’s `config/_iam.yml`. Sign in with a test account provisioned by an administrator. The page offers password sign-in, and self-registration fails. Check that no [external providers](#ldap) are enabled in either the file or the database.

```yaml schema=@h-ai/iam:IamConfigSchema
login: { password: true, otp: false, apikey: false }
register: { enabled: false }
password: { minLength: 12 }
session:
  maxAge: 7200
  sliding: false
  refreshTokenMaxAge: 3600
  idleTimeout: 1800
  absoluteTimeout: 28800
```

Start each case with a separate sign-in at 09:00. An access token has its own two-hour lifetime, and a refresh token has its own one-hour lifetime. Each case shows a different deadline arriving first.

| First deadline | Action and result |
| --- | --- |
| Refresh token expires | Make a request at 09:20 and 09:40 without refreshing. At 10:00, the old refresh token is one hour old and a refresh attempt fails. The access token still works. Its own expiry is 11:00, and the idle deadline at the time of the refresh attempt is 10:10. |
| Idle deadline arrives | Make a request at 09:20. At 09:35, refresh the tokens without using access again. The new refresh token’s own expiry is 10:35, but the idle deadline stays at 09:50. At 09:50 both tokens stop working and the user must sign in again. |
| Absolute limit arrives | Make a request every 20 minutes and refresh every 40 minutes after sign-in. The last refresh is at 16:20. Activity at 16:40 moves the idle deadline to 17:10. The new refresh token’s own expiry is 17:20. At 17:00 the session is eight hours old and both tokens stop working. |

[Session verification and refresh](../function/iam.en.md#sessions)

<a id="example-terminal-session-limit"></a>

#### Limit concurrent sessions by terminal

Use this for applications that support browser and mobile sign-in at the same time. The host supplies the terminal type when it creates a session. This setup allows up to two web sessions and one app session.

```yaml schema=@h-ai/iam:IamConfigSchema
session:
  maxSessions: 3
  terminalLimits: { web: 2, app: 1 }
  terminalLimitMode: reject
```

Open two web sessions and one app session with the same test user. A further web sign-in and a `desktop` sign-in should return `SESSION_LIMIT_EXCEEDED`. Existing sessions should still work. If users need to replace a device within a group, change the mode to `replace` and verify that the third web sign-in replaces the oldest web session. [Session settings](#session)

<a id="account-settings"></a>

### `accounts`, `rbac` and seed data

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `accounts.dormantAfterDays` | Integer, 0–36,500 days | `0` | The scan marks active accounts dormant after this period since the last successful sign-in or creation. Zero disables automatic dormancy. |
| `accounts.scanIntervalSeconds` | Integer, 60–86,400 seconds | `3600` | Scan interval when automatic dormancy is enabled. |
| `rbac.enabled` | Boolean | `true` | Enables IAM role-based permission checks. When disabled, `iam.authz.checkPermission()` returns allow. Host HTTP and session guards still apply. |
| `rbac.superAdminRole` | String | `super_admin` | Role code used for super administrator checks. Create and assign it where needed. |
| `rbac.defaultRole` | String | `user` | Existing role code for newly created accounts without explicitly assigned roles. An empty string skips default assignment. |
| `seedDefaultData` | Boolean | `true` | Seeds `admin`, `user`, `guest` and basic permissions at startup. Prepare referenced default roles when supplying your own seeds. |

<a id="sign-in-appearance"></a>

### `agreements` and `ui`

| Path | Type and constraints | Default or requirement | Effect |
| --- | --- | --- | --- |
| `agreements.userAgreementMarkdown` | Nonempty string | Optional | Agreement Markdown. It takes precedence over the agreement URL. |
| `agreements.privacyPolicyMarkdown` | Nonempty string | Optional | Privacy policy Markdown. It takes precedence over the policy URL. |
| `agreements.userAgreementUrl` | Absolute HTTP(S) URL | Optional | Link to the user agreement. |
| `agreements.privacyPolicyUrl` | Absolute HTTP(S) URL | Optional | Link to the privacy policy. |
| `agreements.showOnRegister` | Boolean | `true` | Shows configured agreements during registration. |
| `agreements.showOnLogin` | Boolean | `false` | Shows configured agreements during sign-in. |
| `ui.variant` | `card` or `split` | `card` | Selects a single-card or split authentication layout. |
| `ui.title` | String | Optional | Authentication panel title. |
| `ui.subtitle` | String | Optional | Authentication panel subtitle. |
| `ui.brandTitle` | String | Optional | Brand area title. |
| `ui.brandText` | String | Optional | Brand area description. |
| `ui.logoUrl` | HTTP(S) address or site path starting with a single `/` | Optional | Brand logo. |
| `ui.illustrationUrl` | HTTP(S) address or site path starting with a single `/` | Optional | Illustration on the authentication page. |

### Runtime dependencies passed by startup code

Pass an initialized Reach instance, notification callbacks or `ldapClientFactory` to `iam.init`. Install `ldapts` in the server workspace for the default LDAP client. [Runtime dependencies](../function/iam.en.md#module-dependencies)
