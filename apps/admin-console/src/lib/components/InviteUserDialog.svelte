<script lang='ts'>
  import { Button, FormField, FormLayout, Input, Modal, Select, ui } from '@h-ai/ui'

  import { EMAIL_REGEX, USERNAME_REGEX } from '#lib/crud/account-rules.js'
  import * as m from '#lib/paraglide/messages.js'
  import { inviteUser } from '#lib/services/invitation.js'

  interface Props {
    open: boolean
    mode: 'email' | 'phone'
    roles: { id: string, name: string }[]
    onclose: () => void
    onrefresh: () => Promise<void>
  }
  const { open, mode, roles, onclose, onrefresh }: Props = $props()
  let username = $state('')
  let email = $state('')
  let phone = $state('')
  let role = $state('')
  let loading = $state(false)
  let error = $state('')
  const roleOptions = $derived([
    {
      value: '',
      label: m.invitation_default_role(),
    },
    ...roles.map(role => ({ value: role.id, label: role.name })),
  ])
  async function submit(event: SubmitEvent) {
    event.preventDefault()
    loading = true
    error = ''
    try {
      const result = await inviteUser({
        username,
        email: email || undefined,
        phone: mode === 'phone'
          ? phone
          : undefined,
        roles: role
          ? [role]
          : undefined,
      })
      await onrefresh()
      if (!result.success) {
        error = `${ui.errorMessage(result.error, m.common_error())} ${m.invitation_check_existing()}`
        return
      }
      username = ''
      email = ''
      phone = ''
      role = ''
      onclose()
    }
    catch { error = `${m.common_network_error()} ${m.invitation_check_existing()}` }
    finally { loading = false }
  }
  ui.useToastFeedback(() => error)
</script>

<Modal {open} title={m.invitation_title()} onclose={onclose} closeOnBackdrop={!loading} closeOnEscape={!loading} showClose={!loading}>
  <form class='space-y-4' onsubmit={submit} data-testid='invite-user-form'>
    <p class='text-sm text-base-content/60'>{m.invitation_hint()}</p>
    <FormLayout columns={2}>
      <FormField errorDisplay='inline' hint={m.iam_rule_username()} label={m.iam_users_col_username()} required><Input bind:value={username} required pattern={USERNAME_REGEX.source} validationMessage={m.iam_rule_username} data-testid='invite-username' /></FormField>
      <FormField errorDisplay='inline' hint={m.iam_rule_email()} label={m.iam_users_col_email()} required={mode === 'email'}><Input type='email' bind:value={email} pattern={EMAIL_REGEX.source} validationMessage={m.iam_rule_email} required={mode === 'email'} data-testid='invite-email' /></FormField>
      {#if mode === 'phone'}<FormField errorDisplay='inline' hint={m.iam_rule_phone()} label={m.invitation_phone()} required><Input type='tel' bind:value={phone} required maxlength={32} validationMessage={m.iam_rule_phone} data-testid='invite-phone' /></FormField>{/if}
      <FormField errorDisplay='inline' hint={m.iam_rule_role()} label={m.iam_users_col_roles()}><Select bind:value={role} options={roleOptions} data-testid='invite-role' /></FormField>
    </FormLayout>
    <div class='flex justify-end gap-2'><Button variant='ghost' disabled={loading} onclick={onclose}>{m.action_cancel()}</Button><Button type='submit' {loading}>{m.invitation_send()}</Button></div>
  </form>
</Modal>
