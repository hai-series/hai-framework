<script lang='ts'>
  import { Button, FormField, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let quantity = $state('1')
  let checked = $state(false)
  const valid = $derived(/^[1-3]$/.test(quantity))
  const error = $derived(checked && !valid
    ? m.design_limit()
    : '')
</script>

<form class='grid gap-4 p-5' novalidate onsubmit={(event) => {
  event.preventDefault()
  checked = true
}}>
  <FormField label={m.design_return()} name='quantity' {error} errorDisplay='inline'>
    <Input type='number' validationMessage={m.design_limit()} min={1} max={3} step={1} bind:value={quantity} oninput={() => checked = false} />
  </FormField>
  <div class='flex items-center gap-3'>
    <Button type='submit' variant='primary'>{m.design_submit()}</Button>
    {#if checked && valid}<span role='status'>{m.ui_done()}</span>{/if}
  </div>
</form>
