<script lang='ts'>
  import { FormField, PasswordInput } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let value = $state('')
</script>

<div class='grid gap-3 p-4'>
  <p class='text-sm text-base-content/75'>{m.ui_local()}</p>
  <FormField name='password' label={m.design_password()}>
    <PasswordInput bind:value autocomplete='new-password' />
  </FormField>
</div>
