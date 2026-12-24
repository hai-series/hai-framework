<!--
  @component LogViewer
  展示已经脱敏的结构化日志，筛选和定位在客户端完成，订阅与重试由调用方处理。
  @example
  ```ts
  import type { ComponentProps } from 'svelte'
  import { LogViewer } from '@h-ai/ui'
  const props: ComponentProps<typeof LogViewer> = { entries: [{ id: '1', level: 'info', message: 'Ready' }] }
  ```
-->
<script lang='ts'>
  import type { DataAttributes, LogEntry } from '../../types.js'
  import { tick } from 'svelte'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  let {
    entries,
    state = 'ready',
    follow = $bindable(true),
    query = $bindable(''),
    level = $bindable(''),
    onretry,
    class: className,
    ...restProps
  }: DataAttributes & {
    entries: readonly LogEntry[]
    state?: 'pending' | 'waiting' | 'ready' | 'failed'
    follow?: boolean
    query?: string
    level?: LogEntry['level'] | ''
    onretry?: () => void
    class?: string
  } = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))

  let viewport: HTMLDivElement
  const labels = $derived({
    info: uiM('log_info'),
    warning: uiM('log_warning'),
    error: uiM('log_error'),
  })
  const tones = { info: 'hai-fg-info', warning: 'hai-fg-warning', error: 'hai-fg-error' }
  const filtered = $derived.by(() => {
    const term = query.trim().toLocaleLowerCase()
    return entries.filter(entry => (!level || entry.level === level)
      && (!term || [entry.message, entry.time, entry.source].some(text => text?.toLocaleLowerCase().includes(term))))
  })
  const lastError = $derived.by(() => {
    for (let index = entries.length - 1; index >= 0; index--) {
      if (entries[index]?.level === 'error')
        return entries[index]
    }
    return undefined
  })
  const emptyMessage = $derived(entries.length
    ? uiM('log_no_match')
    : state === 'pending'
    ? uiM('log_pending')
    : state === 'waiting'
    ? uiM('log_waiting')
    : uiM('log_empty'))

  $effect(() => {
    if (follow && filtered.length)
      viewport.scrollTop = viewport.scrollHeight
  })

  function stopFollowing() {
    if (follow && viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > 2)
      follow = false
  }

  async function locateError() {
    if (!lastError)
      return
    follow = false
    if (!filtered.includes(lastError)) {
      query = ''
      level = ''
    }
    await tick()
    const row = viewport.querySelector<HTMLElement>('[data-last-error]')
    row?.focus({ preventScroll: true })
    row?.scrollIntoView?.({ block: 'nearest' })
  }
</script>

<div {...dataAttributes} class={cn('flex min-h-0 min-w-0 flex-col gap-3 text-sm', className)}>
  <div class='flex flex-wrap items-center gap-2'>
    <input type='search' class='input input-sm min-w-32 flex-1' placeholder={uiM('log_search')} aria-label={uiM('log_search')} bind:value={query} />
    <select class='select select-sm w-auto' aria-label={uiM('log_all')} bind:value={level}>
      <option value=''>{uiM('log_all')}</option>
      {#each Object.entries(labels) as [value, label] (value)}
        <option {value}>{label}</option>
      {/each}
    </select>
    <button type='button' class='btn btn-sm btn-ghost aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-base-content' aria-pressed={follow} onclick={() => follow = !follow}>
      <span class='icon-[tabler--arrow-bar-to-down] size-4' aria-hidden='true'></span>{uiM('log_follow')}
    </button>
    <button type='button' class='btn btn-sm btn-ghost' aria-label={uiM('log_latest_error')} disabled={!lastError} onclick={locateError}>
      <span class='icon-[tabler--alert-circle] size-4' aria-hidden='true'></span>{uiM('log_latest_error')}
    </button>
  </div>
  {#if state === 'failed'}
    <div role='status' class='flex items-center gap-2'>
      {uiM('log_failed')}
      {#if onretry}<button type='button' class='btn btn-sm btn-outline' onclick={onretry}>{uiM('crud_retry')}</button>{/if}
    </div>
  {/if}
  <!-- 允许键盘用户聚焦独立的滚动区并用翻页键浏览。 -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div bind:this={viewport} role='region' aria-label={uiM('log_name')} tabindex='0' onscroll={stopFollowing}
       class='@container min-h-0 max-h-96 flex-1 overflow-auto rounded-box border border-base-content/10 bg-base-200/45 p-2'>
    {#each filtered as entry (entry.id)}
      <div data-last-error={entry === lastError
        ? ''
        : undefined} tabindex='-1'
           class='flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-field px-2 py-2 font-mono text-xs leading-relaxed focus:bg-error/10 focus:outline-error'>
        {#if entry.time}<span class='text-base-content/80'>{entry.time}</span>{/if}
        <span class={cn('min-w-12 font-semibold', tones[entry.level])}>{labels[entry.level]}</span>
        <span class='min-w-0 flex-[1_1_14rem] @max-md:order-last @max-md:basis-full whitespace-pre-wrap wrap-anywhere'>{entry.message}</span>
        {#if entry.source}<span class='ml-auto wrap-anywhere text-base-content/80'>{entry.source}</span>{/if}
        {#if entry.attempt !== undefined}<span class='text-base-content/80'>{uiM('log_attempt', { count: entry.attempt })}</span>{/if}
      </div>
    {:else}
      {#if state !== 'failed' || entries.length}
        <p role='status' class='p-6 text-center text-base-content/80'>{emptyMessage}</p>
      {/if}
    {/each}
  </div>
</div>
