<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import { onMount } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import {
    currentUsers,
    currentUsersError,
    currentUsersTotal,
    hasMoreUsers,
    isUsersLoading,
    loadMoreUsers,
    refreshUsers,
  } from '#lib/stores/users-store.svelte.js'

  onMount(() => {
    void refreshUsers()
  })

</script>

<svelte:head>
  <title>{m.users_title()} - {m.app_title()}</title>
</svelte:head>

<PullRefresh onrefresh={refreshUsers}>
  <div class='space-y-4 p-4 pb-6'>
    <section>
      <h1 class='text-2xl font-bold'>{m.users_title()}</h1>
      {#if !currentUsersError() && !isUsersLoading()}
        <p class='text-base-content/80 mt-1 text-sm'>{m.users_subtitle({
          total: currentUsersTotal(),
        })}</p>
      {/if}
    </section>

    {#if currentUsersError()}
      <p role='alert' class='text-error'>{currentUsersError()}</p>
      <Button variant='outline' onclick={refreshUsers}>{m.common_retry()}</Button>
    {:else if !currentUsers().length}
      <p role='status' class='py-12 text-center text-sm'>{isUsersLoading()
        ? m.common_loading()
        : m.users_empty()}</p>
    {:else}
      <InfiniteScroll
        onloadmore={loadMoreUsers}
        hasMore={hasMoreUsers()}
        loadingText={m.common_loading()}
        noMoreText={m.common_no_more()}
      >
        <div class='space-y-3'>
          {#each currentUsers() as user (user.id)}
            <Card padding='sm' shadow='sm'>
              <div class='flex items-center gap-3'>
                <div class='bg-primary/10 text-primary flex h-11 w-11 items-center justify-center rounded-full font-bold'>
                  {user.username.slice(0, 1).toUpperCase()}
                </div>
                <div class='min-w-0 flex-1'>
                  <div class='flex items-center gap-2'>
                    <p class='truncate font-medium'>{user.username}</p>
                    <Badge variant={user.accountStatus === 'active'
                      ? 'success'
                      : 'warning'} size='sm'>
                      {user.accountStatus === 'active'
                        ? m.account_active()
                        : user.accountStatus === 'dormant'
                        ? m.account_dormant()
                        : m.account_closed()}
                    </Badge>
                  </div>
                  <p class='text-base-content/80 truncate text-sm'>{user.email ?? m.users_email_empty()}</p>
                </div>
              </div>
            </Card>
          {/each}
        </div>
      </InfiniteScroll>
    {/if}
  </div>
</PullRefresh>
