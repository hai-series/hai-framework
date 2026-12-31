<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let email = $state('')
  let review = $state(false)
</script>

<div class='grid gap-3 p-4'>
  {#if review}
    <p>{m.design_invite_to()} {email}</p>
    <Button onclick={() => {
      email = ''
      review = false
    }}>{m.ui_back()}</Button>
    <Button onclick={() => {
      email = ''
      review = false
    }}>{m.design_send_invite()}</Button>
  {:else}
    <label>{m.design_email()}<Input type='email' bind:value={email} /></label>
    <Button onclick={() => review = true}>{m.design_review_invite()}</Button>
  {/if}
</div>
