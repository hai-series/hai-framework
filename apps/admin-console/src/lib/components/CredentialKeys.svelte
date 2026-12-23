<script lang='ts'>
  import type { CredentialKeyUsage } from '@h-ai/credential'
  import type { ReencryptionPreview } from '#lib/services/credential-keys.js'
  import { refreshAll } from '$app/navigation'
  import { Button, Drawer, Progress, ui } from '@h-ai/ui'
  import { onDestroy } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { loadKeyUsage, previewKeyChange, reencryptBatches } from '#lib/services/credential-keys.js'

  interface Props {
    canReencrypt: boolean
  }

  const { canReencrypt }: Props = $props()
  const controller = new AbortController()
  const { signal } = controller
  let open = $state(false)
  let rows = $state<CredentialKeyUsage[]>([])
  let loading = $state(false)
  let selecting = $state('')
  let plan = $state<ReencryptionPreview>()
  let processed = $state(0)
  let phase = $state<'idle' | 'preview' | 'confirming' | 'running' | 'stopping' | 'stopped' | 'done' | 'failed'>('idle')
  const stopping = $derived(phase === 'stopping')
  const running = $derived(phase === 'running' || stopping)
  const busy = $derived(running || !!selecting || loading || phase === 'confirming')
  const status = $derived({
    idle: '',
    preview: m.credential_keys_preview(),
    confirming: m.credential_keys_preview(),
    running: m.credential_keys_running(),
    stopping: m.credential_keys_stopping(),
    stopped: m.credential_keys_stopped(),
    done: m.credential_keys_done(),
    failed: m.credential_keys_interrupted(),
  }[phase])

  // 收起抽屉仍可继续。只有离开本页才中止客户端请求，已提交的批次由数据库保留。
  onDestroy(() => controller.abort())

  function report(error: unknown) {
    if (!signal.aborted)
      ui.toast.error(ui.errorMessage(error, m.common_network_error()))
  }

  async function refreshKeys() {
    if (busy)
      return
    loading = true
    rows = []
    try {
      const result = await loadKeyUsage(signal)
      if (result.success)
        rows = result.data
      else
        report(result.error)
    }
    catch (error) { report(error) }
    finally { loading = false }
  }

  function resetPreview() {
    plan = undefined
    phase = 'idle'
    processed = 0
  }

  function show() {
    open = true
    if (!busy) {
      resetPreview()
      void refreshKeys()
    }
  }

  async function select(fromKeyId: string) {
    if (busy)
      return
    selecting = fromKeyId
    resetPreview()
    try {
      const result = await previewKeyChange(fromKeyId, signal)
      if (!result.success) {
        report(result.error)
        return
      }
      plan = result.data
      phase = 'preview'
    }
    catch (error) { report(error) }
    finally {
      selecting = ''
      if (!plan && !signal.aborted)
        await refreshKeys()
    }
  }

  async function start() {
    if (!plan || phase !== 'preview' || busy)
      return
    const { fromKeyId: from, toKeyId: to, remaining: total, ticket } = plan
    phase = 'confirming'
    if (!await ui.messageBox.confirm({
      title: m.credential_keys_confirm(),
      message: m.credential_keys_confirm_text({ from, to, total }),
      confirmText: m.credential_keys_confirm(),
    }) || signal.aborted) {
      phase = 'preview'
      return
    }
    phase = 'running'
    try {
      for await (const result of reencryptBatches(ticket, signal)) {
        if (signal.aborted)
          return
        if (!result.success) {
          report(result.error)
          phase = 'failed'
          break
        }
        // 只累计服务端已确认提交的数量。停止操作不撤回正在执行的事务。
        processed += result.data.processed
        if (result.data.remaining === 0) {
          phase = 'done'
          break
        }
        if (stopping) {
          phase = 'stopped'
          break
        }
      }
    }
    catch (error) {
      phase = 'failed'
      if (error instanceof Error && error.message === m.security_action_cancelled())
        phase = 'preview'
      else
        report(error)
    }
    if (signal.aborted || phase === 'preview')
      return
    if (!open)
      ui.toast.info(status)
    // 请求异常也可能发生在提交之后，重新读取密钥统计和当页的版本元数据。
    try {
      await Promise.all([
        refreshKeys(),
        refreshAll(),
      ])
    }
    catch (error) { report(error) }
  }

  function keyStatus(row: CredentialKeyUsage) {
    if (row.active)
      return m.credential_keys_active()
    if (!row.configured)
      return m.credential_keys_missing()
    return row.versionCount
      ? m.credential_keys_old()
      : m.credential_keys_unused()
  }
</script>

<Button size='sm' onclick={show}>
  <span class='icon-[tabler--key] size-4' aria-hidden='true'></span>{m.credential_keys()}
  {#if running && plan}<span class='tabular-nums'>{processed}/{plan.remaining}</span>{/if}
</Button>

<!-- 工具栏只给按钮分配宽度，抽屉使用组件自带的视口定位。 -->
<div class='absolute size-0'>
  <Drawer {open} title={m.credential_keys()} width='40rem' class='h-dvh flex-nowrap overflow-hidden' onclose={() => open = false}>
    {#if open}
      <div class='min-h-0 flex-1 space-y-4 overflow-y-auto p-1 text-sm'>
        <p class='text-base-content/70'>{m.credential_keys_scope()}</p>
        {#if plan}
          <section class='space-y-2 rounded-xl border border-base-content/10 bg-base-100 p-4' aria-live='polite'>
            <div class='flex flex-wrap items-center justify-between gap-2'>
              <h4 class='min-w-0 font-mono font-semibold wrap-anywhere'>{plan.fromKeyId} → {plan.toKeyId}</h4>
              <span class='text-xs font-medium' class:text-success={phase === 'done'}>{status}</span>
            </div>
            {#if phase === 'preview' || phase === 'confirming'}
              <p>{m.credential_keys_impact({ count: plan.credentialCount, total: plan.remaining, size: plan.batchSize })}</p>
              <p class='text-xs leading-relaxed text-base-content/70'>{m.credential_keys_impact_hint()}</p>
            {:else}
              <Progress max={plan.remaining} value={processed} variant={phase === 'done'
                ? 'success'
                : 'primary'} size='sm' />
              <div class='flex flex-wrap justify-between gap-1 text-xs tabular-nums'>
                <span>{m.credential_keys_processed({ done: processed, total: plan.remaining })}</span>
                {#if phase !== 'failed'}<span>{m.credential_keys_left({ count: plan.remaining - processed })}</span>{/if}
              </div>
            {/if}
            <p class='text-xs leading-relaxed text-base-content/70'>
              {phase === 'done'
                ? m.credential_keys_finished_hint()
                : phase === 'failed' || phase === 'stopped'
                ? m.credential_keys_resume()
                : m.credential_keys_on_close()}
            </p>
          </section>
        {/if}
        {#if loading}
          <p role='status' class='p-4 text-center'>{m.common_loading()}</p>
        {:else if !rows.length}
          <p class='p-4 text-center'>{m.credential_keys_unavailable()}</p>
        {:else if !running}
          <div class='divide-y divide-base-content/10 rounded-xl border border-base-content/10 bg-base-100'>
            {#each rows as row (row.keyId)}
              <div class='flex flex-wrap items-center justify-between gap-2 px-4 py-3' data-testid={`credential-key-${row.keyId}`}>
                <div class='min-w-0 space-y-1'>
                  <div class='flex flex-wrap items-center gap-2'>
                    <strong class='font-mono wrap-anywhere'>{row.keyId}</strong>
                    <span class='text-xs' class:text-success={row.active} class:text-error={!row.configured}>
                      {keyStatus(row)}
                    </span>
                  </div>
                  <p class='text-xs text-base-content/70 tabular-nums'>{m.credential_keys_counts({ count: row.credentialCount, total: row.versionCount })}</p>
                </div>
                {#if canReencrypt && !row.active && row.configured && row.versionCount}
                  <Button size='sm' variant='ghost' disabled={busy} loading={selecting === row.keyId} onclick={() => select(row.keyId)}>
                    {m.credential_keys_preview()}
                  </Button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>
      <div class='hai-drawer-actions flex shrink-0 flex-wrap justify-end gap-2 border-t border-base-content/10 pt-3'>
        {#if running}
          <Button size='sm' variant='ghost' onclick={() => open = false}>{m.credential_keys_hide()}</Button>
          <Button size='sm' disabled={stopping} onclick={() => phase = 'stopping'}>{m.credential_keys_stop()}</Button>
        {:else if phase === 'preview' || phase === 'confirming'}
          <Button size='sm' variant='ghost' disabled={busy} onclick={resetPreview}>{m.action_cancel()}</Button>
          <Button size='sm' variant='primary' disabled={busy} onclick={start}>{m.credential_keys_start()}</Button>
        {:else}
          <Button size='sm' variant='ghost' disabled={busy} onclick={show}>{m.action_refresh()}</Button>
          <Button size='sm' onclick={() => open = false}>{m.action_close()}</Button>
        {/if}
      </div>
    {/if}
  </Drawer>
</div>
