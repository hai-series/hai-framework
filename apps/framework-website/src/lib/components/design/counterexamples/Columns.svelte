<script lang='ts'>
  import { FormField, Input, Textarea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let name = $state('Yuki')
  let email = $state('yuki@example.com')
  let notes = $state(m.ui_design_text())
</script>

<div class='grid grid-cols-2 gap-3 p-4'>
  <FormField name='name' label={m.ui_name()}><Input bind:value={name} /></FormField>
  <FormField name='email' label={m.design_email()}><Input bind:value={email} /></FormField>
  <FormField name='notes' label={m.ui_notes()}><Textarea bind:value={notes} /></FormField>
</div>
