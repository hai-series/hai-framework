# ログイン、パスワード、権限

[简体中文](identity.md) · [English](identity.en.md) · [日本語](identity.ja.md) · [設定一覧](README.ja.md)

[ログイン手段を選ぶ](#sign-in) · [初期パスワードを変更する](#password) · [セッション期限と端末上限](#session-limits) · [ログインを制限する](#windows) · [権限を適用する](#authorization) · [アカウントを管理する](#accounts) · [ログイン画面を確認する](#appearance)

<a id="sign-in"></a>

## ログイン手段を選ぶ

RelDB と Cache を先に起動します。ログイン画面には `await iam.getPublicConfig()` の成功データを渡します。`iam.publicConfig` はファイルの値です。新しいセッションで認証方式と規約、登録可否を確認します。

`config/_iam.yml` で表示する操作を選びます。公開設定の応答と、新規に開いたログイン画面の操作を照合します。

```yaml schema=@h-ai/iam:IamConfigSchema
login: { password: true, otp: false, ldap: false, apikey: false }
register: { enabled: false, defaultAccountStatus: active }
agreements:
  showOnRegister: true
  showOnLogin: true
  userAgreementUrl: https://app.example.invalid/terms
  privacyPolicyUrl: https://app.example.invalid/privacy
```

ディレクトリアカウントを使う場合は LDAP を設定します。既知のテスト用アカウントと検索範囲外のアカウントで確認します。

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

[iam](iam.ja.md)

<a id="password"></a>

## 初期パスワードを変更する

テスト用アカウントで初回ログイン、弱いパスワードの拒否、変更、以前の値の再利用を試します。招待とリセットも別に確認します。

最小文字数に 1 文字足りない候補と、すべての要件を満たすパスワードで試します。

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

メールでリセットする場合は到達可能なページと送信先プロバイダーを設定します。テスト用メールボックスで期限切れと使用済みの扱いを確認します。

```yaml schema=@h-ai/iam:IamConfigSchema
initialCredentials: { enabled: true }
passwordReset:
  enabled: true
  mode: email
  resetUrl: https://app.example.invalid/auth/reset-password
  tokenExpiresIn: 3600
  maxAttempts: 3
```

[iam](iam.ja.md)

<a id="session-limits"></a>

## セッション期限と端末上限

`session.maxAge` の既定値は 86,400 秒、`session.refreshTokenMaxAge` は 604,800 秒です。延長、アイドル期限、`terminalLimits` を確認して Web とアプリを比較します。セッション失効後にもう一度認証付きで読み取ります。

下の例では `maxAge` を 30 分に短縮します。Web 2 件とアプリ 1 件で上限です。`reject` では 3 件目の Web ログインが拒否されます。既存の Web セッションを一つ終了してやり直します。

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

[iam](iam.ja.md)

<a id="windows"></a>

## ログインを制限する

失敗回数、追加認証、プロキシ経由の接続元を試します。日付をまたぐ時間帯は設定したタイムゾーンと開始日で確認します。

ロックの集計期間と解除までの時間を OTP の有効期限と分けて確認します。テスト専用アカウントで試してください。

```yaml schema=@h-ai/iam:IamConfigSchema
security:
  lockoutEnabled: true
  failureWindow: 300
  maxLoginAttempts: 3
  lockoutDuration: 600
captcha: { enabled: true, ttlSeconds: 120, cost: 5000, maxCounter: 100 }
otp: { email: true, sms: false, length: 6, expiresIn: 300, maxAttempts: 3, resendInterval: 60 }
```

接続元の制限は許可済みネットワークと別のテストネットワークでログインして比較します。

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  allowIps: [192.0.2.0/24]
  denyIps: []
  timezone: Asia/Shanghai
  windows:
    - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
```

日付をまたぐ時間帯は指定タイムゾーンの金曜 22 時前、土曜 1 時、土曜 2 時過ぎで比較します。

```yaml schema=@h-ai/iam:IamConfigSchema
loginAccess:
  enabled: true
  timezone: Asia/Shanghai
  windows:
    - days: [5]
      start: '22:00'
      end: '02:00'
```

[iam](iam.ja.md)

<a id="authorization"></a>

## 権限を適用する

権限はサーバーで検証します。読み取りの許可と書き込みの拒否を試し、重要な操作の再認証と API キーの範囲を確認します。

ロールの権限を確認した後、`iam.users.delete` 専用の再認証を求めます。別の操作に対する証明では実行できません。

```yaml schema=@h-ai/iam:IamConfigSchema
rbac: { enabled: true, superAdminRole: super_admin, defaultRole: user }
reauthentication:
  enabled: true
  operations: [iam.users.delete]
  ttlSeconds: 300
apikey: { maxKeysPerUser: 10, defaultExpirationDays: 30, prefix: 'orders_' }
```

[iam](iam.ja.md)

<a id="accounts"></a>

## アカウントを管理する

管理者はロールと 1 つの状態を指定します。パスワード再設定後は旧セッションの失効と休眠アカウントの状態維持を確認します。復元はコピーで検証します。

テストアカウントを登録し、ログイン前に初期状態を確認します。

```yaml schema=@h-ai/iam:IamConfigSchema
register: { defaultAccountStatus: dormant }
accounts: { dormantAfterDays: 90, scanIntervalSeconds: 3600 }
```

[iam](iam.ja.md)

<a id="appearance"></a>

## ログイン画面を確認する

デスクトップと幅 390 px で使える認証方法を確認します。レイアウトを変えても、ポリシーはサーバーで判定します。

分割レイアウトに変更したら、イラストの URL を直接開き、スマートフォン幅でもログイン画面を再読み込みします。

```yaml schema=@h-ai/iam:IamConfigSchema
ui:
  variant: split
  brandTitle: IAM flow branding
  illustrationUrl: /iam-illustration.svg
```

[ui](ui.ja.md)
