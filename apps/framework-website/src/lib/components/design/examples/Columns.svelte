<script lang='ts'>
  import { FormField, FormLayout, Input, Textarea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let name = $state('Yuki')
  let email = $state('yuki@example.com')
  let notes = $state('')
</script>

<div class='p-4'>
  <FormLayout columns={2} labelPosition='top'>
    <FormField label={m.ui_name()} name='name'><Input bind:value={name} /></FormField>
    <FormField label={m.design_email()} name='email'><Input type='email' bind:value={email} /></FormField>
    <FormField label={m.ui_notes()} name='notes' colSpan={2}><Textarea bind:value={notes} /></FormField>
  </FormLayout>
</div>
