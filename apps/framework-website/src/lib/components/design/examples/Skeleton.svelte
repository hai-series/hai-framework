<script lang='ts'>
  import { Button, Skeleton } from '@h-ai/ui'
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

<div class='p-4'>
  <Button variant='outline' disabled={loading} onclick={refresh}>{loading
    ? m.design_loading()
    : m.design_refresh()}</Button>
  <ul aria-busy={loading}>
    {#each [418, 419, 420] as id (id)}
      <li class='flex h-14 items-center justify-between gap-2 border-b border-base-300'>
        {#if loading}
          <Skeleton width='6rem' /><Skeleton width='4rem' />
        {:else}
          <b>SO-0{id}</b>{m.design_shipped()}
        {/if}
      </li>
    {/each}
  </ul>
</div>
