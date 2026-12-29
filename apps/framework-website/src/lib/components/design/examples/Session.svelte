<script lang='ts'>
  import { core } from '@h-ai/core'
  import { Button, Input, SessionRecoveryDialog, ui } from '@h-ai/ui'
  import { onDestroy } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  const recovery = ui.createSessionRecovery()
  const user = { id: '1', username: 'demo' }
  let name = $state('Yuki')
  let restored = $state(false)
  // 仅模拟同一用户恢复会话，实际项目使用已配置的认证服务。
  async function localAction() {
    return core.ok(undefined)
  }
  recovery.configure({
    login: {
      password: true,
      email: false,
      sms: false,
      ldap: false,
    },
    register: { enabled: false },
    passwordReset: { enabled: false },
    password: {
      minLength: 8,
      maxLength: 128,
      requireUppercase: false,
      requireLowercase: false,
      requireNumber: false,
      requireSpecialChar: false,
    },
    otp: { length: 6, resendInterval: 60 },
    agreements: { showOnLogin: false, showOnRegister: false },
    ui: { variant: 'card' },
  }, user)
  onDestroy(() => recovery.cancel())
</script>

<div class='grid gap-3 p-4'>
  <p>{m.ui_local()}</p>
  <label class='grid gap-2'>{m.ui_name()}<Input bind:value={name} /></label>
  <Button variant='primary' onclick={async () => restored = await recovery.recover()}>{m.design_expire()}</Button>
  {#if restored}<p role='status'>{m.design_restored()} · {name}</p>{/if}
</div>
<SessionRecoveryDialog {recovery} actions={{
  login: async () => core.ok({ user }),
  register: localAction,
  sendOtp: localAction,
  requestPasswordReset: localAction,
  confirmPasswordReset: localAction,
  renewPassword: localAction,
}} />
