<script lang='ts'>
  import type { Profile } from '#lib/services/photos.js'
  import { resolve } from '$app/paths'
  import { ActionSheet, Avatar, Button, Card, Skeleton } from '@h-ai/ui'
  import { onMount } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { getProfile, signOut, uploadPhoto } from '#lib/services/photos.js'

  let user = $state<Profile | null>(null)
  let loading = $state(true)
  let uploading = $state(false)
  let leaving = $state(false)
  let showActions = $state(false)
  let error = $state('')
  let avatar = $state<HTMLInputElement>()

  onMount(() => {
    void fetchProfile()
  })

  async function fetchProfile() {
    loading = true
    error = ''
    const response = await getProfile()
    if (response.status === 'ok')
      user = response.data
    else if (response.status === 'failed')
      error = m.profile_failed()
    else
      user = null
    loading = false
  }

  async function handleLogout() {
    if (leaving || uploading)
      return
    leaving = true
    error = ''
    const response = await signOut()
    if (response.status === 'ok' && response.data.loggedOut)
      user = null
    else if (response.status === 'guest')
      await fetchProfile()
    else
      error = m.logout_failed()
    leaving = false
  }

  async function handleAvatarUpload() {
    const file = avatar?.files?.[0]
    if (!avatar || !file || !user || leaving || uploading)
      return
    avatar.value = ''
    uploading = true
    error = ''
    const response = await uploadPhoto(file)
    if (response.status === 'ok')
      user = { ...user, avatarUrl: response.data.key }
    else if (response.status === 'guest')
      user = null
    else
      error = m.upload_failed()
    uploading = false
  }
</script>

<svelte:head>
  <title>{m.profile_title()} - {m.app_title()}</title>
</svelte:head>

<div class='mx-auto max-w-2xl space-y-5 p-4'>
  <h1 class='text-xl font-semibold'>{m.profile_title()}</h1>
  <Card bordered>
    {#if loading}
      <Skeleton variant='avatar' />
    {:else if user}
      <div class='flex items-center gap-4'>
        <Avatar src={user.avatarUrl
          ? `/api/upload/${user.avatarUrl}`
          : undefined} name={user.displayName ?? user.username} size='xl' />
        <div class='min-w-0 flex-1 wrap-anywhere'>
          <h2 class='text-lg font-semibold'>{user.displayName ?? user.username}</h2>
          <p class='text-sm'>{user.email ?? ''}</p>
        </div>
        <input bind:this={avatar} type='file' accept='image/*' hidden onchange={handleAvatarUpload} />
        <Button variant='outline' loading={uploading} disabled={leaving} onclick={() => showActions = true}>
          {m.action_more()}
        </Button>
      </div>
    {:else if error}
      <Button variant='outline' onclick={fetchProfile}>{m.try_again()}</Button>
    {:else}
      <h2 class='font-semibold'>{m.profile_guest_title()}</h2>
      <a href={resolve('auth/login')} class='btn btn-primary mt-3'>{m.profile_guest_login_hint()}</a>
    {/if}
    {#if error}<p role='alert' class='mt-2 text-error'>{error}</p>{/if}
  </Card>
  <div class='divide-y divide-base-300'>
    <a class='flex items-center gap-3 py-4' href={resolve('/discover#history')}>
      <span class='icon-[tabler--history] size-5'></span>{m.discover_history()}
    </a>
    <a class='flex items-center gap-3 py-4' href={resolve('cart')}>
      <span class='icon-[tabler--shopping-cart] size-5'></span>{m.cart_title()}
    </a>
  </div>
  {#if user}
    <Button variant='error' outline class='w-full' loading={leaving} disabled={uploading} onclick={handleLogout}>{m.profile_logout()}</Button>
  {/if}
</div>

<ActionSheet open={showActions} title={m.action_more()} cancelText={m.action_cancel()}
             items={[
               {
                 id: 'upload',
                 label: m.upload_avatar(),
               },
               {
                 id: 'refresh',
                 label: m.profile_reload(),
               },
             ]}
             onselect={id => id === 'upload'
               ? avatar?.click()
               : fetchProfile()}
             onclose={() => showActions = false}
/>
