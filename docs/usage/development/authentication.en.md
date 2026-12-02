# Sign in, change a password, and end a session

[Feature guides](README.en.md) · [IAM configuration](../configuration/iam.en.md) · [Identity and security settings (Chinese)](../configuration/identity.md)

Check sign-in, the first password change, sign-out, and permission enforcement with test accounts. The IAM and Kit references explain the applicable settings and return values.

<a id="sign-in-page"></a>

## Check the sign-in page

Initialize RelDB and Cache before IAM. Generated projects wire the standard flow. A custom host uses the successful payload of `await iam.getPublicConfig()` to configure the sign-in page and keeps private configuration on the server.

In the generated site, use the `split` layout and supply a local image. Open `/auth/login` after restarting. Check the brand area, form, agreement links, and keyboard focus on a desktop and at 390 px. Enable only methods with server dependencies in place. LDAP needs a directory and OTP needs a delivery provider. [Login page settings (Chinese)](../configuration/identity.md#登录页外观)

![Sign-in form on a desktop with the split layout](../images/auth-login-split.png)

![The same sign-in form at 390 pixels](../images/auth-login-mobile.png)

Enter one wrong password with a test account. Check that the form preserves input where appropriate, shows a readable error, and offers the trace identifier. Public errors keep account details and directory responses private.

<a id="change-initial-password"></a>

## Change the initial password

Sign in using a test account marked as using an initial credential. Try reusing its current password, then choose a different value that satisfies the policy. A mismatched confirmation should keep editing on the page. IAM checks the original password string, including any spaces. In the profile, entering the wrong current password leaves the user on the same page. [Password policy (Chinese)](../configuration/identity.md#密码复杂度初始密码与复用)

![Reusing the initial password is rejected](../images/auth-initial-password-390.png)

After a successful change, old sessions become invalid. Sign in again with the new password. For production recovery, exercise your real notification provider, single-use reset link, and expiration.

<a id="check-session-limits"></a>

## Check expiration, device limits, and lockout

Use separate browser contexts to reach the configured session limit. Verify the extra sign-in is rejected. Sign out of one session, then retry. A controlled clock helps you check idle, absolute, and refresh deadlines separately. Automatic refresh leaves the business idle period in effect. A page-exit notification is best effort. Verify cross-node revocation with the shared database and cache. [Session settings](../configuration/iam.en.md#configuration-fields)

For lockout and proof-of-work, use an isolated test account. Check the threshold, expiry, and a repeated challenge. The error should explain when to wait or how to recover. Measure challenge time on a representative mobile device. [Lockout settings (Chinese)](../configuration/identity.md#锁定验证码与登录来源)

<a id="check-permissions"></a>

## Check request origin and resource permissions

Configure trusted proxies before enforcing address and time rules. Test new sign-ins in allowed and denied windows. Existing sessions remain subject to their session policy when a sign-in window ends. [Trusted proxies](../configuration/serv.en.md) · [Login policy (Chinese)](../configuration/identity.md#锁定验证码与登录来源)

Check permissions using an ordinary account, an administrator, another user's record, and a restricted API key. Validate the resource on the server for each operation. A sensitive action uses proof bound to the current user, session, and purpose. The proof is consumed once. Cancelling the reauthentication dialog leaves the operation unsent. [IAM API](../function/iam.en.md)
