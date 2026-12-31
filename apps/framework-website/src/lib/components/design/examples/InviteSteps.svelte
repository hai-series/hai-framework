<script lang='ts'>
  import { Button, FormField, Input, Steps } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const items = [
    {
      title: m.design_email(),
    },
    {
      title: m.design_review_invite(),
    },
    {
      title: m.design_result(),
    },
  ]
  let email = $state('')
  let step = $state(0)
  let failed = $state(false)
  let attempted = false

  function submit() {
    // 第一次明确未送达，演示可安全重试的情况。
    if (!attempted) {
      attempted = true
      failed = true
      return
    }
    failed = false
    step = 2
  }
</script>

<div class='grid gap-5 p-5'>
  <Steps {items} current={step} />
  {#if step === 0}
    <form class='grid gap-4' onsubmit={(event) => {
      event.preventDefault()
      email = email.trim()
      step = 1
    }}>
      <FormField name='invite' label={m.design_email()} required errorDisplay='inline'>
        <Input type='email' required bind:value={email} placeholder='lin@example.com' />
      </FormField>
      <Button type='submit' variant='primary'>{m.design_review_invite()}</Button>
    </form>
  {:else if step === 1}
    <p>{m.design_invite_to()} <b>{email}</b></p>
    {#if failed}<p role='alert'>{m.design_invite_failed()}</p>{/if}
    <div class='flex flex-wrap justify-end gap-2'>
      <Button variant='outline' onclick={() => {
        failed = false
        step = 0
      }}>{m.ui_back()}</Button>
      <Button variant='primary' onclick={submit}>{failed
        ? m.design_retry()
        : m.design_send_invite()}</Button>
    </div>
  {:else}
    <p role='status'>{m.design_invite_sent()} · {email}</p>
  {/if}
</div>
