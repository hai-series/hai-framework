<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let draft = $state('Mina')
  let conflict = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <label>{m.ui_name()}<Input bind:value={draft} oninput={() => conflict = false} /></label>
  <Button onclick={() => {
    conflict = true
    draft = 'Mina S.'
  }}>{m.ui_save()}</Button>
  {#if conflict}<p role='alert'>{m.design_conflict()}</p>{/if}
</div>
