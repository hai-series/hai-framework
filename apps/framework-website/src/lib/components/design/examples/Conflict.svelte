<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let draft = $state('Mina')
  let latest = $state('Mina S.')
  let version = $state(1)
  let serverVersion = $state(2)
  let conflict = $state(false)
  let saved = $state(false)

  function save() {
    if (version !== serverVersion) {
      conflict = true
      return
    }
    latest = draft
    serverVersion++
    version = serverVersion
    saved = true
  }
</script>

<div class='grid gap-3 p-4'>
  <label>{m.ui_name()}<Input bind:value={draft} oninput={() => saved = false} /></label>
  {#if conflict}
    <p role='alert'>{m.design_conflict()} · {latest}</p>
    <Button variant='outline' onclick={() => {
      version = serverVersion
      conflict = false
    }}>{m.design_reviewed()}</Button>
  {:else}
    <Button variant='primary' onclick={save}>{m.ui_save()}</Button>
  {/if}
  {#if saved}<p role='status'>{m.ui_done()}</p>{/if}
</div>
