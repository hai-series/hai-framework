<!--
  @component AcpDiff
  只读显示 ACP 文件变更或统一补丁。

  @example
  ```svelte
  <script lang="ts">
    import { AcpDiff } from '@h-ai/ui/components/scenes/ai/index'
  </script>
  <AcpDiff path="README.md" oldText="# Old" newText="# New" />
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../../types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'

  /**
   * 显示文件变化或已有补丁。数据属性透传到外层 figure。
   * @example 模块内部上下文
   * ```ts
   * const props: Props = { path: 'README.md', patch: '+使用步骤', 'data-testid': 'agent-diff' }
   * ```
   */
  interface Props extends DataAttributes {
    path?: string
    oldText?: string | null
    newText?: string | null
    patch?: string
    truncated?: boolean
  }

  const {
    path,
    oldText,
    newText,
    patch,
    truncated = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  let host = $state<HTMLDivElement>()
  let ready = $state(false)

  $effect(() => {
    const container = host
    if (!container || patch !== undefined || (oldText == null && newText == null))
      return

    const before = oldText ?? ''
    const after = newText ?? ''
    let disposed = false
    let dispose: (() => void) | undefined
    void import('../../code/code-editor.js').then(({ editor, workspaceThemeName }) => {
      if (disposed)
        return

      const original = editor.createModel(before, 'plaintext')
      const modified = editor.createModel(after, 'plaintext')
      dispose = () => {
        original.dispose()
        modified.dispose()
      }
      const instance = editor.createDiffEditor(container, {
        ariaLabel: path || uiM('acp_diff'),
        automaticLayout: true,
        originalAriaLabel: uiM('acp_diff_before'),
        modifiedAriaLabel: uiM('acp_diff_after'),
        originalEditable: false,
        readOnly: true,
        domReadOnly: true,
        links: false,
        minimap: { enabled: false },
        renderOverviewRuler: false,
        renderSideBySide: true,
        useInlineViewWhenSpaceIsLimited: true,
        scrollBeyondLastLine: false,
        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
        theme: workspaceThemeName('inherit', container),
      })
      dispose = () => {
        instance.dispose()
        original.dispose()
        modified.dispose()
      }
      instance.setModel({ original, modified })
      ready = true
    }).catch(() => {
      dispose?.()
      dispose = undefined
    })

    return () => {
      disposed = true
      dispose?.()
      ready = false
    }
  })

  function lineClass(line: string) {
    if (line.startsWith('@@'))
      return 'bg-info/10'
    if (line.startsWith('+') && !line.startsWith('+++'))
      return 'bg-success/15'
    if (line.startsWith('-') && !line.startsWith('---'))
      return 'bg-error/15'
    return ''
  }
</script>

<figure aria-label={uiM('acp_diff')} class='min-w-0 overflow-hidden rounded-box border border-base-300 text-sm' {...dataAttributes}>
  {#if path || truncated}
    <figcaption class='flex flex-wrap gap-x-3 gap-y-1 border-b border-base-300 px-3 py-2'>
      {#if path}<span class='font-mono break-all'>{path}</span>{/if}
      {#if truncated}<span class='text-xs text-base-content/70'>{uiM('acp_diff_truncated')}</span>{/if}
    </figcaption>
  {/if}
  {#if patch !== undefined}
    <pre class='max-h-96 overflow-auto bg-base-200 py-2 text-xs'>{#each patch.split('\n') as line, index (index)}<span class='block min-h-4 px-3 {lineClass(line)}'>{line}</span>{/each}</pre>
  {:else}
    <div class='relative min-w-0'>
      <div bind:this={host} class='absolute inset-0 min-w-0' aria-hidden={!ready}></div>
      {#if ready}
        <div class='h-72' aria-hidden='true'></div>
      {:else}
        <div class='grid min-w-0 grid-cols-1 divide-base-300 sm:grid-cols-2 sm:divide-x'>
          <div class='min-w-0'>
            <div class='bg-base-200 px-3 py-1 text-xs font-medium'>{uiM('acp_diff_before')}</div>
            <pre class='max-h-72 overflow-auto p-3 text-xs'>{oldText ?? ''}</pre>
          </div>
          <div class='min-w-0'>
            <div class='bg-base-200 px-3 py-1 text-xs font-medium'>{uiM('acp_diff_after')}</div>
            <pre class='max-h-72 overflow-auto p-3 text-xs'>{newText ?? ''}</pre>
          </div>
        </div>
      {/if}
    </div>
  {/if}
</figure>
