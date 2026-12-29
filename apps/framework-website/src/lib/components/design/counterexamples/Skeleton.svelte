<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import { onDestroy } from 'svelte'

  import * as m from '#lib/paraglide/messages.js'

  let loading = $state(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  function refresh() {
    loading = true
    timer = setTimeout(() => loading = false, 1500)
  }
  onDestroy(() => clearTimeout(timer))
</script>

<div class='grid gap-3 p-4'>
  <Button disabled={loading} onclick={refresh}>{m.design_refresh()}</Button>
  {#if loading}<p role='status'>{m.design_results()} · 0</p>
  {:else}
    {#each [418, 419, 420] as id (id)}
      <p class='flex h-14 items-center justify-between border-b border-base-300'>SO-0{id} {m.design_shipped()}</p>
    {/each}
  {/if}
</div>
