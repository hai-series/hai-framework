<script lang='ts'>
  import { resolve } from '$app/paths'
  import { Button, InfiniteScroll, Input, PullRefresh } from '@h-ai/ui'
  import PhotoHistory from '#lib/components/PhotoHistory.svelte'
  import { getCart, products } from '#lib/demo-cart.svelte.js'
  import * as m from '#lib/paraglide/messages.js'

  const cart = getCart()
  let history: PhotoHistory
  const pageSize = 4
  let searchValue = $state('')
  const filtered = $derived(products.filter(item => item.name().toLowerCase().includes(searchValue.trim().toLowerCase())))
  let count = $derived(Math.min(filtered.length, pageSize))

  async function refresh() {
    count = pageSize
    await history.reload()
  }
</script>

<svelte:head>
  <title>{m.app_title()}</title>
</svelte:head>

<PullRefresh onrefresh={refresh}>
  <div class='mx-auto max-w-4xl px-4 py-5 space-y-6'>
    <section class='space-y-3'>
      <h1 class='text-2xl font-semibold'>{m.home_photo()}</h1>
      <p class='text-sm text-base-content/80'>{m.discover_subtitle()}</p>
      <a class='btn btn-primary w-full sm:w-auto' href={resolve('discover')}>
        <span class='icon-[tabler--camera] size-5'></span>{m.home_start()}
      </a>
    </section>
    <PhotoHistory limit={2} bind:this={history} />
    <section id='demo' class='border-t border-base-300 pt-5 space-y-3'>
      <div class='flex items-center justify-between gap-3'>
        <h2 class='font-semibold'>{m.home_demo()}</h2>
        <a href={resolve('cart')} class='btn btn-ghost'>
          {m.cart_title()} <span aria-live='polite'>{cart.items.reduce((sum, item) => sum + item.qty, 0)}</span>
        </a>
      </div>
      <p class='text-sm text-base-content/80'>{m.demo_note()}</p>
      <label class='sr-only' for='product-search'>{m.home_search_placeholder()}</label>
      <Input id='product-search' bind:value={searchValue} placeholder={m.home_search_placeholder()} />
      {#if filtered.length === 0}
        <p role='status'>{m.home_no_match()}</p>
        <Button variant='outline' onclick={() => searchValue = ''}>{m.home_clear()}</Button>
      {:else}
        <InfiniteScroll onloadmore={async () => { count += pageSize }} hasMore={count < filtered.length}>
          <div class='grid gap-x-6 md:grid-cols-2'>
            {#each filtered.slice(0, count) as item (item.id)}
              <div class='flex items-center gap-3 py-3 border-b border-base-300'>
                <span class={`${item.icon} size-6 text-base-content/75`}></span>
                <div class='flex-1 min-w-0'>
                  <h3 class='font-medium text-sm'>{item.name()}</h3>
                  <p class='text-sm tabular-nums'>¥{item.price}</p>
                </div>
                <Button variant='outline' size='sm' onclick={() => cart.add(item)}>
                  {m.home_add()}<span class='sr-only'>{item.name()}</span>
                </Button>
              </div>
            {/each}
          </div>
        </InfiniteScroll>
      {/if}
    </section>
  </div>
</PullRefresh>
