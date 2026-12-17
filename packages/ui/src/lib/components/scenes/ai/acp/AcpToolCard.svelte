<!--
  @component AcpToolCard
  显示同一工具调用的最新状态、输入和结果。额外内容可通过默认片段渲染。

  @example
  ```svelte
  <script lang="ts">
    import { AcpToolCard } from '@h-ai/ui/components/scenes/ai/index'
  </script>
  <AcpToolCard title="读取 README" status="completed" output="README.md" />
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../../types.js'
  import type { AcpToolStatus } from './acp-types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import Badge from '../../../primitives/Badge.svelte'

  /**
   * 展示工具调用及其状态。数据属性透传到卡片的 details。
   * @example 模块内部上下文
   * ```ts
   * const props: Props = { title: '读取说明', status: 'completed', 'data-testid': 'agent-tool' }
   * ```
   */
  interface Props extends DataAttributes {
    title: string
    status?: AcpToolStatus
    kind?: string
    input?: string
    output?: string
    open?: boolean
    onexpand?: () => void | Promise<void>
    statusBadge?: Snippet
    meta?: Snippet
    children?: Snippet
  }

  const {
    title,
    status,
    kind,
    input,
    output,
    open = false,
    onexpand,
    statusBadge,
    meta,
    children,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  const statusVariants = {
    pending: 'default',
    in_progress: 'info',
    completed: 'success',
    failed: 'error',
    cancelled: 'warning',
  } as const

  // 展开后再挂载差异视图及终端，避免历史工具创建不可见的编辑器。
  let expanded = $derived(open)
  let failed = $state(false)
  let loading = $state(false)

  async function toggle(event: Event & { currentTarget: HTMLDetailsElement }) {
    if (!event.currentTarget.open || !onexpand || loading)
      return
    loading = true
    failed = false
    try {
      await onexpand()
    }
    catch {
      failed = true
    }
    finally {
      loading = false
    }
  }
</script>

<details class='rounded-box border border-base-300 bg-base-100 text-sm' bind:open={expanded} ontoggle={toggle} aria-busy={loading} {...dataAttributes}>
  <summary class='cursor-pointer break-words p-3'>
    <span class='font-medium'>{title}</span>
    {#if kind}
      <span class='ml-2 text-xs text-base-content/70'>{kind}</span>
    {/if}
    {@render meta?.()}
    {#if statusBadge}
      {@render statusBadge()}
    {:else if status}
      <span class='ml-2' role='status'>
        <Badge size='sm' variant={statusVariants[status]}>{uiM(`acp_status_${status}`)}</Badge>
      </span>
    {/if}
  </summary>
  {#if expanded && failed}<p role='alert' class='p-3 text-error'>{uiM('acp_tool_load_failed')}</p>{/if}
  {#if expanded && (input || output || children)}
    <div class='grid min-w-0 gap-2 border-t border-base-300 p-3'>
      {#if input}
        <div>
          <div class='mb-1 text-xs font-medium text-base-content/70'>{uiM('acp_tool_input')}</div>
          <pre class='max-h-60 overflow-auto rounded-field bg-base-200 p-2 text-xs whitespace-pre-wrap break-words'>{input}</pre>
        </div>
      {/if}
      {#if output}
        <div>
          <div class='mb-1 text-xs font-medium text-base-content/70'>{uiM('acp_tool_output')}</div>
          <pre class='max-h-60 overflow-auto rounded-field bg-base-200 p-2 text-xs whitespace-pre-wrap break-words'>{output}</pre>
        </div>
      {/if}
      {@render children?.()}
    </div>
  {/if}
</details>
