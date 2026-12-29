<!--
  DashboardView — 欢迎卡 + api-service 自定义 app 端点联调面板。
  通过 @h-ai/ui 的 PageHeader / Card / Button 组装。
-->
<script lang='ts'>
  import { Button, Card, Input, PageHeader, ui } from '@h-ai/ui'

  import { onMount } from 'svelte'
  import { currentUser, hasPermission } from '../lib/auth-store.svelte.js'
  import { desktopM as m } from '../lib/messages.svelte.js'
  import { navigate } from '../lib/router.svelte.js'
  import {
    currentEchoError,
    currentEchoResult,
    currentServiceInfo,
    currentServiceInfoError,
    isEchoLoading,
    isServiceInfoLoading,
    refreshServiceInfo,
    sendEcho,
  } from '../lib/service-status.svelte.js'

  const me = $derived(currentUser())
  let message = $state('Hello from desktop-app')

  onMount(() => {
    void refreshServiceInfo()
  })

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

<div class='grid min-w-0 items-start gap-4 wrap-anywhere lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]'>
  <PageHeader class='mb-0 lg:col-span-2' title={m('dashboard_demo')} description={me
    ? m('welcome', { name: me.username })
    : undefined} />
  <Card title={m('echo_title')} bordered shadow={false}>
    <form class='flex min-w-0 flex-col gap-4' onsubmit={handleEcho}>
      <label class='grid min-w-0 gap-2'>
        <span class='text-sm font-medium text-base-content/80'>{m('message')}</span>
        <Input
          bind:value={message}
          onkeydown={handleMessageKey}
          maxlength={2000}
          placeholder={m('echo_placeholder')}
        />
      </label>

      <div class='flex justify-end'>
        <Button variant='primary' class='max-sm:w-full' disabled={!message.trim()} loading={isEchoLoading()} type='submit' submitHint>
          {m('echo_send')}
        </Button>
      </div>

      {#if currentEchoError()}
        <p role='alert' class='text-error'>{currentEchoError()}</p>
      {:else if currentEchoResult()}
        <div class='bg-base-200 rounded-box grid gap-3 p-4 md:grid-cols-2'>
          <div>
            <p class='text-sm opacity-80'>{m('echo_result')}</p>
            <p class='font-medium'>{currentEchoResult()?.message}</p>
          </div>
          <div>
            <p class='text-sm opacity-80'>{m('user_id')}</p>
            <p class='font-mono text-xs wrap-anywhere'>{currentEchoResult()?.userId}</p>
          </div>
          <div>
            <p class='text-sm opacity-80'>{m('request_id')}</p>
            <p class='font-mono text-xs wrap-anywhere'>{currentEchoResult()?.requestId}</p>
          </div>
          <div>
            <p class='text-sm opacity-80'>{m('timestamp')}</p>
            <p class='font-medium'>{currentEchoResult()?.timestamp}</p>
          </div>
        </div>
      {/if}
    </form>
  </Card>

  <Card title={m('service_status')} bordered shadow={false}>
    {#if isServiceInfoLoading()}
      <p class='text-sm opacity-70'>{m('service_loading')}</p>
    {:else if currentServiceInfoError()}
      <p class='text-sm text-base-content/80'>{m('service_failed')}</p>
    {:else if currentServiceInfo()}
      <div class='grid gap-3 md:grid-cols-2'>
        <div>
          <p class='text-sm opacity-80'>{m('service_name')}</p>
          <p class='font-medium'>{currentServiceInfo()?.name}</p>
        </div>
        <div>
          <p class='text-sm opacity-80'>{m('version')}</p>
          <p class='font-medium'>{currentServiceInfo()?.version}</p>
        </div>
        <div>
          <p class='text-sm opacity-80'>{m('transport')}</p>
          <p class='font-medium'>{currentServiceInfo()?.transportEnabled
            ? m('enabled')
            : m('disabled')}</p>
        </div>
        <div>
          <p class='text-sm opacity-80'>{m('uptime')}</p>
          <p class='font-medium'>{m('seconds', {
            count: Math.round((currentServiceInfo()?.uptimeMs ?? 0) / 1000),
          })}</p>
        </div>
      </div>
    {/if}
    {#snippet footer()}
      <Button variant='ghost' size='sm' onclick={() => void refreshServiceInfo()}>
        {m('refresh_service')}
      </Button>
    {/snippet}
  </Card>

  {#if hasPermission('user:list')}
    <Button class='justify-self-start' variant='outline' onclick={() => navigate('/users')}>{m('browse_users')}</Button>
  {/if}
  <details class='border-t border-base-content/10 lg:col-span-2'>
    <summary class='cursor-pointer py-3 font-medium'>{m('dashboard_details')}</summary>
    <p class='text-sm'>{m('dashboard_contract')}</p>
  </details>
</div>
