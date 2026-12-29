<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const files = ['index.ts', 'view.ts']
  let selected = $state(0)
  let open = $state(true)
</script>

<div class='overflow-x-auto p-3'>
  <Button size='sm' variant='outline' onclick={() => open = !open}>{m.design_toggle()} · {m.ui_nav_projects()}</Button>
  <div class='mt-3 flex w-max gap-4'>
    {#if open}
      <div class='grid gap-1'>
        {#each files as file, i (file)}
          <Button size='sm' onclick={() => selected = i}>{file}</Button>
        {/each}
      </div>
    {/if}
    <pre class='bg-base-200 p-4'>{files[selected]} · {selected ? 'export const formats = ["grid", "table", "list"]' : 'export const pageSize = 20'} // {m.design_long()}</pre>
  </div>
</div>
