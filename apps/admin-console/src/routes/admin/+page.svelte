<!--
  Admin Console - 仪表盘
-->
<script lang='ts'>
  import type { PageData } from './$types'
  import { resolve } from '$app/paths'
  import { Badge, ui, WorkspaceLink } from '@h-ai/ui'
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

  const canOpenUsers = $derived(hasPerm('user:read'))
  const usersPath = resolve('admin/iam/users')
  // 空数据没有启用比例，不能把它解读为全部未启用。
  const share = $derived(data.stats.userCount
    ? data.stats.activeUsers / data.stats.userCount
    : null)
  const percentage = $derived(new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 1 }))
  const activityTotal = $derived(data.auditStats.reduce((sum, stat) => sum + stat.count, 0))

  // 统计可见性与列表访问权限分开判断。
  const statCards = $derived([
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
      color: 'hai-fg-success',
      accent: 'bg-success/10',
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
      color: 'hai-fg-warning',
      accent: 'bg-warning/10',
    },
    {
      key: 'logs',
      permission: 'audit:read',
      href: logsPath,
      name: m.nav_logs(),
      visible: data.canReadAudit,
      label: m.dashboard_activity_7d(),
      value: activityTotal,
      sub: m.dashboard_audit_logs(),
      icon: 'icon-[tabler--file-text]',
      color: 'hai-fg-info',
      accent: 'bg-info/10',
    },
  ])
  const visibleCards = $derived(statCards.filter(card => card.visible))

  const quickLinks = $derived([
    {
      visible: hasPerm('system:modules'),
      href: resolve('admin/modules'),
      icon: 'icon-[tabler--box]',
      label: m.nav_modules(),
      description: m.dashboard_modules_hint(),
      tint: 'bg-primary/10 hai-fg-primary',
    },
    {
      visible: true,
      href: resolve('admin/ui-gallery'),
      icon: 'icon-[tabler--components]',
      label: m.nav_ui_gallery(),
      description: m.dashboard_components_hint(),
      tint: 'bg-success/10 hai-fg-success',
    },
    {
      visible: true,
      href: resolve('admin/profile'),
      icon: 'icon-[tabler--user-circle]',
      label: m.nav_profile(),
      description: m.dashboard_profile_hint(),
      tint: 'bg-warning/10 hai-fg-warning',
    },
    {
      visible: hasPerm('system:settings'),
      href: resolve('admin/settings'),
      icon: 'icon-[tabler--settings]',
      label: m.nav_settings(),
      description: m.dashboard_settings_hint(),
      tint: 'bg-info/10 hai-fg-info',
    },
  ].filter(link => link.visible))
</script>

<svelte:head>
  <title>{m.dashboard_title()} - {data.appConfig?.name ?? m.app_title()}</title>
</svelte:head>

<div class='dashboard mx-auto w-full max-w-[100rem] space-y-5 pb-4 sm:space-y-8 lg:px-3'>
  <h2 class='pt-1 text-xl leading-snug font-semibold tracking-tight wrap-anywhere sm:pt-3 sm:text-2xl'>
    {m.dashboard_greeting({ name: data.user.displayName || data.user.username })}
  </h2>
  {#if data.canReadUsers || visibleCards.length}
    <div class={[
      'overview grid gap-4',
      { paired: data.canReadUsers && visibleCards.length > 0 },
    ]}>
      {#if data.canReadUsers}
        <section data-testid='dashboard-stat-users' class='account-panel relative isolate grid min-w-0 items-center gap-4 overflow-hidden rounded-box bg-primary text-primary-content'>
          <svg class='pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-[.16]' viewBox='0 0 560 240' preserveAspectRatio='none' fill='none' stroke='currentColor' aria-hidden='true'>
            {#each Array(15) as _, line (line)}
              <path d={`M -20 ${152 + line * 10} C 170 ${420 - line * 12}, 285 ${-65 + line * 5}, 595 ${35 + line * 12}`} />
            {/each}
          </svg>
          <div class='min-w-0'>
            <div class='flex items-center gap-2 text-sm font-medium'>
              <span class='icon-[tabler--users] size-5 shrink-0' aria-hidden='true'></span>
              {m.dashboard_total_users()}
            </div>
            <p class='mt-2 text-5xl font-semibold tracking-tight tabular-nums wrap-anywhere sm:text-6xl'>{data.stats.userCount}</p>
            {#if canOpenUsers}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 已解析的用户列表地址附带服务端筛选条件。 -->
              <a href={`${usersPath}?accountStatus=active`} class='mt-1 inline-flex min-h-9 items-center gap-1 text-sm underline-offset-4 hover:underline'>
                {m.dashboard_active_count({ count: data.stats.activeUsers })}
                <span class='icon-[tabler--arrow-right] size-4 shrink-0' aria-hidden='true'></span>
              </a>
            {:else}
              <p class='mt-2 text-sm'>{m.dashboard_active_count({ count: data.stats.activeUsers })}</p>
            {/if}
          </div>
          <div class='dial relative grid aspect-square place-items-center' data-testid='active-share'>
            <svg viewBox='0 0 120 120' class='absolute inset-0 h-full w-full -rotate-90' fill='none' stroke='currentColor' aria-hidden='true'>
              <circle cx='60' cy='60' r='57' pathLength='100' stroke-dasharray='.32 1.68' stroke-width='3' opacity='.6' />
              <circle cx='60' cy='60' r='49' stroke-width='7' opacity='.18' />
              {#if share}
                <circle cx='60' cy='60' r='49' stroke-width='7' pathLength='100' stroke-dasharray={`${share * 100} 100`} stroke-linecap='round' />
              {/if}
            </svg>
            <div class='flex max-w-[75%] flex-col items-center text-center'>
              <span class='rate font-semibold tracking-tight tabular-nums'>{share === null
                ? '—'
                : percentage.format(share)}</span>
              <span class='text-xs leading-tight text-balance'>{m.dashboard_share()}</span>
            </div>
          </div>
          {#if canOpenUsers}
            <a href={usersPath} aria-label={m.admin_open_list({
              name: m.nav_users(),
            })}
               class='col-span-full inline-flex min-h-11 items-center justify-between gap-4 border-t border-current/25 pt-3 text-sm font-semibold'>
              {m.nav_users()}<span class='icon-[tabler--arrow-up-right] size-5' aria-hidden='true'></span>
            </a>
          {/if}
        </section>
      {/if}

      {#if visibleCards.length}
        <div data-hai-glass-surface class='grid auto-rows-fr divide-y divide-base-content/10 rounded-box border border-base-content/10 bg-base-100 px-4 sm:px-6'>
          {#each visibleCards as card (card.key)}
            <div class='group relative flex min-w-0 items-center gap-3 py-4 sm:gap-4 sm:py-5' data-testid={`dashboard-stat-${card.key}`}>
              <span class='grid size-11 shrink-0 place-items-center rounded-box {card.accent} {card.color}'>
                <span class='{card.icon} size-6' aria-hidden='true'></span>
              </span>
              <div class='min-w-0 flex-1 wrap-anywhere'>
                <p class='text-sm font-semibold'>{card.label}</p>
                <p class='mt-1 text-xs text-base-content/75'>{card.sub}</p>
              </div>
              <span class='text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl'>{card.value}</span>
              {#if hasPerm(card.permission)}
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 目标由已解析的统计条目提供。 -->
                <a href={card.href} aria-label={m.admin_open_list({ name: card.name })} class='grid size-8 shrink-0 place-items-center rounded-full bg-base-200 transition-colors after:absolute after:inset-0 group-hover:bg-primary group-hover:text-primary-content'>
                  <span class='icon-[tabler--arrow-up-right] size-4.5' aria-hidden='true'></span>
                </a>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if data.canReadAudit}
    <div class={[
      'activity grid items-start gap-4',
      { paired: data.auditStats.length > 0 },
    ]}>
      <!-- 最近活动 -->
      <div data-hai-glass-surface class='bg-base-100 rounded-xl border border-base-content/10 p-4 sm:p-5'>
        <div class='flex items-center justify-between mb-3'>
          <div class='flex items-center gap-2'>
            <span class='icon-[tabler--activity] size-4 text-base-content/70'></span>
            <h2 class='text-sm font-semibold text-base-content'>{m.dashboard_recent_activity()}</h2>
          </div>
          <a href={logsPath} class='text-xs hai-fg-primary hover:underline font-medium flex items-center gap-0.5 transition-colors'>
            {m.action_view_all()}
            <span class='icon-[tabler--arrow-right] size-3.5'></span>
          </a>
        </div>

        <div class='divide-y divide-base-content/5'>
          {#each data.recentActivity as activity (activity.id)}
            <div class='flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0'>
              <div class='shrink-0 w-7 h-7 rounded-full bg-base-content/5 flex items-center justify-center mt-0.5'>
                <span class='icon-[tabler--user] size-3.5 text-base-content/70'></span>
              </div>
              <div class='flex-1 min-w-0'>
                <div class='flex items-center gap-1.5 flex-wrap'>
                  <span class='text-[13px] font-medium text-base-content'>{activity.username ?? m.common_unknown_user()}</span>
                  <Badge variant={getActivityBadgeVariant(activity.action)} size='sm'>
                    {translateAction(activity.action)}
                  </Badge>
                  <span class='admin-dashboard-note text-base-content/70 text-xs'>{activity.resource}</span>
                </div>
                {#if activity.details}
                  <p class='admin-dashboard-note text-xs text-base-content/70 truncate mt-0.5'>{activity.details}</p>
                {/if}
              </div>
              <div class='admin-dashboard-note text-xs text-base-content/70 whitespace-nowrap tabular-nums shrink-0'>
                {formatTime(activity.createdAt)}
              </div>
            </div>
          {:else}
            <div class='admin-dashboard-note py-8 text-center text-sm text-base-content/70'>
              {m.common_no_activity()}
            </div>
          {/each}
        </div>
      </div>
      {#if data.auditStats.length}
        <div data-hai-glass-surface class='bg-base-100 rounded-xl border border-base-content/10 p-4 sm:p-5'>
          <div class='flex items-center gap-2 mb-3'>
            <span class='icon-[tabler--chart-bar] size-4 text-base-content/70'></span>
            <h2 class='text-sm font-semibold text-base-content'>{m.dashboard_activity_stats()}</h2>
          </div>
          <ul class='space-y-3'>
            {#each data.auditStats as stat (stat.action)}
              <li class='grid grid-cols-[minmax(5rem,auto)_1fr_auto] items-center gap-4'>
                <Badge variant={getActivityBadgeVariant(stat.action)} size='sm'>{translateAction(stat.action)}</Badge>
                <div class='h-2 overflow-hidden rounded-full bg-base-200' aria-hidden='true'>
                  <div class='h-full rounded-full bg-primary' style:width={`${activityTotal
                    ? stat.count / activityTotal * 100
                    : 0}%`}></div>
                </div>
                <span class='min-w-8 text-right text-sm font-semibold tabular-nums'>{stat.count}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  {/if}

  <section>
    <h2 class='mb-3 text-base font-semibold'>{m.dashboard_quick_actions()}</h2>
    <div class='grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3'>
      {#each quickLinks as link (link.href)}
        <WorkspaceLink href={link.href} label={link.label} description={link.description} layout='tile' class='max-sm:p-3'>
          {#snippet icon()}
            <span class='grid size-11 place-items-center rounded-box {link.tint}'>
              <span class='{link.icon} size-6'></span>
            </span>
          {/snippet}
        </WorkspaceLink>
      {/each}
    </div>
  </section>
</div>

<style>
  .dashboard {
    container-type: inline-size;
  }
  .account-panel {
    grid-template-columns: minmax(0, 1fr) auto;
    padding: clamp(1rem, 3cqi, 2rem);
    padding-bottom: 1rem;
  }
  .account-panel a:focus-visible {
    outline-color: currentColor;
  }
  .dial {
    width: clamp(6.5rem, 32cqi, 10.5rem);
  }
  .rate {
    font-size: clamp(1.075rem, 4cqi, 1.75rem);
  }
  @container (min-width: 46rem) {
    .overview.paired, .activity.paired {
      grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    }
  }
</style>
