<script lang='ts'>
  import { resolve } from '$app/paths'
  import { Button, Empty, InfiniteScroll, Input, PullRefresh } from '@h-ai/ui'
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
  <div class='mx-auto max-w-4xl space-y-4 px-4 py-4 sm:space-y-5 sm:px-6 sm:py-6'>
    <section class='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-5 overflow-hidden rounded-box bg-primary p-5 text-primary-content sm:gap-x-8 sm:px-9 sm:py-7'>
      <div class='min-w-0'>
        <h1 class='text-[1.375rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl'>{m.home_photo()}</h1>
        <p class='mt-2 max-w-md text-sm leading-relaxed text-pretty sm:text-base'>{m.discover_subtitle()}</p>
      </div>
      <!-- 叠放的相片和取景框共用主题前景色，切换明暗主题时保留层次。 -->
      <svg aria-hidden='true' viewBox='0 0 200 150' class='w-[clamp(4.5rem,22vw,6rem)] sm:row-span-2 sm:w-48' fill='none'>
        <rect x='29' y='36' width='125' height='98' rx='9' transform='rotate(-13 29 36)' fill='currentColor' opacity='.26' />
        <g transform='rotate(8 105 76)'>
          <rect x='42' y='23' width='128' height='108' rx='9' fill='currentColor' />
          <rect x='50' y='31' width='112' height='79' rx='4' fill='var(--color-primary)' opacity='.17' />
          <circle cx='130' cy='53' r='12' fill='var(--color-primary)' opacity='.6' />
          <path d='M50 87 83 57 126 100 153 77 162 84V110H50Z' fill='var(--color-primary)' opacity='.55' />
          <path d='M50 103 80 81 103 94 133 69 162 93V110H50Z' fill='var(--color-primary)' />
        </g>
        <path d='M26 14H10V30M174 14H190V30M10 120V136H26M174 136H190V120' stroke='currentColor' stroke-width='4' stroke-linecap='round' stroke-linejoin='round' />
      </svg>
      <a class='btn col-span-2 min-h-11 border-transparent bg-base-100 text-base-content shadow-none hover:bg-base-200 sm:col-span-1 sm:justify-self-start sm:px-5' href={resolve('discover')}>
        <span class='icon-[tabler--camera] size-5' aria-hidden='true'></span>{m.home_start()}
      </a>
    </section>
    <PhotoHistory limit={2} bind:this={history} />
    <section id='demo' class='space-y-3'>
      <div class='flex items-center justify-between gap-3'>
        <h2 class='text-lg font-semibold tracking-tight'>{m.home_demo()}</h2>
        <a href={resolve('cart')} class='btn btn-ghost min-h-11 shrink-0 gap-2 px-2'>
          <span class='icon-[tabler--shopping-cart] size-5' aria-hidden='true'></span>
          <span class='sr-only sm:not-sr-only'>{m.cart_title()}</span>
          <span class='badge badge-primary badge-sm tabular-nums' aria-live='polite'>{cart.items.reduce((sum, item) => sum + item.qty, 0)}</span>
        </a>
      </div>
      <div class='grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(14rem,35%)] sm:gap-6'>
        <p class='text-sm leading-relaxed text-pretty text-base-content/75'>{m.demo_note()}</p>
        <div class='relative min-w-0'>
          <span class='icon-[tabler--search] pointer-events-none absolute start-3 top-1/2 z-1 size-4 -translate-y-1/2 text-base-content/70' aria-hidden='true'></span>
          <label class='sr-only' for='product-search'>{m.home_search_placeholder()}</label>
          <Input id='product-search' class='ps-9' bind:value={searchValue} placeholder={m.home_search_placeholder()} />
        </div>
      </div>
      {#if filtered.length === 0}
        <div role='status'>
          <Empty icon='search' size='sm' title={m.home_no_match()}>
            {#snippet action()}
              <Button variant='outline' onclick={() => searchValue = ''}>{m.home_clear()}</Button>
            {/snippet}
          </Empty>
        </div>
      {:else}
        <InfiniteScroll onloadmore={async () => { count += pageSize }} hasMore={count < filtered.length}>
          <div class='grid gap-x-6 md:grid-cols-2'>
            {#each filtered.slice(0, count) as item (item.id)}
              <div class='flex items-center gap-3 border-b border-base-content/10 py-3 sm:py-4'>
                <span class='grid size-11 shrink-0 place-items-center rounded-box bg-primary/[.07] sm:size-14' aria-hidden='true'>
                  <span class={`${item.icon} size-6 hai-fg-primary`}></span>
                </span>
                <div class='flex-1 min-w-0'>
                  <h3 class='text-sm font-medium wrap-anywhere sm:text-base'>{item.name()}</h3>
                  <p class='mt-0.5 text-sm font-semibold tabular-nums'>¥{item.price}</p>
                </div>
                <Button variant='outline' size='sm' class='min-h-11 shrink-0 border-base-content/30' onclick={() => cart.add(item)}>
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
