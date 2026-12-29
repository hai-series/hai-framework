<script lang='ts'>
  import { Empty, Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let searching = $state(false)
</script>

<div class='p-4'>
  <Switch label={m.design_simulate()} bind:checked={searching} />
  <Empty title={m.design_no_data()} />
</div>
