<!--
  Admin Console - 仪表盘
-->
<script lang='ts'>
  import type { PageData } from './$types'
  import { resolve } from '$app/paths'
  import { Badge, MetricCard, PageHeader, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'

  interface Props {
    data: PageData
  }

  const { data }: Props = $props()
  const { hasPerm } = ui.usePermission()

  const logsPath = resolve('admin/logs')

  function formatTime(isoString: string | Date): string {
    const date = new Date(isoString)
    const now = new Date()
    const diff = now.getTime() - date.getTime()

    if (diff < 60000)
      return m.time_just_now()
    if (diff < 3600000) {
      return m.time_minutes_ago({
        count: Math.floor(diff / 60000),
      })
    }
    if (diff < 86400000) {
      return m.time_hours_ago({
        count: Math.floor(diff / 3600000),
      })
    }

    const locale = getLocale()
    return date.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  function translateAction(action: string): string {
    const translations: Record<string, () => string> = {
      login: m.activity_login,
      logout: m.activity_logout,
      register: m.activity_register,
      create: m.activity_create,
      update: m.activity_update,
      delete: m.activity_delete,
      password_reset: m.activity_password_reset,
    }
    const fn = translations[action]
    return fn
      ? fn()
      : action
  }

  function getActivityBadgeVariant(action: string): 'success' | 'warning' | 'error' | 'primary' | 'info' {
    switch (action) {
      case 'login':
      case 'register':
        return 'success'
      case 'logout':
        return 'warning'
      case 'delete':
        return 'error'
      case 'create':
        return 'primary'
      default:
        return 'info'
    }
  }

  // 统计可见性与列表访问权限分开判断，入口复用快速导航的路由和权限。
  const statCards = $derived([
    {
      key: 'users',
      permission: 'user:read',
      href: resolve('admin/iam/users'),
      name: m.nav_users(),
      visible: data.canReadUsers,
      label: m.dashboard_total_users(),
      value: data.stats.userCount,
      sub: m.dashboard_active_count({ count: data.stats.activeUsers }),
      icon: 'icon-[tabler--users]',
      color: 'text-primary',
      accent: 'bg-primary/10',
    },
    {
      key: 'roles',
      permission: 'role:read',
      href: resolve('admin/iam/roles'),
      name: m.nav_roles(),
      visible: data.canReadRoles,
      label: m.dashboard_total_roles(),
      value: data.stats.roleCount,
      sub: m.dashboard_role_desc(),
      icon: 'icon-[tabler--shield-check]',
      color: 'text-emerald-600',
      accent: 'bg-emerald-500/10',
    },
    {
      key: 'permissions',
      permission: 'permission:read',
      href: resolve('admin/iam/permissions'),
      name: m.nav_permissions(),
      visible: data.canReadPermissions,
      label: m.dashboard_total_permissions(),
      value: data.stats.permissionCount,
      sub: m.dashboard_permission_desc(),
      icon: 'icon-[tabler--key]',
      color: 'text-amber-600',
      accent: 'bg-amber-500/10',
    },
    {
      key: 'logs',
      permission: 'audit:read',
      href: logsPath,
      name: m.nav_logs(),
      visible: data.canReadAudit,
      label: m.dashboard_activity_7d(),
      value: data.auditStats.reduce((sum, stat) => sum + stat.count, 0),
      sub: m.dashboard_audit_logs(),
      icon: 'icon-[tabler--file-text]',
      color: 'text-sky-600',
      accent: 'bg-sky-500/10',
    },
  ])
  const visibleCards = $derived(statCards.filter(card => card.visible))

  const quickLinks = $derived([
    ...statCards.map(card => ({ ...card, label: card.name })),
    {
      permission: 'profile:read',
      href: resolve('admin/ui-gallery'),
      icon: 'icon-[tabler--components]',
      label: m.nav_ui_gallery(),
      color: 'text-violet-600',
    },
    {
      permission: 'system:settings',
      href: resolve('admin/settings'),
      icon: 'icon-[tabler--settings]',
      label: m.nav_settings(),
      color: 'text-base-content/50',
    },
  ].filter(link => hasPerm(link.permission)))
</script>

<svelte:head>
  <title>{m.dashboard_title()} - {data.appConfig?.name ?? m.app_title()}</title>
</svelte:head>

<div class='space-y-3'>
  <!-- 页面标题 -->
  <PageHeader title={m.nav_dashboard()} description={m.dashboard_subtitle()} class='mb-0' />

  {#if visibleCards.length}
    <div class={['grid grid-cols-2 gap-3', visibleCards.length === 3 && 'lg:grid-cols-3 max-lg:[&>*:last-child]:col-span-2', visibleCards.length === 4 && 'lg:grid-cols-4']}>
      {#each visibleCards as card (card.key)}
        {@const showActiveUsers = card.key === 'users' && hasPerm(card.permission)}
        <MetricCard title={card.label} value={card.value} description={showActiveUsers ? '' : card.sub} data-testid={`dashboard-stat-${card.key}`}
                    class={`relative ${visibleCards.length === 1
                      ? 'col-span-2'
                      : ''}`}>
          {#snippet actions()}
            {#if hasPerm(card.permission)}
              {@const title = m.admin_open_list({ name: card.name })}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 统计卡沿用快速入口已解析的地址。 -->
              <a href={card.href} aria-label={title} {title} class='group flex items-center gap-1.5 after:absolute after:inset-0 after:rounded-box focus-visible:after:ring-2 focus-visible:after:ring-primary'>
                <span class='grid size-8 place-items-center rounded-lg {card.accent} {card.color}'>
                  <span class='{card.icon} size-4.5' aria-hidden='true'></span>
                </span>
                <span class='icon-[tabler--arrow-up-right] size-4 text-base-content/50 group-hover:text-primary' aria-hidden='true'></span>
              </a>
            {:else}
              <span class='{card.icon} size-5 {card.color}' aria-hidden='true'></span>
            {/if}
          {/snippet}
          {#if showActiveUsers}
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 从已解析的用户列表地址进入激活账号筛选。 -->
            <a href={`${card.href}?accountStatus=active`} class='relative inline-flex items-center gap-1 self-start text-xs text-primary hover:underline'>
              {card.sub}<span class='icon-[tabler--arrow-right] size-3.5' aria-hidden='true'></span>
            </a>
          {/if}
        </MetricCard>
      {/each}
    </div>
  {/if}

  <!-- 内容区 -->
  <div class={['grid gap-4', data.canReadAudit && 'lg:grid-cols-3']}>
    <!-- 快速入口 -->
    <div data-hai-glass-surface class='bg-base-100 rounded-xl border border-base-content/6 p-4'>
      <div class='flex items-center gap-2 mb-3'>
        <span class='icon-[tabler--rocket] size-4 text-base-content/40'></span>
        <h2 class='text-sm font-semibold text-base-content'>{m.dashboard_quick_actions()}</h2>
      </div>
      <div class={['grid grid-cols-2 gap-1', !data.canReadAudit && 'md:grid-cols-4']}>
        {#each quickLinks as link (link.href)}
          <!-- eslint-disable svelte/no-navigation-without-resolve -- 菜单字段已由 resolve 生成完整挂载地址；规则无法追踪派生/筛选后的集合，不能二次添加前缀。 -->
          <a href={link.href} class='flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-base-content/4 transition-colors duration-150 group'>
            <span class='{link.icon} size-4 {link.color} opacity-70 group-hover:opacity-100 transition-opacity'></span>
            <span class='text-[13px] text-base-content/70 group-hover:text-base-content/90 transition-colors'>{link.label}</span>
          </a>
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
        {/each}
      </div>
    </div>

    {#if data.canReadAudit}
      <!-- 最近活动 -->
      <div class='lg:col-span-2'>
        <div data-hai-glass-surface class='bg-base-100 rounded-xl border border-base-content/6 p-4'>
          <div class='flex items-center justify-between mb-3'>
            <div class='flex items-center gap-2'>
              <span class='icon-[tabler--activity] size-4 text-base-content/40'></span>
              <h2 class='text-sm font-semibold text-base-content'>{m.dashboard_recent_activity()}</h2>
            </div>
            <a href={logsPath} class='text-xs text-primary/70 hover:text-primary font-medium flex items-center gap-0.5 transition-colors'>
              {m.action_view_all()}
              <span class='icon-[tabler--arrow-right] size-3.5'></span>
            </a>
          </div>

          <div class='divide-y divide-base-content/5'>
            {#each data.recentActivity as activity (activity.id)}
              <div class='flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0'>
                <div class='shrink-0 w-7 h-7 rounded-full bg-base-content/5 flex items-center justify-center mt-0.5'>
                  <span class='icon-[tabler--user] size-3.5 text-base-content/40'></span>
                </div>
                <div class='flex-1 min-w-0'>
                  <div class='flex items-center gap-1.5 flex-wrap'>
                    <span class='text-[13px] font-medium text-base-content'>{activity.username ?? m.common_unknown_user()}</span>
                    <Badge variant={getActivityBadgeVariant(activity.action)} size='sm'>
                      {translateAction(activity.action)}
                    </Badge>
                    <span class='admin-dashboard-note text-base-content/45 text-xs'>{activity.resource}</span>
                  </div>
                  {#if activity.details}
                    <p class='admin-dashboard-note text-xs text-base-content/35 truncate mt-0.5'>{activity.details}</p>
                  {/if}
                </div>
                <div class='admin-dashboard-note text-2xs text-base-content/30 whitespace-nowrap tabular-nums shrink-0'>
                  {formatTime(activity.createdAt)}
                </div>
              </div>
            {:else}
              <div class='admin-dashboard-note py-8 text-center text-sm text-base-content/30'>
                {m.common_no_activity()}
              </div>
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </div>

  <!-- 活动统计 -->
  {#if data.auditStats.length > 0}
    <div data-hai-glass-surface class='bg-base-100 rounded-xl border border-base-content/6 p-4'>
      <div class='flex items-center gap-2 mb-3'>
        <span class='icon-[tabler--chart-bar] size-4 text-base-content/40'></span>
        <h2 class='text-sm font-semibold text-base-content'>{m.dashboard_activity_stats()}</h2>
      </div>
      <div class='flex flex-wrap gap-2'>
        {#each data.auditStats as stat (stat.action)}
          <div class='flex items-center gap-2 px-3 py-1.5 bg-base-content/3 rounded-lg border border-base-content/6'>
            <Badge variant={getActivityBadgeVariant(stat.action)} size='sm'>
              {translateAction(stat.action)}
            </Badge>
            <span class='text-sm font-semibold text-base-content tabular-nums'>{stat.count}</span>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
