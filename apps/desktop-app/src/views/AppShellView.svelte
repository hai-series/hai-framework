<!--
  AppShell — 已登录后的应用骨架。
  顶栏使用 @h-ai/ui 的 AppBar，右侧放主题选择、用户名和退出按钮。
  侧栏使用 @h-ai/ui 的 Button 组件渲染导航。
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { AppBar, Button, LanguageSwitch, SplitPane, ThemeSelector, ui, WorkspaceLayout } from '@h-ai/ui'

  import { currentUser, hasPermission, logout } from '../lib/auth-store.svelte.js'
  import { localeStore, desktopM as m } from '../lib/messages.svelte.js'
  import { currentPathname, navigate } from '../lib/router.svelte.js'

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()
  const themeIds = [
    'light',
    'dark',
    'eye-care',
    'liquid-glass',
  ]
  let currentTheme = $state(ui.getCurrentTheme())

  function changeTheme(theme: string) {
    currentTheme = theme
    ui.applyTheme(theme)
  }

  const navItems = $derived.by(() => {
    const items = [
      {
        path: '/dashboard',
        label: m('nav_dashboard'),
      },
      {
        path: '/profile',
        label: m('nav_profile'),
      },
    ]

    if (hasPermission('user:list')) {
      items.splice(1, 0, {
        path: '/users',
        label: m('nav_users'),
      })
    }

    return items
  })

  async function handleLogout(): Promise<void> {
    const error = await logout()
    if (error)
      ui.toast.error(error)
    navigate('/login')
  }
</script>

<div class='flex h-dvh min-w-0 flex-col'>
  <AppBar title={m('app_title')} fixed={false} safeArea={false}>
    {#snippet trailing()}
      <div class='flex min-w-0 max-w-full items-center gap-2'>
        <LanguageSwitch compact currentLanguage={localeStore.current} onchange={language => localeStore.set(language)} />
        <ThemeSelector {currentTheme} {themeIds} onchange={changeTheme} compact grouped={false} />
        {#if currentUser()}
          <span class='hidden max-w-40 truncate border-s border-base-content/15 ps-3 text-sm text-base-content/80 md:inline'>{currentUser()?.username}</span>
        {/if}
        <Button variant='ghost' size='sm' onclick={handleLogout}>{m('action_logout')}</Button>
      </div>
    {/snippet}
  </AppBar>

  <SplitPane width={224} minFirst={164} minSecond={368} breakpoint={640} class='flex-1 overflow-hidden'>
    {#snippet first()}
      <aside class='bg-base-200/65 border-base-content/10 flex w-full shrink-0 flex-row gap-1 overflow-x-auto border-b p-2 sm:flex-1 sm:flex-col sm:border-r sm:border-b-0 sm:p-3'>
        {#each navItems as item (item.path)}
          <Button
            variant={currentPathname() === item.path
              ? 'primary'
              : 'ghost'}
            size='sm'
            class='min-h-11 shrink-0 justify-start rounded-lg px-3 font-medium'
            onclick={() => navigate(item.path)}
          >
            {item.label}
          </Button>
        {/each}
      </aside>
    {/snippet}

    <WorkspaceLayout>
      {@render children()}
    </WorkspaceLayout>
  </SplitPane>
</div>
