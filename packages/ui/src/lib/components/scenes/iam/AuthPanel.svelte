<!--
  @component AuthPanel 配置驱动认证场景；网络、通知及 Token 存储由 actions 注入。

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import { AuthPanel } from '@h-ai/ui'
  import { apiClient } from '@h-ai/api-client'
  import type { AuthPanelProps } from '@h-ai/ui'
  const initialized = await apiClient.init({ baseUrl: 'https://api.example.com/api/v1' })
  if (!initialized.success) throw new Error(initialized.error.message)
  try {
    const result = await apiClient.iam.auth.publicConfig()
    if (!result.success) throw new Error(result.error.message)
    if (!result.data) throw new Error('Public auth configuration unavailable')
    const actions = apiClient.createAuthActions(apiClient)
    const props: AuthPanelProps = { config: result.data, actions, initialMode: 'login' }
    const panel = mount(AuthPanel, { target: document.body, props })
    await unmount(panel)
  }
  finally {
    await apiClient.close()
  }
  ```
-->
<script lang='ts'>

  import type { HaiError, HaiResult } from '@h-ai/core'
  import type { UIMessageKey } from '../../../messages.js'
  import type { AuthLoginMethod, AuthPanelActions, AuthPanelMode, AuthPanelProps } from '../types.js'
  import { core, HaiCommonError } from '@h-ai/core'
  import { onMount, untrack } from 'svelte'
  import { uiM } from '../../../messages.js'
  import { toast, useToastFeedback } from '../../../toast.svelte.js'
  import { getDataAttributes } from '../../../utils.js'
  import FormField from '../../compounds/FormField.svelte'
  import BareButton from '../../primitives/BareButton.svelte'
  import Button from '../../primitives/Button.svelte'
  import Input from '../../primitives/Input.svelte'
  import Spinner from '../../primitives/Spinner.svelte'
  import { solveAuthCaptcha } from './auth-captcha.js'
  import { authErrorMessage } from './auth-error-message.js'
  import AuthShell from './AuthShell.svelte'
  import ChangePasswordForm from './ChangePasswordForm.svelte'
  import ForgotPasswordForm from './ForgotPasswordForm.svelte'
  import LoginForm from './LoginForm.svelte'
  import PasswordInput from './PasswordInput.svelte'
  import RegisterForm from './RegisterForm.svelte'
  import ResetPasswordForm from './ResetPasswordForm.svelte'

  const { config, actions, embedded = false, initialIdentifier = '', columns = 1, labelPosition = 'top', labelWidth = '8rem', initialMode = 'login', resetToken = '', loginUrl, registerUrl, forgotPasswordUrl, onauthenticated, error = '', onretry, loginHeader, loginFields, loginFooter, registerHeader, registerFields, registerFooter, ...restProps }: AuthPanelProps = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))
  let mode = $state<AuthPanelMode>(untrack(() => initialMode))
  let loading = $state(false)
  let pending = $state<{ ticket: string, username: string }>()
  let localPassword = $state('')
  const directories = $derived(config?.externalProviders?.filter(p => p.kind === 'ldap') ?? [])
  const oauth = $derived(config?.externalProviders?.filter(p => p.kind === 'oauth2') ?? [])
  let renewalIdentifier = $state('')
  let actionError = $state<HaiError>()
  let networkFailed = $state(false)
  const errors = $derived.by((): Record<string, string> => {
    if (!actionError) {
      return networkFailed
        ? {
          general: uiM('auth_network_error'),
        }
        : {}
    }

    // 仅注册冲突可定位公开字段，消息由客户端翻译，不展示服务端原文。
    const field = actionError.ext?.field
    const contact = config?.passwordReset.mode === 'phone'
      ? 'phone'
      : 'email'
    if (mode === 'register' && actionError.code === 'hai:iam:006' && actionError.httpStatus === 409 && (field === 'username' || field === contact)) {
      return {
        [field]: core.error.formatMessage({
          message: uiM('auth_error_duplicate_field', {
            label: uiM(`register_${field}`),
          }),
          traceId: actionError.traceId,
        }),
      }
    }
    return {
      general: authErrorMessage(actionError),
    }
  })
  let notice = $state<UIMessageKey | ''>('')
  // SSR 表单先显示但不可编辑；客户端绑定事件后开放输入，避免接管时丢失早到的输入。
  let interactive = $state(false)
  let verifying = $state(false)
  let captchaController: AbortController | undefined
  onMount(() => {
    interactive = true
    if (mode === 'login' && actions.loginWithOAuth2) {
      const url = new URL(window.location.href)
      const state = url.searchParams.get('state')
      const code = url.searchParams.get('code')
      const iss = url.searchParams.get('iss') ?? undefined
      if (state && (code || url.searchParams.has('error'))) {
        const key = `hai:oauth:${state}`
        const verifier = sessionStorage.getItem(key)
        sessionStorage.removeItem(key)
        for (const param of [
          'code',
          'state',
          'iss',
          'error',
          'error_description',
          'error_uri',
        ]) {
          url.searchParams.delete(param)
        }
        window.history.replaceState(window.history.state, '', url)
        const finish = actions.loginWithOAuth2
        void run(async () => code && verifier
          ? finish({ code, state, verifier, iss })
          : core.err(HaiCommonError.UNAUTHORIZED, uiM('auth_external_retry')), true)
      }
    }
    return () => captchaController?.abort()
  })
  const methods = $derived(config
    ? (['password', 'ldap', 'email', 'sms'] as AuthLoginMethod[]).filter(method => config.login[method])
    : [])
  // 只有 OAuth2 按钮时不渲染 LoginForm，登录失败由面板接收。混合登录沿用表单的提示。
  const showLoginForm = $derived(methods.length > 0 || oauth.length === 0)
  useToastFeedback(() => mode === 'login' && !showLoginForm
    ? errors.general
    : '')
  const title = $derived(mode === 'register'
    ? uiM('register_title')
    : mode === 'forgot'
    ? uiM('forgot_password_title')
    : mode === 'renew'
    ? uiM('auth_renew_title')
    : mode === 'reset'
    ? uiM('reset_password_title')
    : uiM('login_title'))
  const available = $derived(config && (mode === 'login' || (mode === 'renew'
    ? Boolean(actions.renewPassword)
    : mode === 'register'
    ? config.register.enabled
    : config.passwordReset.enabled)))

  function switchMode(next: AuthPanelMode) {
    captchaController?.abort()
    mode = next
    actionError = undefined
    networkFailed = false
    notice = ''
  }
  async function withCaptcha<T>(operation: Parameters<NonNullable<AuthPanelActions['createCaptcha']>>[0]['operation'], request: (proof?: string) => Promise<HaiResult<T>>): Promise<HaiResult<T>> {
    if (!config?.captcha?.enabled)
      return request()
    if (!actions.createCaptcha)
      return core.err(HaiCommonError.SERVICE_UNAVAILABLE, uiM('auth_captcha_error'))
    captchaController?.abort()
    const controller = new AbortController()
    captchaController = controller
    verifying = true
    try {
      const challenge = await actions.createCaptcha({ operation })
      if (!challenge.success)
        return challenge
      controller.signal.throwIfAborted()
      const proof = await solveAuthCaptcha(challenge.data, controller)
      controller.signal.throwIfAborted()
      if (!proof)
        return core.err(HaiCommonError.SERVICE_UNAVAILABLE, uiM('auth_captcha_error'))
      return request(proof)
    }
    catch {
      return core.err(HaiCommonError.SERVICE_UNAVAILABLE, uiM('auth_captcha_error'))
    }
    finally {
      if (captchaController === controller) {
        captchaController = undefined
        verifying = false
      }
    }
  }
  async function authorize(providerId: string) {
    const start = actions.startOAuth2
    if (!start)
      return
    await run(async () => {
      const result = await withCaptcha('login', captcha => start({ providerId, captcha }))
      if (!result.success)
        return result
      const url = new URL(result.data.url)
      const state = url.searchParams.get('state')
      if (!state || !['https:', 'http:'].includes(url.protocol))
        return core.err(HaiCommonError.UNAUTHORIZED, uiM('auth_external_retry'))
      sessionStorage.setItem(`hai:oauth:${state}`, result.data.verifier)
      window.location.assign(url)
      return core.ok(undefined)
    })
  }

  function confirmBinding(event: SubmitEvent) {
    event.preventDefault()
    const bind = actions.bindExternal
    if (!pending || !bind || loading)
      return
    const input = { ticket: pending.ticket, password: localPassword }
    localPassword = ''
    pending = undefined
    void run(() => bind(input), true)
  }

  async function run(operation: () => Promise<HaiResult<unknown>>, authenticate = false, successNotice: UIMessageKey | '' = '') {
    if (loading)
      return
    actionError = undefined
    networkFailed = false
    notice = ''
    loading = true
    try {
      const result = await operation()
      if (!result.success) {
        if (mode === 'register' && result.error.code === 'hai:iam:004') {
          // 默认休眠的新账户已完成注册，提示等待激活，避免用户重复注册。
          switchMode('login')
          notice = 'auth_registration_pending'
        }
        else {
          if (authenticate && actions.renewPassword && (result.error.code === 'hai:iam:007' || result.error.code === 'hai:iam:025'))
            mode = 'renew'
          actionError = result.error
        }
      }
      else if (authenticate) {
        const data = result.data
        if (data && typeof data === 'object' && 'bindingRequired' in data) {
          if (actions.bindExternal && 'ticket' in data && typeof data.ticket === 'string' && 'username' in data && typeof data.username === 'string') {
            pending = { ticket: data.ticket, username: data.username }
          }
          else {
            actionError = core.error.buildHaiErrorInst(HaiCommonError.UNAUTHORIZED, uiM('auth_external_retry'))
          }
          return
        }
        await onauthenticated?.()
      }
      else {
        if (successNotice)
          toast.success(uiM(successNotice))
      }
    }
    catch { networkFailed = true }
    finally { loading = false }
  }

  async function renewPassword(password: string, newPassword: string) {
    const renew = actions.renewPassword
    if (!renew || loading || !renewalIdentifier.trim())
      return
    await run(() => withCaptcha('renewPassword', captcha => renew({
      identifier: renewalIdentifier.trim(),
      password,
      newPassword,
      captcha,
    })), false, 'auth_reset_done')
    if (!actionError && !networkFailed)
      mode = 'login'
  }
  useToastFeedback(() => error)
  useToastFeedback(() => notice
    ? uiM(notice)
    : '', 'info')
  useToastFeedback(() => config && !available
    ? uiM('auth_unavailable')
    : '', 'warning')
</script>

{#snippet link(next: AuthPanelMode, label: string, href?: string)}
  {#if href}<a {href} class='link link-primary text-sm' aria-disabled={loading} onclick={(event) => {
    if (loading) {
      event.preventDefault()
      return
    }
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return
    // 当前完整 URL 只切换场景，阻止重复导航重建表单并清空刚输入的内容。
    // 跨路径、查询或 hash 的链接由路由接管；修改键点击保留浏览器的新窗口行为。
    if (event.currentTarget.href === window.location.href) {
      event.preventDefault()
      switchMode(next)
    }
  }}>{label}</a>
  {:else}<BareButton type='button' class='link link-primary text-sm' disabled={loading} onclick={() => switchMode(next)}>{label}</BareButton>{/if}
{/snippet}

<AuthShell {embedded} {...dataAttributes} {...config?.ui} title={config?.ui.title || title} brandTitle={config?.ui.brandTitle || uiM('auth_brand')}>
  <fieldset class='m-0 min-w-0 border-0 p-0' disabled={!interactive}>
    <!-- 固定内容包装节点，避免 fieldset 插入通知时丢失容器查询子树的布局。 -->
    <div class='min-w-0'>
      {#if error}
        {#if onretry}<Button class='mt-4 w-full' onclick={onretry}>{uiM('crud_retry')}</Button>{/if}
      {:else if !config}
        <div class='flex justify-center' role='status'><Spinner /></div>
      {:else if !available}
        <div class='mt-4 text-center'>{@render link('login', uiM('login_submit'), loginUrl)}</div>
      {:else}
        <span role='status' class='sr-only'>{verifying
          ? uiM('auth_captcha_verifying')
          : ''}</span>
        {#if mode === 'login'}
          {#if pending}
            <form class='space-y-4' onsubmit={confirmBinding}>
              <p class='text-sm'>{uiM('auth_external_bind_info', { username: pending.username })}</p>
              <FormField for='bind-password' label={uiM('auth_local_password')}>
                <PasswordInput id='bind-password' bind:value={localPassword} autocomplete='current-password' required showStrength={false} />
              </FormField>
              <Button type='submit' class='w-full' variant='primary' {loading}>{uiM('auth_external_bind')}</Button>
              <Button type='button' class='w-full' variant='ghost' onclick={() => {
                localPassword = ''
                pending = undefined
              }}>{uiM('confirm_cancel')}</Button>
            </form>
          {:else}
            {#if showLoginForm}
              <LoginForm {directories} {initialIdentifier} submitText={verifying
                ? uiM('auth_captcha_verifying')
                : undefined} {columns} {labelPosition} {labelWidth} {methods} {loading} {errors} header={loginHeader} extraFields={loginFields} showForgotPassword={config.passwordReset.enabled} {forgotPasswordUrl}
                         onforgotpassword={forgotPasswordUrl
                           ? undefined
                           : () => switchMode('forgot')}
                         otpLength={config.otp.length} resendInterval={config.otp.resendInterval} onsendotp={identifier => withCaptcha('sendOtp', captcha => actions.sendOtp(identifier, { captcha }))}
                         agreements={config.agreements.showOnLogin ? config.agreements : undefined}
                         onsubmit={(data) => {
                           renewalIdentifier = data.username
                           return run(() => withCaptcha('login', captcha => actions.login({
                             identifier: data.username,
                             password: data.password,
                             method: data.method,
                             providerId: data.providerId,
                             code: data.code,
                             captcha,
                           })), true)
                         }}>
                {#snippet footer()}
                  {#if loginFooter}{@render loginFooter()}{/if}
                  {#if config?.register.enabled}<div class='text-center text-sm'>{uiM('login_no_account')} {@render link('register', uiM('login_register_now'), registerUrl)}</div>{/if}
                {/snippet}
              </LoginForm>
            {/if}
            {#if actions.startOAuth2 && actions.loginWithOAuth2}
              {#each oauth as provider (provider.id)}
                <Button class='w-full mt-3' type='button' variant='outline' disabled={loading} onclick={() => authorize(provider.id)}>{uiM('auth_external_continue', { label: provider.label })}</Button>
              {/each}
            {/if}
          {/if}
        {:else if mode === 'register'}
          <RegisterForm submitText={verifying
            ? uiM('auth_captcha_verifying')
            : undefined} {columns} {labelPosition} {labelWidth} {loading} {errors} header={registerHeader} extraFields={registerFields} fields={config.passwordReset.mode === 'phone'
            ? ['username', 'phone', 'password']
            : ['username', 'email', 'password']} passwordPolicy={config.password} minPasswordLength={config.password.minLength}
                        agreements={config.agreements.showOnRegister ? config.agreements : undefined} onsubmit={data => run(() => withCaptcha('register', captcha => actions.register({
                          username: data.username || '',
                          password: data.password,
                          email: data.email,
                          phone: data.phone,
                          displayName: data.nickname,
                          captcha,
                        })), true)}>
            {#snippet footer()}
              {#if registerFooter}{@render registerFooter()}{/if}
              <div class='text-center'>{@render link('login', uiM('register_login_now'), loginUrl)}</div>
            {/snippet}
          </RegisterForm>
        {:else if mode === 'forgot'}
          <ForgotPasswordForm submitText={verifying
            ? uiM('auth_captcha_verifying')
            : undefined} {columns} {labelPosition} {labelWidth} {loading} {errors} mode={config.passwordReset.mode ?? 'email'} onsubmit={data => run(() => withCaptcha('passwordReset', captcha => actions.requestPasswordReset(data.email || data.phone || '', { captcha })), false, 'auth_reset_sent')}>
            {#snippet footer()}<div class='flex justify-between gap-3'>{@render link('login', uiM('login_submit'), loginUrl)}{@render link('reset', uiM('auth_have_token'))}</div>{/snippet}
          </ForgotPasswordForm>
        {:else if mode === 'renew'}
          <div class='mb-5'>
            <FormField for='renew-identifier' label={uiM('login_username')}>
              <Input id='renew-identifier' autocomplete='username' bind:value={renewalIdentifier} disabled={loading} required />
            </FormField>
          </div>
          <ChangePasswordForm submitText={verifying
            ? uiM('auth_captcha_verifying')
            : undefined} {columns} {labelPosition} {labelWidth} {loading} {errors} disabled={!renewalIdentifier.trim()} passwordPolicy={config.password} minPasswordLength={config.password.minLength}
                              onsubmit={data => renewPassword(data.oldPassword || '', data.newPassword)} />
          <div class='mt-4 text-center'>{@render link('login', uiM('login_submit'), loginUrl)}</div>
        {:else}
          <ResetPasswordForm {columns} {labelPosition} {labelWidth} {loading} {errors} showCode={!resetToken} passwordPolicy={config.password} minPasswordLength={config.password.minLength}
                             onsubmit={data => run(() => actions.confirmPasswordReset(resetToken || data.code || '', data.newPassword), false, 'auth_reset_done')} />
          <div class='mt-4 text-center'>{@render link('login', uiM('login_submit'), loginUrl)}</div>
        {/if}
      {/if}
    </div>
  </fieldset>
</AuthShell>
