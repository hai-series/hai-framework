<script lang='ts'>
  import { Button, Drawer, FormField, Textarea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let saved = $state(false)
  const fields = [
    m.ui_design(),
    m.ui_release(),
    m.ui_team(),
    m.ui_tasks(),
  ]
  let update = $state('')
  let checked = $state(false)
  let lastField = $state<HTMLTextAreaElement>()
  const error = $derived(checked && !update.trim()
    ? m.design_update_required()
    : '')
  const notes = $state(fields.map(() => ''))
</script>

<div class='flex flex-wrap items-center gap-3 p-5'>
  <Button variant='primary' onclick={() => {
    saved = false
    checked = false
    open = true
  }}>{m.design_edit()}</Button>
  {#if saved}<span role='status'>{m.ui_done()}</span>{/if}
</div>
<Drawer bind:open title={m.design_edit()}>
  <div class='grid gap-5'>
    {#each fields as label, i (label)}
      <FormField {label} name={`note-${i}`}>
        <Textarea rows={5} bind:value={notes[i]} />
      </FormField>
    {/each}
    <FormField label={m.ui_notes()} name='update' required {error} errorDisplay='inline'>
      <Textarea rows={4} required validationMessage={m.design_update_required()} bind:textareaRef={lastField} bind:value={update} />
    </FormField>
  </div>
  {#snippet footer()}
    <Button variant='primary' onclick={() => {
      checked = true
      if (error) {
        lastField?.focus()
        lastField?.scrollIntoView({ block: 'center' })
        return
      }
      open = false
      saved = true
    }}>{m.ui_save()}</Button>
  {/snippet}
</Drawer>
