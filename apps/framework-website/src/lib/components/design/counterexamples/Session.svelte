<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let name = $state('Yuki')
  let expired = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <p>{m.ui_local()}</p>
  {#if expired}
    <p role='alert'>{m.design_expired()}</p>
    <Button onclick={() => expired = false}>{m.ui_login()}</Button>
  {:else}
    <label>{m.ui_name()}<Input bind:value={name} /></label>
    <Button onclick={() => {
      expired = true
      name = ''
    }}>{m.design_expire()}</Button>
  {/if}
</div>
