<script lang='ts'>
  import { Button, Input, Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let name = $state('Yuki')
  let enabled = $state(true)
  let saved = $state('')
</script>

<div class='grid gap-4 p-4'>
  <label>{m.ui_account()} · {m.ui_name()}<Input bind:value={name} /></label>
  <Switch label={m.ui_notice()} bind:checked={enabled} />
  <div class='flex flex-wrap gap-3'>
    <Button onclick={() => saved = m.ui_account()}>{m.ui_save()}</Button>
    <Button onclick={() => saved = m.ui_notice()}>{m.ui_save()}</Button>
  </div>
  {#if saved}<p role='status'>{m.ui_done()} · {saved}</p>{/if}
</div>
