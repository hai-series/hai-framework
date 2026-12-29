<script lang='ts'>
  import { Button, DatePicker } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let expanded = $state(true)
  let date = $state('')
</script>

<div class='grid gap-3 p-4'>
  <p role='status'>{m.design_applied()} · {date || m.design_all()}</p>
  <Button variant='outline' onclick={() => {
    expanded = !expanded
    date = ''
  }}>{expanded
    ? m.design_hide()
    : m.design_filters()}</Button>
  {#if expanded}
    <div>{m.design_date()}<DatePicker ariaLabel={m.design_date()} onchange={next => date = next?.toString() ?? ''} /></div>
    <Button onclick={() => expanded = false}>{m.design_search()}</Button>
  {/if}
</div>
