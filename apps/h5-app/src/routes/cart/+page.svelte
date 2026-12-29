<script lang='ts'>
  /**
   * 购物车页 — 使用 SwipeCell 滑动删除
   */
  import { resolve } from '$app/paths'
  import { Empty, IconButton, SwipeCell } from '@h-ai/ui'
  import { getCart } from '#lib/demo-cart.svelte.js'

  import * as m from '#lib/paraglide/messages.js'

  const { items } = getCart()
  const total = $derived(items.reduce((sum, item) => sum + item.price * item.qty, 0))

  function removeItem(id: number) {
    const index = items.findIndex(item => item.id === id)
    if (index >= 0)
      items.splice(index, 1)
  }

</script>

<svelte:head>
  <title>{m.cart_title()} - {m.app_title()}</title>
</svelte:head>

<div class='mx-auto w-full max-w-3xl px-4 py-5 sm:px-8 sm:py-9'>
  <header class='border-b border-base-content/15 pb-5'>
    <h1 class='text-2xl font-semibold tracking-tight sm:text-3xl'>{m.cart_title()}</h1>
    <p class='mt-2 text-sm leading-relaxed text-pretty text-base-content/80'>{m.demo_note()}</p>
  </header>

  {#if items.length === 0}
    <Empty title={m.cart_empty()} icon='inbox'>
      {#snippet action()}
        <a class='btn btn-primary' href={resolve('/#demo')}>{m.cart_go_shopping()}</a>
      {/snippet}
    </Empty>
  {:else}
    <div class='divide-y divide-base-content/10 [&_button]:scroll-mb-20'>
      {#each items as item (item.id)}
        <SwipeCell
          actions={[
            {
              id: 'delete',
              label: m.swipe_delete(),
              variant: 'error',
            },
          ]}
          onaction={() => removeItem(item.id)}
        >
          <div class='grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 bg-base-100 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-6 sm:py-5'>
            <span class='grid size-12 place-items-center rounded-box bg-primary/[.07] text-2xl hai-fg-primary sm:size-16' aria-hidden='true'>
              <span class={item.icon}></span>
            </span>
            <div class='min-w-0'>
              <h3 class='font-medium wrap-anywhere'>{item.name()}</h3>
              <p class='mt-1 font-semibold tabular-nums'>¥{item.price}</p>
            </div>
            <div class='col-span-full flex flex-wrap items-center justify-between gap-3 px-1 sm:col-span-1 sm:gap-6'>
              <div class='flex items-center rounded-field border border-base-content/20'>
                <IconButton variant='ghost' size='sm' class='min-h-10 min-w-10 rounded-field' disabled={item.qty <= 1} ariaLabel={m.cart_decrease_qty()} onclick={() => {
                  if (item.qty > 1)
                    item.qty--
                }}>
                  <span class='icon-[tabler--minus] size-4'></span>
                </IconButton>
                <span class='min-w-8 text-center text-sm font-semibold tabular-nums'>{item.qty}</span>
                <IconButton variant='ghost' size='sm' class='min-h-10 min-w-10 rounded-field' ariaLabel={m.cart_increase_qty()} onclick={() => item.qty++}>
                  <span class='icon-[tabler--plus] size-4'></span>
                </IconButton>
              </div>
              <IconButton variant='ghost' size='sm' ariaLabel={m.cart_remove_item()} class='min-h-10 min-w-10 text-base-content/75 hover:bg-error/10 hover:text-error' onclick={() => removeItem(item.id)}>
                <span class='icon-[tabler--trash] size-5'></span>
              </IconButton>
            </div>
          </div>
        </SwipeCell>
      {/each}
    </div>

    <div class='sticky bottom-0 border-t border-base-content/15 bg-base-100 py-3'>
      <span class='flex flex-wrap items-baseline justify-between gap-3 rounded-box bg-base-200 px-4 py-3 font-semibold'>{m.cart_total_label()}<span class='text-2xl tracking-tight tabular-nums hai-fg-primary'>¥{total}</span></span>
    </div>
  {/if}
</div>
