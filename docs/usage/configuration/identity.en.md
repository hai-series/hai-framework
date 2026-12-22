# Sign-in, passwords and permissions

[简体中文](identity.md) · [English](identity.en.md) · [日本語](identity.ja.md) · [Configuration index](README.en.md)

[Choose sign-in methods](#sign-in) · [Change an initial password](#password) · [Session lifetime and device limits](#session-limits) · [Limit sign-in attempts](#windows) · [Enforce access](#authorization) · [Manage accounts](#accounts) · [Check the sign-in page](#appearance)

<a id="sign-in"></a>

## Choose sign-in methods

Start RelDB and Cache before IAM. Return the successful result of `await iam.getPublicConfig()` to the sign-in page. `iam.publicConfig` is the file snapshot. Verify enabled methods, agreements and registration on a new session.

In `config/_iam.yml` choose which actions to show. Compare the public response with the available controls on a fresh sign-in page.

```yaml schema=@h-ai/iam:IamConfigSchema
login: { password: true, otp: false, ldap: false, apikey: false }
register: { enabled: false, defaultAccountStatus: active }
agreements:
  showOnRegister: true
  showOnLogin: true
  userAgreementUrl: https://app.example.invalid/terms
  privacyPolicyUrl: https://app.example.invalid/privacy
```

For a directory account, configure LDAP separately. Verify a known test account and an account outside the search base.

```yaml schema=@h-ai/iam:IamConfigSchema
login: { ldap: true }
ldap:
  directoryId: company-directory
  url: ldaps://directory.example.invalid:636
  bindDn: cn=app-reader,ou=services,dc=example,dc=invalid
  bindPassword: ${HAI_IAM_LDAP_BINDPASSWORD}
  searchBase: ou=people,dc=example,dc=invalid
  searchFilter: '(uid={{username}})'
  usernameAttribute: uid
  emailAttribute: mail
  displayNameAttribute: cn
  useTls: false
  connectTimeout: 5000
```

[iam](iam.en.md)

<a id="password"></a>

## Change an initial password

Use a test account to exercise initial sign-in, a rejected weak password, a valid change and an attempt to reuse the old password. Check invitation and reset flows separately.

Use the configured minimum length to test one shorter candidate and a valid password that meets every other requirement.

```yaml schema=@h-ai/iam:IamConfigSchema
password:
  minLength: 12
  maxLength: 128
  requireUppercase: true
  requireLowercase: true
  requireNumber: true
  requireSpecialChar: false
  minCharacterClasses: 3
  requireInitialChange: true
  preventSamePassword: true
  expirationDays: 0
```

For reset by email, configure a reachable reset page and the email provider. Verify expiry and single use with a test mailbox.

```yaml schema=@h-ai/iam:IamConfigSchema
initialCredentials: { enabled: true }
passwordReset:
  enabled: true
  mode: email
  resetUrl: https://app.example.invalid/auth/reset-password
  tokenExpiresIn: 3600
  maxAttempts: 3
```

[iam](iam.en.md)

<a id="session-limits"></a>

## Session lifetime and device limits

`session.maxAge` defaults to 86,400 seconds. `session.refreshTokenMaxAge` defaults to 604,800 seconds. Check sliding renewal, idle timeout and `terminalLimits` before comparing web and app sign-in. Revoke a session and repeat an authenticated read.

The override below shortens `maxAge` to 30 minutes. Two web sessions and one app session exhaust the allowance. A third web sign-in should be rejected in `reject` mode. End an existing web session and try again.

```yaml schema=@h-ai/iam:IamConfigSchema
session:
  maxAge: 1800
  refreshTokenMaxAge: 604800
  sliding: true
  idleTimeout: 900
  absoluteTimeout: 28800
  maxSessions: 3
  terminalLimits: { web: 2, app: 1 }
  terminalLimitMode: reject
  endOnPageHide: false
```

[iam](iam.en.md)

<a id="windows"></a>

## Limit sign-in attempts

Test failure thresholds, challenges and the client address behind the proxy. For an overnight sign-in window use its configured timezone and starting day.

Check the lockout window and duration independently from the OTP lifetime. Use a disposable test account.

```yaml schema=@h-ai/iam:IamConfigSchema
security:
  lockoutEnabled: true
  failureWindow: 300
  maxLoginAttempts: 3
  lockoutDuration: 600
captcha: { enabled: true, ttlSeconds: 120, cost: 5000, maxCounter: 100 }
otp: { email: true, sms: false, length: 6, expiresIn: 300, maxAttempts: 3, resendInterval: 60 }
```

For a source restriction, compare login from the allowed network and a separate test network.

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  allowIps: [192.0.2.0/24]
  denyIps: []
  timezone: Asia/Shanghai
  windows:
    - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
```

For an overnight window, compare Friday before 22:00, Saturday at 01:00 and Saturday after 02:00 in the configured time zone.

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  timezone: Asia/Shanghai
  windows:
    - days: [5]
      start: '22:00'
      end: '02:00'
```

[iam](iam.en.md)

<a id="authorization"></a>

## Enforce access

Enforce permissions at the server. Test both an allowed read and a denied write, then verify reauthentication for sensitive operations and the scope of any API key.

After checking the role permission, require a fresh proof for `iam.users.delete`. A proof issued for another operation cannot approve this one.

```yaml schema=@h-ai/iam:IamConfigSchema
rbac: { enabled: true, superAdminRole: super_admin, defaultRole: user }
reauthentication:
  enabled: true
  operations: [iam.users.delete]
  ttlSeconds: 300
apikey: { maxKeysPerUser: 10, defaultExpirationDays: 30, prefix: 'orders_' }
```

[iam](iam.en.md)

<a id="accounts"></a>

## Manage accounts

An administrator assigns roles and one lifecycle state. After a password reset, test invalidation of old sessions and confirm that a dormant account remains dormant. Verify restoration separately on a copy.

Register a new test account and inspect its initial status before trying to sign in.

```yaml schema=@h-ai/iam:IamConfigSchema
register: { defaultAccountStatus: dormant }
accounts: { dormantAfterDays: 90, scanIntervalSeconds: 3600 }
```

[iam](iam.en.md)

<a id="appearance"></a>

## Check the sign-in page

Check the available methods on desktop and at 390 px. Keep policy decisions on the server when changing the layout.

After changing the split layout, open the illustration URL directly and refresh the sign-in page at phone width.

```yaml schema=@h-ai/iam:IamConfigSchema
ui:
  variant: split
  brandTitle: IAM flow branding
  illustrationUrl: /iam-illustration.svg
```

[ui](ui.en.md)
