<!--
  Admin Console - 审计日志页面（使用 CrudPage）
-->
<script lang='ts'>
  import type { AuditBackupReceipt } from '#lib/services/audit-backup.js'
  import type { PageData } from './$types'
  import { page } from '$app/state'
  import { kit } from '@h-ai/kit/client'
  import { Button, CrudPage, Drawer, LogViewer, Popover, ui } from '@h-ai/ui'

  import AppliedFilters from '#lib/components/AppliedFilters.svelte'
  import { auditLogCrud, toAuditEntry } from '#lib/crud/admin-crud.js'
  import * as m from '#lib/paraglide/messages.js'
  import { newAuditBackupId, runAuditBackup } from '#lib/services/audit-backup.js'

  interface Props {
    data: PageData
  }

  const { data }: Props = $props()
  const nav = kit.client.createSvelteKitNavAdapter()
  let backupId = $state('')
  let backingUp = $state(false)
  let backupError = $state('')
  let receipt = $state<AuditBackupReceipt | null>(null)
  async function backup() {
    if (backingUp)
      return
    backupId ||= newAuditBackupId()
    backingUp = true
    backupError = ''
    try {
      const result = await runAuditBackup(backupId)
      if (!result.success) {
        backupError = `${ui.errorMessage(result.error, m.common_error())} ${m.audit_backup_retry_hint()}`
        return
      }
      receipt = result.data
      backupId = ''
    }
    catch { backupError = `${m.common_network_error()} ${m.audit_backup_retry_hint()}` }
    finally { backingUp = false }
  }

  // 选择范围只在本次返回的日志中有效，切换查询或分页即重置。
  let selectedKeys = $derived.by(() => {
    void data.logs
    return [] as (string | number)[]
  })
  let reading = $state<'page' | 'selected' | null>(null)
  const entries = $derived.by(() => {
    if (!reading)
      return []
    const selected = new Set(selectedKeys)
    return data.logs.filter(log => reading === 'page' || selected.has(log.id))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(toAuditEntry)
  })

  // 日期控件和摘要沿用提交时的日期，避免时区转换改变日期或令输入框变空。
  const crudData = $derived({
    items: data.logs.map(log => ({ ...log })),
    total: data.pagination.total,
    page: data.pagination.page,
    pageSize: data.pagination.pageSize,
    filters: {
      ...data.filters,
      startDate: page.url.searchParams.get('startDate') || undefined,
      endDate: page.url.searchParams.get('endDate') || undefined,
    },
  })
  ui.useToastFeedback(() => backupError)
  ui.useToastFeedback(() => receipt
    ? m.audit_backup_private_hint()
    : '', 'success')
</script>

<svelte:head>
  <title>{m.logs_title()} - {m.app_title()}</title>
</svelte:head>

{#if receipt}
  <div class='mb-3 rounded-lg border border-base-content/10 bg-base-200/50 p-3'>
    <p class='break-all font-mono text-xs' data-testid='audit-backup-receipt'>{receipt.key} · {receipt.recordCount} · SHA-256: {receipt.sha256}</p>
  </div>
{/if}

<CrudPage
  crud={auditLogCrud}
  data={crudData}
  showResultCount
  pagination={{ showTotal: false }}
  permissions={{ create: false, update: false, delete: false }}
  selection='multiple'
  bind:selectedKeys
  rowClickDetail
  sortableColumns={[
    {
      key: 'createdAt',
      label: m.logs_col_time(),
    },
    {
      key: 'action',
      label: m.logs_col_action(),
    },
    {
      key: 'resource',
      label: m.logs_col_resource(),
    },
    {
      key: 'category',
      label: m.audit_category(),
    },
    {
      key: 'outcome',
      label: m.audit_outcome(),
    },
    {
      key: 'severity',
      label: m.audit_severity(),
    },
  ]}
  {nav}
>
  {#snippet toolbarLeading()}
    <Popover nativeTrigger align='start' ariaLabel={m.dashboard_activity_stats()} triggerClass='btn btn-ghost btn-sm' panelClass='w-80 p-3'>
      {#snippet triggerContent()}
        <span class='icon-[tabler--chart-bar] size-4 text-primary' aria-hidden='true'></span>
        {m.dashboard_activity_stats()}
        <span class='icon-[tabler--chevron-down] size-4' aria-hidden='true'></span>
      {/snippet}
      <p class='mb-2 text-xs text-base-content/75'>{m.audit_stats_hint()}</p>
      <ul class='max-h-[min(50dvh,25rem)] divide-y divide-base-content/8 overflow-y-auto text-sm'>
        {#each data.stats as stat (stat.action)}
          <li class='flex items-baseline justify-between gap-2 py-1.5'>
            <span class='wrap-anywhere'>{stat.action}</span>
            <span class='font-medium tabular-nums'>{stat.count}</span>
          </li>
        {:else}
          <li>{m.common_no_activity()}</li>
        {/each}
      </ul>
    </Popover>
  {/snippet}
  {#snippet toolbarActions()}
    <Button size='sm' variant='outline' disabled={!data.logs.length} onclick={() => reading = 'page'} data-testid='audit-read-page'>
      <span class='icon-[tabler--list-details] size-4' aria-hidden='true'></span>
      {m.audit_read_page()}
    </Button>
    {#if data.backupEnabled}
      <Button variant='outline' size='sm' loading={backingUp} onclick={backup} data-testid='audit-backup'>{m.audit_backup_run()}</Button>
    {/if}
  {/snippet}
  {#snippet batchActions()}
    <Button size='sm' variant='primary' onclick={() => reading = 'selected'} data-testid='audit-read-selected'>{m.audit_read_selected()}</Button>
  {/snippet}
  {#snippet filterSummary()}
    <AppliedFilters crud={auditLogCrud} values={crudData.filters} />
  {/snippet}
</CrudPage>

<Drawer open={!!reading} onclose={() => reading = null} title={reading === 'selected'
  ? m.audit_read_selected()
  : m.audit_read_page()} width='56rem'>
  {#if reading}
    <div class='min-w-0 space-y-4'>
      <p class='text-sm text-base-content/75'>{m.audit_read_hint({ count: entries.length })}</p>
      <LogViewer {entries} data-testid='audit-reader' class='h-[calc(100dvh-10rem)] [&_[role=region]]:max-h-none [&_[role=region]]:bg-base-100' />
    </div>
  {/if}
</Drawer>
