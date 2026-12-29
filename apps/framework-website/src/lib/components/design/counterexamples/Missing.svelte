<script lang='ts'>
  import { Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let visible = $state(false)
  const values = [0, null, 12]
</script>

<div class='space-y-3 p-4'>
  <Switch label={m.design_access()} bind:checked={visible} />
  {#each values as value, i (i)}
    <div class='flex justify-between border-t border-base-300 pt-3'>
      SO-0{418 + i}
      <b>{i === 2 && !visible
        ? 0
        : value ?? 0}</b>
    </div>
  {/each}
</div>
