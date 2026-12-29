<script lang='ts'>
  import { FormField, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let email = $state('lin.example.com')
  let touched = $state(false)
  const error = $derived(touched && !/^[^@\s]+@[^\s@][^\s.@]*\.[^\s@]+$/.test(email)
    ? m.design_format()
    : '')
</script>

<div class='grid gap-4 p-5'>
  <FormField name='email' label={m.design_email()} errorDisplay='inline' {error}>
    <Input bind:value={email} type='email' validationMessage={m.design_format()} onblur={() => touched = true} />
  </FormField>
  <FormField name='name' label={m.ui_name()}><Input value='Lin' /></FormField>
</div>
