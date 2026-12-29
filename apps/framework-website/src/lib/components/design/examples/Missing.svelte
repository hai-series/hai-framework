<script lang='ts'>
  import { Badge, Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let visible = $state(false)
  const values = [0, null, 12]
</script>

<div class='space-y-3 p-4'>
  <Switch label={m.design_access()} bind:checked={visible} />
  {#each values as value, i (i)}
    <div class='flex justify-between gap-2 border-t border-base-300 pt-3'>
      SO-0{418 + i}
      {#if i === 2 && !visible}
        <Badge>{m.design_restricted()}</Badge>
      {:else if value === null}
        <Badge variant='warning'>{m.design_missing()}</Badge>
      {:else}
        <b>{value}</b>
      {/if}
    </div>
  {/each}
</div>
