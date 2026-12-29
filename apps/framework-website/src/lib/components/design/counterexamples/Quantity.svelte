<script lang='ts'>
  import { Button, FormField, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let quantity = $state('1')
  let checked = $state(false)
  const valid = $derived(/^[1-3]$/.test(quantity))
</script>

<form class='grid gap-4 p-5' novalidate onsubmit={(event) => {
  event.preventDefault()
  checked = true
}}>
  <FormField label={m.design_return()} name='quantity' error={checked && !valid
    ? m.design_invalid()
    : ''} errorDisplay='inline'>
    <Input type='number' bind:value={quantity} oninput={() => checked = false} />
  </FormField>
  <div class='flex items-center gap-3'>
    <Button variant='primary' type='submit'>{m.design_submit()}</Button>
    {#if valid && checked}<span role='status'>{m.ui_done()}</span>{/if}
  </div>
</form>
