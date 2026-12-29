<!--
  hai Admin Console - 后台布局
  一级菜单、二级菜单和工作区。窄屏合并到同一抽屉。
-->
<script lang='ts'>
  import type { ComponentProps, Snippet } from 'svelte'
  import type { LayoutData } from './$types'
  import { browser } from '$app/env'
  import { beforeNavigate, goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { page } from '$app/state'
  import { kit } from '@h-ai/kit/client'
  import { Drawer, FeedbackList, FeedbackModal, GuideHost, ReauthenticationDialog, SessionRecoveryDialog, SplitPane, ui, WorkspaceLayout, WorkspaceNavigation, WorkspaceSidebar } from '@h-ai/ui'

  import { MediaQuery } from 'svelte/reactivity'
  import { createAdminGuide } from '#lib/guide/admin-guide.js'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'
  import { authActions } from '#lib/services/auth.js'
  import { getFeedbackLimits, myFeedbackActions, submitFeedback } from '#lib/services/feedback.js'
  import { sensitiveActions } from '#lib/services/sensitive-actions.svelte.js'
  import { sessionRecovery } from '#lib/services/session-recovery.svelte.js'
  import { setAdminTheme } from '#lib/theme-context.js'
  import { apiFetch } from '#lib/utils/api.js'

  interface Props {
    data: LayoutData
    children: Snippet
  }

  const { data, children: content }: Props = $props()
  // 先确认会话再离开当前页面；失效时 API 客户端会原地登录，取消则保留草稿。
  let approvedNavigation = ''
  let checkingNavigation = false
  beforeNavigate((navigation) => {
    const target = navigation.to?.url
    if (navigation.willUnload || !target?.pathname.startsWith('/admin'))
      return
    if (approvedNavigation === target.href) {
      approvedNavigation = ''
      return
    }
    navigation.cancel()
    if (checkingNavigation)
      return
    checkingNavigation = true
    void apiFetch('/api/auth/profile').then(async (response) => {
      if (response.ok) {
        approvedNavigation = target.href
        // target 来自 SvelteKit 导航目标，已包含部署 base，不能重复 resolve。
        // eslint-disable-next-line svelte/no-navigation-without-resolve
        await goto(target, { replace: navigation.type === 'popstate' })
      }
    }).catch(() => { /* 网络故障不离开当前页面，用户可再次导航。 */ }).finally(() => { checkingNavigation = false })
  })
  $effect(() => {
    sessionRecovery.configure(data.iamPublicConfig, data.user)
    return () => sessionRecovery.cancel()
  })
  $effect(() => authActions.bindPageExit({
    enabled: data.iamPublicConfig.session.endOnPageHide,
    sessionFingerprint: data.sessionFingerprint,
  }))
  $effect(() => {
    sensitiveActions.configure(data.iamPublicConfig.reauthentication)
    return () => sensitiveActions.cancel()
  })
  const guide = createAdminGuide(kit.client.createSvelteKitNavAdapter())

  const appName = $derived(data.appConfig?.name ?? m.app_title())
  const appVersion = $derived(data.appConfig?.version ?? '0.1.0')
  const userPermissions = $derived(data.user?.permissions ?? [])

  // 注入权限上下文，子组件通过 usePermission() 消费
  ui.setPermissionContext(() => userPermissions)
  const { hasPerm } = ui.usePermission()

  const desktop = new MediaQuery('(min-width: 64rem)')
  let sidebarWidth = $state(208)
  let sidebarCollapsed = $state(false)
  let mobileMenuOpen = $state(false)
  $effect(() => {
    if (desktop.current)
      mobileMenuOpen = false
  })
  let userMenuElement: HTMLDivElement
  let userMenuOpen = $state(false)
  let feedbackOpen = $state(false)
  let myFeedbackOpen = $state(false)
  let myFeedbackId = $state<string>()

  function openMyFeedback(id?: string) {
    myFeedbackId = id
    myFeedbackOpen = true
  }

  // 读取首屏脚本已恢复的主题，服务端预览沿用管理台默认值。
  let currentTheme = $state(browser
    ? ui.getCurrentTheme()
    : 'liquid-glass')

  function handleThemeChange(theme: string) {
    ui.applyTheme(theme)
    currentTheme = theme
  }

  setAdminTheme({
    get current() {
      return currentTheme
    },
    select: handleThemeChange,
  })

  const authLoginPath = resolve('auth/login')
  const adminHomePath = resolve('admin')
  const adminProfilePath = resolve('admin/profile')
  const adminSettingsPath = resolve('admin/settings')

  interface MenuItem {
    icon: string
    title: string
    path: string
    requiredPermissions?: string[]
    mode?: ComponentProps<typeof WorkspaceNavigation>['mode']
    children?: { title: string, path: string, requiredPermissions?: string[] }[]
  }

  const allMenuItems: MenuItem[] = $derived([
    {
      icon: 'icon-[tabler--layout-dashboard]',
      title: m.nav_workspace(),
      path: adminHomePath,
      children: [
        {
          title: m.nav_dashboard(),
          path: adminHomePath,
        },
        {
          title: m.nav_modules(),
          path: resolve('admin/modules'),
          requiredPermissions: ['system:modules'],
        },
      ],
    },
    {
      icon: 'icon-[tabler--shield-lock]',
      title: m.nav_iam(),
      path: resolve('admin/iam'),
      requiredPermissions: ['user:read', 'role:read', 'permission:read'],
      children: [
        {
          title: m.nav_users(),
          path: resolve('admin/iam/users'),
          requiredPermissions: ['user:read'],
        },
        {
          title: m.nav_roles(),
          path: resolve('admin/iam/roles'),
          requiredPermissions: ['role:read'],
        },
        {
          title: m.nav_permissions(),
          path: resolve('admin/iam/permissions'),
          requiredPermissions: ['permission:read'],
        },
      ],
    },
    {
      icon: 'icon-[tabler--components]',
      title: m.nav_ui_gallery(),
      mode: 'vertical',
      path: resolve('admin/ui-gallery'),
      children: [
        {
          title: m.gallery_tab_primitives(),
          path: resolve('admin/ui-gallery/primitives'),
        },
        {
          title: m.gallery_tab_compounds(),
          path: resolve('admin/ui-gallery/compounds'),
        },
        {
          title: m.gallery_tab_scenes(),
          path: resolve('admin/ui-gallery/scenes'),
        },
        {
          title: m.gallery_tab_charts(),
          path: resolve('admin/ui-gallery/charts'),
        },
        {
          title: m.gallery_tab_overlays(),
          path: resolve('admin/ui-gallery/overlays'),
        },
      ],
    },
    {
      icon: 'icon-[tabler--settings]',
      title: m.nav_system(),
      path: adminSettingsPath,
      children: [
        {
          title: m.nav_settings(),
          path: adminSettingsPath,
          requiredPermissions: ['system:settings'],
        },
        {
          title: m.provider_title(),
          path: resolve('admin/providers'),
          requiredPermissions: ['system:settings'],
        },
        {
          title: m.credential_title(),
          path: resolve('admin/credentials'),
          requiredPermissions: ['credential:read'],
        },
        {
          title: m.nav_logs(),
          path: resolve('admin/logs'),
          requiredPermissions: ['system:logs'],
        },
        {
          title: m.feedback_title(),
          path: resolve('admin/feedback'),
          requiredPermissions: ['feedback:read'],
        },
      ],
    },
    {
      icon: 'icon-[tabler--user]',
      title: m.nav_account(),
      mode: 'vertical',
      path: adminProfilePath,
      children: [
        {
          title: m.nav_profile(),
          path: adminProfilePath,
        },
        {
          title: m.guide_password_title(),
          path: `${adminProfilePath}#password`,
        },
      ],
    },
  ])

  const menuItems = $derived(
    allMenuItems
      .map((item) => {
        if (item.children) {
          const visibleChildren = item.children.filter(
            child => !child.requiredPermissions?.length || child.requiredPermissions.some(p => hasPerm(p)),
          )
          if (visibleChildren.length === 0)
            return null
          return { ...item, children: visibleChildren }
        }
        if (!item.requiredPermissions?.length || item.requiredPermissions.some(p => hasPerm(p))) {
          return item
        }
        return null
      })
      .filter((item): item is MenuItem => item !== null),
  )

  // 一级入口始终指向当前账号可以访问的第一个子项。刷新和浏览器回退均按实际地址定位。
  const currentPath = $derived(page.url.pathname === adminProfilePath && page.url.hash === '#password'
    ? `${adminProfilePath}#password`
    : page.url.pathname)
  const activeGroup = $derived(menuItems.find(item => item.children?.some(child => child.path === currentPath)))
  function sectionItems(group: MenuItem | undefined) {
    return group?.children?.map(child => ({
      href: child.path,
      label: child.title,
    })) ?? []
  }

  const pageTitle = $derived(activeGroup?.children?.find(child => child.path === currentPath)?.title ?? m.nav_page())

  function resizeSidebar(value: number | undefined) {
    if (value !== undefined) {
      sidebarWidth = value
      sidebarCollapsed = value === 68
    }
  }

  function toggleSidebar(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    sidebarCollapsed = !sidebarCollapsed
  }

  function closeMobileMenu() {
    mobileMenuOpen = false
  }

  function toggleUserMenu(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    userMenuOpen = !userMenuOpen
  }

  async function handleLogout() {
    userMenuOpen = false
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
    }
    catch {
    // 忽略
    }
    void goto(authLoginPath)
  }

  function handleDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement
    if (userMenuOpen && !target.closest('.user-menu-container')) {
      userMenuOpen = false
    }
  }
</script>

<SessionRecoveryDialog recovery={sessionRecovery} actions={authActions} />
<ReauthenticationDialog open={sensitiveActions.open} loading={sensitiveActions.loading} error={sensitiveActions.error} onsubmit={password => sensitiveActions.submit(password)} onclose={() => sensitiveActions.cancel()} />

<svelte:document onclick={handleDocumentClick} onkeydown={(event) => {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented)
    return
  if (userMenuOpen) {
    event.preventDefault()
    userMenuOpen = false
    userMenuElement.querySelector('button')?.focus({ preventScroll: true })
    return
  }
  closeMobileMenu()
}} />

<svelte:head>
  <title>{appName}</title>
</svelte:head>

<div class='admin-shell flex h-dvh bg-base-200/70'>
  {#snippet collapseControl()}
    <BareButton
      type='button'
      ariaExpanded={!sidebarCollapsed}
      class='flex min-h-11 w-full items-center rounded-field px-4 py-2 transition-colors hover:bg-current/10'
      ariaLabel={sidebarCollapsed
        ? m.nav_expand()
        : m.nav_collapse()}
      onclick={toggleSidebar}
    >
      <span class="icon-[tabler--layout-sidebar-left-collapse] size-4.5 shrink-0 transition-transform duration-300
        {sidebarCollapsed ? 'rotate-180' : ''}"></span>
      {#if !sidebarCollapsed}
        <span class='ml-2.5 text-[13px] font-medium'>{m.nav_collapse()}</span>
      {/if}
    </BareButton>
  {/snippet}

  {#snippet navigation()}
    <WorkspaceSidebar data-testid='admin-primary' footer={desktop.current ? collapseControl : undefined}>
      {#snippet header()}
        <div class='grid size-9 shrink-0 place-items-center rounded-field bg-primary text-primary-content ring-1 ring-inset ring-current/20'>
          <svg viewBox='0 0 32 32' class='size-7' fill='currentColor' aria-hidden='true'>
            <path d='M6 5h5v9l5-4h5l-10 9v8H6zm12 10 5-4v16h-5zM23 5h4v4h-4z' />
          </svg>
        </div>
        {#if !desktop.current || !sidebarCollapsed}
          <div class='flex flex-col overflow-hidden'>
            <span title={appName} class='truncate text-sm font-semibold leading-tight'>{appName}</span>
            <span class='mt-0.5 text-xs leading-tight opacity-75'>v{appVersion}</span>
          </div>
        {/if}
      {/snippet}

      <nav aria-label={m.nav_primary()} class='flex flex-col gap-1.5 px-3 py-5'>
        {#each menuItems as item (item.path)}
          {@const selected = item.path === activeGroup?.path}
          {@const single = !desktop.current && item.children?.length === 1
            ? item.children[0]
            : undefined}
          {#if desktop.current || single}
            {@const title = single?.title ?? item.title}
            <!-- eslint-disable svelte/no-navigation-without-resolve -- 目标为已按权限筛选的实际页面地址。 -->
            <a href={item.children?.[0]?.path ?? item.path}
               aria-label={title} aria-current={selected
                 ? (single ? 'page' : 'true')
                 : undefined}
               title={desktop.current && sidebarCollapsed
                 ? title
                 : undefined}
               class:justify-center={desktop.current && sidebarCollapsed} onclick={closeMobileMenu}>
              <span class='{item.icon} size-5 shrink-0' aria-hidden='true'></span>
              {#if !desktop.current || !sidebarCollapsed}
                <span>{title}</span>
              {/if}
            </a>
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          {:else}
            <details open={selected} class='mb-1'>
              <summary class='min-h-11 cursor-pointer rounded-field px-2 py-3 text-sm font-semibold'>{item.title}</summary>
              <WorkspaceNavigation label={item.title} items={sectionItems(item)} current={currentPath} mode='vertical'
                                   class='ml-4 border-l border-current/20 pl-1' onselect={closeMobileMenu} />
            </details>
          {/if}
        {/each}
      </nav>
    </WorkspaceSidebar>
  {/snippet}

  {#if !desktop.current && mobileMenuOpen}
    <div class='absolute size-0'>
      <Drawer open position='left' width='18rem' title={m.nav_expand()} onclose={closeMobileMenu}>
        {@render navigation()}
      </Drawer>
    </div>
  {/if}
  <!-- 侧边栏 -->
  <SplitPane handlePosition='hidden' bind:width={() => sidebarCollapsed ? 68 : sidebarWidth, resizeSidebar} minFirst={sidebarCollapsed ? 68 : 168} minSecond={660} breakpoint={1024} compact='inline' class='flex-1'>
    {#snippet first()}
      {#if desktop.current}{@render navigation()}{/if}
    {/snippet}

    <WorkspaceNavigation items={desktop.current
      ? sectionItems(activeGroup)
      : []} current={currentPath}
                         label={activeGroup?.title ?? m.nav_secondary()} mode={activeGroup?.mode} data-testid='admin-secondary'>
      {#snippet footer()}
        {#if activeGroup?.path === adminProfilePath && data.user?.roles?.length}
          <div class='flex flex-wrap items-center gap-2 border-t border-base-content/8 px-4 py-3 text-xs text-base-content/65'>
            <span>{m.iam_users_form_roles()}</span>
            <span class='break-all font-medium text-base-content' data-testid='profile-roles'>{data.user.roles.join(', ')}</span>
          </div>
        {/if}
      {/snippet}
      {#snippet children(navigationSlot)}
        <WorkspaceLayout title={pageTitle} navigation={navigationSlot} class={activeGroup?.path === adminProfilePath || currentPath === adminSettingsPath
          ? 'bg-base-100'
          : ''} data-guide='admin-content'>
          {#snippet leading()}
            <BareButton type='button' data-testid='admin-open-menu' class='min-h-11 min-w-11 rounded-lg p-1.5 text-base-content/80 hover:bg-base-content/4 lg:hidden' onclick={() => mobileMenuOpen = !mobileMenuOpen} ariaLabel={m.action_open()}><span class='icon-[tabler--menu-2] size-5'></span></BareButton>
            {#if !desktop.current || activeGroup?.mode === 'vertical'}
              <a href={adminHomePath} class='hidden whitespace-nowrap text-sm text-base-content/70 transition-colors hover:text-base-content sm:inline'>{m.nav_home()}</a>
              <span class='hidden text-base-content/20 sm:inline'>/</span>
            {/if}
          {/snippet}
          {#snippet actions()}
            {#if data.feedbackEnabled && hasPerm('feedback:create')}
              <Button variant='ghost' size='sm' ariaLabel={m.feedback_open()} onclick={() => { feedbackOpen = true }} data-testid='feedback-open'>
                <span class='icon-[tabler--message-report] size-4'></span><span class='hidden sm:inline'>{m.feedback_open()}</span>
              </Button>
            {/if}
            {#if data.feedbackEnabled}
              <Button variant='ghost' size='sm' ariaLabel={m.feedback_mine()} onclick={() => openMyFeedback()} data-testid='feedback-mine'>
                <span aria-hidden='true' class='icon-[tabler--messages] size-4'></span><span class='hidden sm:inline'>{m.feedback_mine()}</span>
              </Button>
            {/if}
            {#if data.appConfig?.env === 'development'}
              <span data-testid='app-environment-badge' class='hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-2xs font-medium bg-warning/10 hai-fg-warning border border-warning/25'>
                {m.common_dev_env()}
              </span>
            {/if}

            <!-- 主题快速切换 -->
            <div data-guide='admin-theme'><ThemeSelector {currentTheme} onchange={handleThemeChange} compact /></div>

            <Button variant='ghost' size='sm' ariaLabel={m.guide_help_title()} onclick={() => guide.openHelp()} data-guide='admin-help' data-testid='admin-help'>
              <span class='icon-[tabler--help-circle] size-4'></span>
              <span class='hidden sm:inline'>{m.guide_help_title()}</span>
            </Button>

            <!-- 用户菜单 -->
            <div bind:this={userMenuElement} class='relative user-menu-container' data-guide='admin-profile'>
              <BareButton
                type='button'
                class='flex min-h-11 min-w-11 items-center gap-2 px-2 py-1.5 -mr-2 rounded-lg hover:bg-base-content/4 transition-colors duration-150'
                ariaExpanded={userMenuOpen}
                ariaLabel={data.user?.displayName || data.user?.username || m.common_guest()}
                onclick={toggleUserMenu}
              >
                <Avatar
                  name={data.user?.displayName || data.user?.username || m.common_guest()}
                  src={data.user?.avatarUrl}
                  size='sm'
                />
                <span class='hidden sm:block max-w-36 truncate text-[13px] font-medium text-base-content/80'>
                  {data.user?.displayName || data.user?.username || m.common_guest()}
                </span>
                <span class='icon-[tabler--chevron-down] size-3.5 text-base-content/70 hidden sm:block'></span>
              </BareButton>

              {#if userMenuOpen}
                <div class='absolute right-0 top-full mt-1 w-60 max-w-[calc(100vw-2rem)] max-h-[80dvh] overflow-y-auto wrap-anywhere hai-floating-surface bg-base-100 rounded-xl border border-base-content/8 shadow-(--shadow-float) py-1 z-50 hai-scale-in origin-top-right'>
                  <div class='px-3.5 py-2.5 border-b border-base-content/6'>
                    <p class='text-sm font-medium text-base-content leading-tight'>{data.user?.displayName || data.user?.username || m.common_guest()}</p>
                    <p class='text-2xs text-base-content/70 mt-0.5'>@{data.user?.username ?? m.common_guest()}</p>
                    <p class='text-2xs text-base-content/70 mt-0.5'>{data.user?.roles?.join(', ') ?? m.common_guest()}</p>
                  </div>
                  <div class='py-0.5'>
                    <a
                      href={adminProfilePath}
                      class='flex items-center gap-2.5 min-h-11 px-3.5 py-2 text-sm text-base-content/80 hover:bg-base-content/4 hover:text-base-content/80 transition-colors'
                      onclick={() => { userMenuOpen = false }}
                    >
                      <span class='icon-[tabler--user] size-4'></span>
                      {m.nav_profile()}
                    </a>
                    {#if hasPerm('system:settings')}
                      <a
                        href={adminSettingsPath}
                        class='flex items-center gap-2.5 min-h-11 px-3.5 py-2 text-sm text-base-content/80 hover:bg-base-content/4 hover:text-base-content/80 transition-colors'
                        onclick={() => { userMenuOpen = false }}
                      >
                        <span class='icon-[tabler--settings] size-4'></span>
                        {m.nav_settings()}
                      </a>
                    {/if}
                  </div>
                  <div class='border-t border-base-content/6 py-0.5'>
                    <Button
                      variant='ghost'
                      class='flex items-center gap-2.5 w-full min-h-11 justify-start text-error hover:bg-error/6 hover:text-error text-[13px] px-3.5'
                      onclick={handleLogout}
                    >
                      <span class='icon-[tabler--logout] size-4'></span>
                      {m.nav_logout()}
                    </Button>
                  </div>
                </div>
              {/if}
            </div>
          {/snippet}
          <div class='flex min-h-0 w-full min-w-0 flex-1 flex-col'>
            {#if data.appConfig.notice}<p class='mb-4 rounded-lg bg-info/10 p-3 text-sm' data-testid='business-notice'>{data.appConfig.notice}</p>{/if}
            {@render content()}
          </div>
          {#snippet footer()}
            <p class='text-2xs text-base-content/70 tracking-wide'>
              {appName} v{appVersion}
            </p>
          {/snippet}
        </WorkspaceLayout>
      {/snippet}
    </WorkspaceNavigation>
  </SplitPane>
</div>
{#if data.feedbackEnabled && hasPerm('feedback:create')}
  <FeedbackModal bind:open={feedbackOpen} captureKey={data.user.id} getLimits={getFeedbackLimits} onsubmit={submitFeedback} oncomplete={openMyFeedback} />
{/if}
<Modal bind:open={myFeedbackOpen} title={m.feedback_mine()} size='xl'>
  {#if myFeedbackOpen}
    <FeedbackList actions={myFeedbackActions} initialId={myFeedbackId} />
  {/if}
</Modal>

<GuideHost {guide} locale={getLocale()} scope={data.user.id} autoStart='overview' />
