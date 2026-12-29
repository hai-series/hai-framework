<script lang='ts'>
  import { FormField, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let value = $state('')
</script>

<div class='grid gap-3 p-4'>
  <p class='text-sm'>{m.ui_local()}</p>
  <FormField name='password' label={m.design_password()}>
    <Input type='password' bind:value autocomplete='new-password' />
  </FormField>
</div>
