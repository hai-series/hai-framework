<script lang='ts'>
  import type { VisionRecord } from '#lib/services/photos.js'
  import { resolve } from '$app/paths'
  import { Badge, Button, Card, Empty, Tag } from '@h-ai/ui'
  import { onMount } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { getHistory } from '#lib/services/photos.js'

  const { limit }: { limit?: number } = $props()
  let history = $state<VisionRecord[]>([])
  let status = $state<'loading' | 'ok' | 'failed' | 'guest'>('loading')
  let revision = 0

  export async function reload() {
    const current = ++revision
    status = 'loading'
    const result = await getHistory()
    if (current !== revision)
      return
    history = result.status === 'ok'
      ? result.data.slice(0, limit)
      : []
    status = result.status
  }

  onMount(() => {
    void reload()
  })
</script>

<section class={status === 'guest'
  ? 'flex flex-wrap items-center justify-between gap-x-3 border-b border-base-content/10 pb-3'
  : 'space-y-2'} id='history'>
  <h2 class='font-semibold text-base'>{m.discover_history()}</h2>

  {#if status === 'loading'}
    <p role='status'>{m.load_loading()}</p>
  {:else if status === 'guest'}
    <a class='flex min-h-11 items-center gap-1 text-sm font-medium hai-fg-primary hover:underline' href={resolve('auth/login')}>
      {m.history_login()}<span class='icon-[tabler--chevron-right] size-4' aria-hidden='true'></span>
    </a>
  {:else if status === 'failed'}
    <p role='alert'>{m.discover_history_failed()}</p>
    <Button variant='outline' onclick={reload}>{m.discover_history_retry()}</Button>
  {:else if history.length === 0}
    <Card shadow='sm' bordered>
      <Empty title={m.discover_empty()} icon='search' size='sm' />
    </Card>
  {:else}
    {#each history as item (item.id)}
      <Card shadow='sm' padding='sm'>
        <div class='flex items-start justify-between gap-3'>
          <div>
            <p class='font-medium text-sm line-clamp-2'>{item.analysis}</p>
            <p class='text-xs text-base-content/80 mt-1'>{new Date(item.createdAt).toLocaleString()}</p>
          </div>
          <Badge variant='ghost'>
            {#if item.confidence == null}{m.discover_confidence_unknown()}{:else}{Math.round(item.confidence * 100)}%{/if}
          </Badge>
        </div>
        {#if item.tags.length > 0}
          <div class='flex flex-wrap gap-1 mt-2'>
            {#each item.tags as tag, tagIndex (`${item.id}:${tagIndex}:${tag}`)}
              <Tag text={tag} size='sm' outline />
            {/each}
          </div>
        {/if}
      </Card>
    {/each}
  {/if}
</section>
