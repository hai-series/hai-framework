<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let email = $state('lin.example.com')
  let name = $state('Lin')
  let error = $state(false)
</script>

<div class='grid gap-3 p-4'>
  {#if error}<p class='text-error' role='alert'>{m.design_invalid()}</p>{/if}
  <label>{m.design_email()}<Input bind:value={email} /></label>
  <label>{m.ui_name()}<Input bind:value={name} /></label>
  <Button onclick={() => error = !email.includes('@')}>{m.design_submit()}</Button>
</div>
