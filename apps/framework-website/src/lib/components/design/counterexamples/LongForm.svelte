<script lang='ts'>
  import { Button, Drawer, FormField, Textarea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  const fields = [
    m.ui_design(),
    m.ui_release(),
    m.ui_team(),
    m.ui_tasks(),
    m.ui_notes(),
  ]
  const notes = $state(fields.map(() => ''))
  let checked = $state(false)
</script>

<div class='p-4'>
  <Button onclick={() => open = true}>{m.design_edit()}</Button>
</div>
<Drawer title={m.design_edit()} bind:open>
  <div class='grid gap-5'>
    {#each fields as label, i (label)}
      <FormField {label} name={`note-${i}`}><Textarea rows={6} bind:value={notes[i]} /></FormField>
    {/each}
    {#if checked && !notes.at(-1)?.trim()}<p role='alert'>{m.design_invalid()}</p>{/if}
    <Button onclick={() => {
      checked = true
      if (notes.at(-1)?.trim())
        open = false
    }}>{m.ui_save()}</Button>
  </div>
</Drawer>
