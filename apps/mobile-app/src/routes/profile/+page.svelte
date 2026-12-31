<script lang='ts'>

  import type { UserProfileSubmitData } from '@h-ai/ui'
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { ui } from '@h-ai/ui'
  import { onMount } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import {
    currentPermissions,
    currentRoles,
    currentUser,
    isLoading,
    logout,
    refreshCurrentUser,
    updateProfile,
  } from '#lib/stores/auth-store.svelte.js'
  import { changeLocale, localeStore } from '#lib/stores/locale-store.svelte.js'

  const me = $derived(currentUser())
  let currentTheme = $state('light')
  const currentLanguage = $derived(localeStore.current)
  let errors = $state<Record<string, string>>({})

  onMount(() => {
    currentTheme = ui.getSavedTheme()
  })

  async function handleRefresh(): Promise<void> {
    await refreshCurrentUser()
  }

  function handleThemeChange(theme: string): void {
    ui.applyTheme(theme)
    currentTheme = theme
  }

  function handleLanguageChange(language: string): void {
    changeLocale(language)
  }

  /** 保存用户资料；只有服务端确认成功才返回 true，失败保留编辑草稿。 */
  async function handleSave(changes: UserProfileSubmitData): Promise<boolean> {
    errors = {}
    const error = await updateProfile(changes)
    if (error) {
      errors = {
        general: m.profile_update_failed({ message: error }),
      }
      return false
    }

    ui.toast.success(m.profile_update_success())
    // 邮箱实际变更时由现有会话回调处理失效，避免下一次编辑才发现需要重新登录。
    if (changes.email !== undefined)
      await refreshCurrentUser()
    return true
  }

  async function handleLogout(): Promise<void> {
    try {
      await logout()
    }
    catch {
      ui.toast.error(m.profile_logout_failed())
    }
    finally {
      await goto(resolve('auth/login'))
    }
  }
</script>

<svelte:head>
  <title>{m.profile_title()} - {m.app_title()}</title>
</svelte:head>

<PullRefresh onrefresh={handleRefresh}>
  <div class='space-y-4 p-4 pb-6'>
    <section class='bg-linear-to-br from-primary to-primary/80 text-primary-content rounded-2xl p-5 shadow-sm'>
      <div class='flex items-center gap-4'>
        <div class='flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-content/20 text-2xl font-bold'>
          {me?.username?.slice(0, 1).toUpperCase() ?? '?'}
        </div>
        <div class='min-w-0'>
          <h1 class='wrap-anywhere text-lg font-semibold'>{me?.displayName ?? me?.username}</h1>
          <p class='wrap-anywhere text-sm opacity-95'>{me?.email ?? m.profile_email_empty()}</p>
        </div>
      </div>
    </section>

    {#if me}
      <Card title={m.profile_account_title()} shadow='sm'>
        <UserProfile
          columns={2}
          labelPosition='left'
          user={{ id: me.id, username: me.username, email: me.email ?? undefined }}
          editable
          alwaysEditable
          fields={['username', 'email']}
          loading={isLoading()}
          {errors}
          onsubmit={handleSave}
        />
      </Card>

      <Card title={m.profile_settings_title()} shadow='sm' class='overflow-visible'>
        <div class='space-y-4'>
          <div class='flex flex-wrap items-center justify-between gap-3'>
            <div class='min-w-0'>
              <p class='font-medium'>{m.profile_language_label()}</p>
              <p class='text-base-content/75 text-xs'>{m.profile_language_desc()}</p>
            </div>
            <LanguageSwitch currentLanguage={currentLanguage} onchange={handleLanguageChange} class='ms-auto shrink-0' />
          </div>

          <div class='divider my-0'></div>

          <div class='flex flex-wrap items-center justify-between gap-3'>
            <div class='min-w-0'>
              <p class='font-medium'>{m.profile_theme_label()}</p>
              <p class='text-base-content/75 text-xs'>{m.profile_theme_desc()}</p>
            </div>
            <ThemeSelector
              currentTheme={currentTheme}
              onchange={handleThemeChange}
              showPreview
              compact
              grouped={false}
              class='ms-auto shrink-0'
            />
          </div>
        </div>
      </Card>

      <Card title={m.profile_scope_title()} shadow='sm'>
        <div class='space-y-3'>
          <div>
            <p class='text-base-content/75 mb-2 text-sm'>{m.profile_roles_label()}</p>
            <div class='flex flex-wrap gap-2'>
              {#each currentRoles() as role (role)}
                <Badge variant='primary' size='sm'>{role}</Badge>
              {:else}
                <span class='text-base-content/75 text-sm'>{m.common_empty()}</span>
              {/each}
            </div>
          </div>

          <div>
            <p class='text-base-content/75 mb-2 text-sm'>{m.profile_permissions_label()}</p>
            <div class='flex flex-wrap gap-2'>
              {#each currentPermissions() as permission (permission)}
                <Badge variant='info' size='sm'>{permission}</Badge>
              {:else}
                <span class='text-base-content/75 text-sm'>{m.common_empty()}</span>
              {/each}
            </div>
          </div>
        </div>
      </Card>

      <Button variant='error' outline class='w-full' loading={isLoading()} disabled={isLoading()} onclick={handleLogout}>
        <span class='icon-[tabler--logout] text-lg'></span>
        {m.action_logout()}
      </Button>
    {:else}
      <Alert variant='info' title={m.profile_guest_title()}>
        {m.profile_guest_desc()}
      </Alert>
    {/if}
  </div>
</PullRefresh>
