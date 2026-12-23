<script lang='ts'>
  import { AppBar, BottomNav, PageLayout, SafeArea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let active = $state('home')
  let detail = $state('')
  const items = [
    {
      id: 'home',
      label: m.ui_overview(),
      iconClass: 'icon-[tabler--home]',
    },
    {
      id: 'tasks',
      label: m.ui_tasks(),
      iconClass: 'icon-[tabler--list-check]',
    },
    {
      id: 'inbox',
      label: m.ui_inbox(),
      iconClass: 'icon-[tabler--mail]',
      badge: 3,
    },
    {
      id: 'me',
      label: m.ui_account(),
      iconClass: 'icon-[tabler--user]',
    },
  ]
  const tasks: string[] = [
    m.ui_design(),
    m.ui_release(),
    m.ui_team(),
  ]
  const messages = [
    m.ui_design_text(),
    m.ui_release_text(),
    m.ui_team_text(),
  ]
</script>

<div class='relative mx-auto max-w-[390px] overflow-hidden rounded-3xl border-4 border-base-content/80 shadow-lg [transform:translateZ(0)]'>
  <PageLayout mobile class='flex h-[32rem] min-h-0 flex-col bg-base-200' mainClass='min-h-0 flex-1 overflow-auto'>
    {#snippet header()}
      <AppBar title={detail || items.find(item => item.id === active)?.label} fixed={false} safeArea>
        {#snippet leading()}
          {#if detail}<button type='button' class='btn btn-ghost btn-sm' onclick={() => detail = ''}>{m.ui_back()}</button>{/if}
        {/snippet}
      </AppBar>
    {/snippet}
    <SafeArea>
      <div class='space-y-3 px-4 pt-6 pb-24'>
        {#if detail}
          <p class='rounded-xl bg-base-100 p-5 leading-7'>{messages[tasks.indexOf(detail)]}</p>
        {:else if active === 'me'}
          <h2 class='text-xl font-semibold'>Yuki</h2>
          <p>{m.ui_title()}</p>
        {:else}
          {#if active === 'home'}
            <div class='rounded-2xl bg-primary p-6 text-primary-content'>
              <p>{m.ui_welcome()} · Yuki</p>
              <h2 class='mt-4 text-2xl font-bold'>{m.ui_tasks()} · 3</h2>
            </div>
          {/if}
          {#each tasks as title, i (title)}
            <button class='block w-full rounded-xl bg-base-100 p-4 text-start' type='button' onclick={() => detail = title}>
              <span class='float-end icon-[tabler--chevron-right] size-5'></span>{title}
              {#if active === 'inbox'}<div class='mt-2 truncate text-sm opacity-60'>{messages[i]}</div>{/if}
            </button>
          {/each}
        {/if}
      </div>
    </SafeArea>
    {#snippet footer()}
      {#if !detail}<BottomNav {items} {active} onchange={id => active = id} safeArea />{/if}
    {/snippet}
  </PageLayout>
</div>
