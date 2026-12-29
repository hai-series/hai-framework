<script lang='ts'>
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { ui } from '@h-ai/ui/toast'
  import { onMount } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { currentUser, hasPermission } from '#lib/stores/auth-store.svelte.js'
  import {
    currentEchoError,
    currentEchoResult,
    currentServiceInfo,
    currentServiceInfoError,
    isEchoLoading,
    isServiceInfoLoading,
    refreshServiceInfo,
    sendEcho,
  } from '#lib/stores/service-status.svelte.js'

  const me = $derived(currentUser())
  let message = $state(m.dashboard_echo_default())

  onMount(() => {
    void refreshServiceInfo()
  })

  async function handleRefresh(): Promise<void> {
    await refreshServiceInfo()
  }

  function handleMessageKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.isComposing)
      event.preventDefault()
  }

  async function handleEcho(event: SubmitEvent): Promise<void> {
    event.preventDefault()
    const trimmed = message.trim()
    if (!trimmed || isEchoLoading())
      return

    await sendEcho(trimmed)
  }
  ui.useToastFeedback(() => currentServiceInfoError())
</script>

<svelte:head>
  <title>{m.dashboard_title()} - {m.app_title()}</title>
</svelte:head>

<PullRefresh onrefresh={handleRefresh}>
  <div class='grid min-w-0 items-start gap-4 p-4 pb-6 sm:p-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'>
    <header class='min-w-0 wrap-anywhere lg:col-span-2'>
      <h1 class='text-2xl font-semibold tracking-tight'>{m.dashboard_demo()}</h1>
      <p class='mt-1 text-sm text-base-content/80'>{me?.username ?? m.dashboard_guest()}</p>
    </header>
    <Card title={m.echo_card_title()} bordered shadow={false}>
      <form class='space-y-4' onsubmit={handleEcho}>
        <label class='grid min-w-0 gap-2'>
          <span class='text-sm font-medium text-base-content/80'>{m.echo_message_label()}</span>
          <Input bind:value={message} onkeydown={handleMessageKey} maxlength={2000} />
        </label>
        <Button variant='primary' disabled={!message.trim()} loading={isEchoLoading()} class='min-h-11 w-full' type='submit' submitHint>
          {m.echo_send()}
        </Button>

        {#if currentEchoError()}
          <p role='alert' class='text-error'>{currentEchoError()}</p>
        {:else if currentEchoResult()}
          <div class='bg-base-200 rounded-xl p-3 text-sm'>
            <p class='text-base-content/80'>{m.echo_result_label()}</p>
            <p class='mt-1 font-medium wrap-anywhere'>{currentEchoResult()?.message}</p>
            <p class='text-base-content/80 mt-3'>{m.echo_request_label()}</p>
            <p class='mt-1 font-mono text-xs wrap-anywhere'>{currentEchoResult()?.requestId}</p>
          </div>
        {/if}
      </form>
    </Card>

    <Card title={m.service_card_title()} bordered shadow={false}>
      {#if isServiceInfoLoading()}
        <div class='flex items-center gap-2 text-sm opacity-70'>
          <span class='loading loading-spinner loading-sm'></span>
          {m.common_loading()}
        </div>
      {:else if currentServiceInfoError()}
        <p class='text-sm text-base-content/80'>{m.service_error_title()}</p>
      {:else if currentServiceInfo()}
        <div class='grid grid-cols-2 gap-4 text-sm wrap-anywhere'>
          <div>
            <p class='text-base-content/80'>{m.service_name_label()}</p>
            <p class='font-medium'>{currentServiceInfo()?.name}</p>
          </div>
          <div>
            <p class='text-base-content/80'>{m.service_version_label()}</p>
            <p class='font-medium'>{currentServiceInfo()?.version}</p>
          </div>
          <div>
            <p class='text-base-content/80'>{m.service_transport_label()}</p>
            <Badge variant={currentServiceInfo()?.transportEnabled
              ? 'success'
              : 'warning'} size='sm'>
              {currentServiceInfo()?.transportEnabled
                ? m.common_enabled()
                : m.common_disabled()}
            </Badge>
          </div>
          <div>
            <p class='text-base-content/80'>{m.service_uptime_label()}</p>
            <p class='font-medium'>{Math.round((currentServiceInfo()?.uptimeMs ?? 0) / 1000)}s</p>
          </div>
        </div>
      {/if}

      {#snippet footer()}
        <Button variant='ghost' size='sm' onclick={() => void refreshServiceInfo()}>
          {m.common_refresh()}
        </Button>
      {/snippet}
    </Card>

    <details class='border-t border-base-content/10 lg:col-span-2'>
      <summary class='py-3 cursor-pointer font-medium'>{m.dashboard_details()}</summary>
      <div class='grid grid-cols-2 gap-3 lg:col-span-2'>
        <Card padding='sm' shadow='sm'>
          <div class='flex flex-col gap-2'>
            <span class='icon-[tabler--shield-lock] text-primary text-2xl'></span>
            <span class='text-sm font-medium'>{m.dashboard_secure_token_title()}</span>
            <span class='text-base-content/80 text-xs'>{m.dashboard_secure_token_desc()}</span>
          </div>
        </Card>
        <Card padding='sm' shadow='sm'>
          <div class='flex flex-col gap-2'>
            <span class='icon-[tabler--api-app] text-primary text-2xl'></span>
            <span class='text-sm font-medium'>{m.dashboard_contract_title()}</span>
            <span class='text-base-content/80 text-xs'>{m.dashboard_contract_desc()}</span>
          </div>
        </Card>
      </div>

    </details>
    {#if hasPermission('user:list')}
      <Button variant='primary' outline class='w-full' onclick={() => goto(resolve('users'))}>
        <span class='icon-[tabler--users] text-lg'></span>
        {m.dashboard_users_action()}
      </Button>
    {/if}
  </div>
</PullRefresh>
