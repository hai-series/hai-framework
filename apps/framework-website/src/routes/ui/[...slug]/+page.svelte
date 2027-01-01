<script lang='ts'>
  import type { PageProps } from './$types'
  import { afterNavigate } from '$app/navigation'
  import { resolve } from '$app/paths'
  import CatalogTheme from '#lib/components/ui/CatalogTheme.svelte'
  import LayoutGallery from '#lib/components/ui/LayoutGallery.svelte'
  import Playground from '#lib/components/ui/Playground.svelte'
  import { localizedDocSlug } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'

  const { data }: PageProps = $props()
  let query = $state('')
  let mobile = $state(false)
  let sidebar: HTMLElement
  const title = $derived(data.item?.name ?? (data.slug
    ? m.ui_layouts()
    : m.site_ui()))
  const names = $derived(Object.fromEntries(data.index.map(({ name }) => [
    name,
    m.ui_component_name({ name }, { locale: data.locale }),
  ])))
  const filter = $derived(query.trim().toLowerCase())
  const results = $derived(data.index.filter(item => `${names[item.name]} ${item.name} ${item.group} ${item.description}`.toLowerCase().includes(filter)))
  const groups = $derived([
    ...new Set(results.map(item => item.group)),
  ])

  afterNavigate(() => {
    mobile = false
    const active = sidebar?.querySelector<HTMLElement>('[aria-current]')
    if (active && (active.offsetTop < sidebar.scrollTop || active.offsetTop > sidebar.scrollTop + sidebar.clientHeight - 40))
      sidebar.scrollTop = active.offsetTop - sidebar.clientHeight / 2
  })
</script>

<svelte:head>
  <title>{title} · @h-ai/ui</title>
  <meta name='description' content={data.item?.description ?? m.ui_intro()} />
</svelte:head>

{#snippet componentName(name: string)}
  <span>{names[name]}</span>
  {#if names[name] !== name}<span class='identifier' lang='en'>{name}</span>{/if}
{/snippet}

<div class='ui-shell'>
  <div class='catalog-tools'>
    <button type='button' class='mobile-menu btn btn-sm' aria-expanded={mobile} onclick={() => mobile = !mobile}>
      <span class='icon-[tabler--menu-2] size-4'></span>{m.ui_mobile_menu()}
    </button>
    <CatalogTheme />
  </div>
  <aside bind:this={sidebar} class={{ mobile }}>
    <label class='input input-sm mb-4 flex w-full items-center'>
      <span class='icon-[tabler--search] size-4'></span>
      <input type='search' bind:value={query} placeholder={m.ui_search()} aria-label={m.ui_search()} />
    </label>
    <nav aria-label={m.site_ui()}>
      <a href={resolve('/ui/[...slug]', {
        slug: localizedDocSlug('', data.locale),
      })} aria-current={!data.slug
        ? 'page'
        : undefined}>
        <span class='icon-[tabler--components] size-4'></span>{m.ui_index()} <small>{data.index.length}</small>
      </a>
      <a href={resolve('/ui/[...slug]', {
        slug: localizedDocSlug('layouts', data.locale),
      })} aria-current={data.slug === 'layouts'
        ? 'page'
        : undefined}>
        <span class='icon-[tabler--layout] size-4'></span>{m.ui_layouts()}
      </a>
      {#each groups as group (group)}
        <h2>{group}</h2>
        {#each results.filter(entry => entry.group === group) as item (item.name)}
          <a class='component-name' href={resolve('/ui/[...slug]', {
            slug: localizedDocSlug(item.slug, data.locale),
          })} aria-current={data.slug === item.slug
            ? 'page'
            : undefined}>{@render componentName(item.name)}</a>
        {/each}
      {:else}
        <p class='mt-4 text-sm opacity-65'>{m.ui_empty()}</p>
      {/each}
    </nav>
  </aside>
  <div class='content'>
    {#if data.item}
      {#key data.item.name}
        <Playground item={data.item} fields={data.fields} />
      {/key}
    {:else if data.slug === 'layouts'}
      <LayoutGallery />
    {:else}
      <h1 class='ui-title'>{title}</h1>
      <p class='mt-3 text-base-content/70'>{m.ui_intro()}</p>
      <a href={resolve('/ui/[...slug]', {
        slug: localizedDocSlug('layouts', data.locale),
      })} class='cover'>
        <div class='max-w-lg space-y-2'>
          <h2 class='flex items-center gap-2 text-xl font-semibold'>{m.ui_layouts()} <span class='icon-[tabler--arrow-up-right] size-5'></span></h2>
          <p class='text-sm'>{m.ui_auth()} · {m.ui_admin()} · {m.ui_settings()} · {m.ui_app()} · {m.ui_detail()} · {m.ui_portal()}</p>
        </div>
      </a>
      {#each groups as group (group)}
        <section class='mt-9'>
          <h2 class='mb-4 text-lg font-semibold'>{group}</h2>
          <div class='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
            {#each results.filter(entry => entry.group === group) as item (item.name)}
              <a href={resolve('/ui/[...slug]', {
                slug: localizedDocSlug(item.slug, data.locale),
              })} class='block min-w-0 rounded-xl border border-base-300 p-4 hover:border-primary'>
                <span class='float-end icon-[tabler--arrow-up-right] size-4 opacity-50'></span>
                <b class='component-name text-sm'>{@render componentName(item.name)}</b>
                <p class='mt-2 line-clamp-2 text-sm leading-6 text-base-content/65'>{item.description}</p>
              </a>
            {/each}
          </div>
        </section>
      {:else}
        <p>{m.ui_empty()}</p>
      {/each}
    {/if}
  </div>
</div>

<style>
  .ui-shell { max-width: 90rem; margin-inline: auto; padding-inline: clamp(1rem, 4vw, 3rem); display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: clamp(1rem, 4vw, 4rem); }
  .catalog-tools { grid-area: 1 / 2; place-self: start end; position: relative; margin-top: 2.5rem; }
  .content { grid-area: 1 / 2; min-width: 0; padding-block: 2.5rem 5rem; overflow-wrap: anywhere; }
  @media (min-width: 851px) {
    .content :global(.ui-title) { padding-inline-end: 14rem; }
  }
  .content :global(.ui-title) { font-size: clamp(1.65rem, 3vw, 2.3rem); font-weight: 650; letter-spacing: -.035em; line-height: 1.2; }
  .cover {
    margin-top: 1.5rem; display: flex; align-items: center; padding: 2rem; min-height: 9rem;
    background: linear-gradient(90deg, #deefff 15%, #deefffdd 45%, transparent 95%), url('/hai-coast.webp') center 60% / cover;
    color: #123462; border-radius: .95rem;
  }
  aside { position: sticky; height: calc(100dvh - 5rem); top: 5rem; overflow-y: auto; padding: 2rem 1rem 3rem 0; scrollbar-width: thin; }
  nav h2 { margin: 1.6rem 0 .45rem .6rem; font-size: .76rem; font-weight: 600; opacity: .6; }
  nav a { display: flex; gap: .5rem; align-items: center; padding: .42rem .6rem; border-radius: .5rem; font-size: .87rem; overflow-wrap: anywhere; }
  nav a:hover { background: var(--color-base-200); }
  nav a[aria-current] { color: var(--color-primary); background: color-mix(in oklab, currentColor 10%, transparent); font-weight: 600; }
  .component-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: .08rem .5rem; }
  .identifier { font-size: .76rem; font-weight: 400; opacity: .7; }
  .mobile-menu { display: none; }
  @media (max-width: 850px) {
    .ui-shell { display: block; }
    .content { padding-top: 1rem; }
    .catalog-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; margin-top: 1rem; }
    .mobile-menu { display: flex; }
    aside { display: none; position: relative; top: auto; height: 55dvh; }
    aside.mobile { display: block; }
  }
</style>
