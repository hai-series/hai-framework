<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let reset = $state(false)
  let email = $state('')
</script>

<div class='max-h-80 overflow-y-auto'>
  <div class='grid h-72 place-items-center bg-primary p-6 text-3xl text-primary-content'>{m.ui_title()}</div>
  <div class='grid gap-3 p-4'>
    <p>{m.ui_local()}</p>
    <label>{m.design_email()}<Input bind:value={email} /></label>
    <Button onclick={() => reset = !reset}>{reset
      ? m.ui_back()
      : m.ui_forgot()}</Button>
    {#if reset}<p>{m.ui_forgot()}</p>{/if}
  </div>
</div>
