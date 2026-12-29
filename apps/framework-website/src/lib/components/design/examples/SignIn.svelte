<script lang='ts'>
  import { core } from '@h-ai/core'
  import { AuthPanel, AuthShell, Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let done = $state(false)
  async function finish() {
    done = true
    return core.ok(undefined)
  }
  const actions = {
    login: finish,
    register: finish,
    sendOtp: async () => core.ok(undefined),
    requestPasswordReset: finish,
    confirmPasswordReset: finish,
    renewPassword: finish,
  }
</script>

<div class='p-3'>
  <p class='mb-3 text-sm text-base-content/75'>{m.ui_local()}</p>
  <AuthShell variant='card' class='min-h-96'>
    {#if done}
      <Button onclick={() => done = false}>{m.ui_back()}</Button>
    {:else}
      <AuthPanel embedded {actions} config={{
        login: {
          password: true,
          email: false,
          sms: false,
          ldap: false,
        },
        register: { enabled: false },
        passwordReset: { enabled: true },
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
      }} />
    {/if}
  </AuthShell>
</div>
