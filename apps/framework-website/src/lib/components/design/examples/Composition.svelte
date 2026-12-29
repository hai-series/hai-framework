<script lang='ts'>
  import { TableToolbar } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let submitted = $state('')
  let requests = $state(0)
  function search(value: string) {
    submitted = value.trim()
    requests++
  }
</script>

<div class='grid gap-4 p-4'>
  <TableToolbar searchPlaceholder={m.design_search()} onsearch={search} onclearfilters={() => search('')} />
  <p role='status'>{m.design_queries()} · {requests} {submitted}</p>
</div>
