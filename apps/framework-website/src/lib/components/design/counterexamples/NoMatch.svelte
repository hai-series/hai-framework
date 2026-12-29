<script lang='ts'>
  import { Empty, Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let filtered = $state(true)
</script>

<div class='p-4'>
  <Switch label={m.design_city()} bind:checked={filtered} />
  {#if filtered}
    <Empty title={m.design_no_data()} />
  {:else}
    <p class='py-3'>SO-0418 · {m.design_pending()}</p>
  {/if}
</div>
