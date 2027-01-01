<script lang='ts'>
  import { browser } from '$app/env'
  import { resolve } from '$app/paths'
  import { page } from '$app/state'
  import { localizedDocSlug } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'
  import { uiSlug } from '#lib/ui-catalog.js'
  import Source from './Source.svelte'

  const examples = [
    {
      id: 'auth',
      label: m.ui_auth(),
      file: 'Auth',
      components: ['AuthShell', 'AuthPanel'],
    },
    {
      id: 'admin',
      label: m.ui_admin(),
      file: 'Admin',
      components: [
        'SplitPane',
        'WorkspaceLayout',
        'CrudPage',
        'Drawer',
      ],
    },
    {
      id: 'settings',
      label: m.ui_settings(),
      file: 'Settings',
      components: ['SettingsLayout', 'ThemeToggle'],
    },
    {
      id: 'mobile',
      label: m.ui_app(),
      file: 'Mobile',
      components: [
        'PageLayout',
        'SafeArea',
        'AppBar',
        'BottomNav',
      ],
    },
    {
      id: 'inbox',
      label: m.ui_detail(),
      file: 'Inbox',
      components: ['MasterDetail'],
    },
    {
      id: 'portal',
      label: m.ui_portal(),
      file: 'Portal',
      components: ['PageLayout', 'SplitPane'],
    },
  ]
  const current = $derived(examples.find(entry => `#${entry.id}` === page.url.hash) ?? examples[0])
  let narrow = $state(false)
  let revision = $state(0)
  const code = import.meta.glob<string>('./layouts/*.svelte', { query: '?raw', import: 'default', eager: true })
  const layouts = import.meta.glob<{ default: import('svelte').Component }>('./layouts/*.svelte')
</script>

<div class='space-y-5'>
  <h1 class='ui-title'>{m.ui_layouts()}</h1>
  <p class='text-sm leading-6 text-base-content/70'>{m.ui_layout_intro()}</p>
  <nav class='grid grid-cols-3 gap-2 md:grid-cols-6' aria-label={m.ui_layouts()}>
    {#each examples as item (item.id)}
      <a id={item.id} class='plan' href='#{item.id}' aria-current={item === current
        ? 'page'
        : undefined}>
        <div class='diagram {item.id}' aria-hidden='true'><i></i><i></i><i></i></div>
        {item.label}
      </a>
    {/each}
  </nav>
  <div class='flex flex-wrap items-center justify-between gap-2'>
    <div class='flex flex-wrap gap-3 font-mono text-xs text-base-content/70'>
      {#each current.components as name (name)}
        <a class='link underline-offset-4 hover:text-primary' href={resolve('/ui/[...slug]', {
          slug: localizedDocSlug(uiSlug(name), getLocale()),
        })}>{name}</a>
      {/each}
    </div>
    <div class='flex items-center gap-2'>
      <button type='button' class='btn btn-sm btn-ghost' onclick={() => narrow = !narrow}>{narrow
        ? m.ui_wide()
        : m.ui_phone()}</button>
      <button type='button' class='btn btn-sm btn-outline' onclick={() => revision++}>{m.ui_reset()}</button>
    </div>
  </div>
  <div class={[
    'mx-auto overflow-clip rounded-xl border border-base-300 bg-base-200/30',
    { 'max-w-sm': narrow },
  ]}
       data-layout-example={current.id}>
    {#key revision}
      {#if browser}
        {#await layouts[`./layouts/${current.file}.svelte`]()}
          <div class='skeleton h-96'></div>
        {:then module}
          <module.default />
        {/await}
      {/if}
    {/key}
  </div>
  <details>
    <summary class='mb-3 cursor-pointer font-semibold'>{m.ui_source()}</summary>
    <Source code={code[`./layouts/${current.file}.svelte`]} />
  </details>
</div>

<style>
  .plan {
    scroll-margin-top: 9rem;
    display: grid; justify-items: center; gap: .65rem; padding: .9rem .3rem;
    border: 1px solid var(--color-base-300); border-radius: .75rem;
    font-weight: 500; font-size: .82rem; text-align: center;
  }
  .plan:is(:hover, [aria-current]) {
    border-color: var(--color-primary); color: var(--color-primary);
    background: color-mix(in oklab, var(--color-primary) 5%, transparent);
  }
  .diagram {
    width: 62px; height: 40px; display: grid; grid-template-columns: 1fr 2fr;
    grid-template-rows: 1fr 3fr; border: 1.5px solid currentColor; border-radius: 5px; gap: 3px; padding: 3px;
  }
  i { background: currentColor; opacity: .14; border-radius: 2px; }
  i:first-child { grid-row: span 2; opacity: .65; }
  .admin { grid-template-columns: 1fr 1fr 2fr; grid-template-rows: 1fr; }
  .admin i:first-child { grid-row: auto; }
  .admin i:nth-child(2) { opacity: .4; }
  .auth { grid-template-columns: 1fr 1fr; }
  .auth i:nth-child(2), .inbox i:nth-child(2) { grid-row: span 2; }
  .auth i:last-child, .inbox i:last-child { display: none; }
  .settings i:first-child, .portal i:first-child { grid-row: auto; grid-column: span 2; }
  .portal { grid-template-columns: 2fr 1fr; }
  .mobile { width: 26px; grid-template-columns: 1fr; grid-template-rows: 1fr 3fr 1fr; }
  .mobile i:first-child { grid-row: auto; }
  .mobile i:last-child { opacity: .65; }
</style>
