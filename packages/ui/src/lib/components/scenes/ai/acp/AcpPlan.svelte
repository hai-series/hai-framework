<!--
  @component AcpPlan
  显示 ACP 的结构化计划或 Markdown 计划内容。

  @example
  ```svelte
  <script lang="ts">
    import { AcpPlan } from '@h-ai/ui/components/scenes/ai/index'
  </script>
  <AcpPlan entries={[{ content: '检查变更', status: 'in_progress' }]} />
  ```
-->
<script lang='ts'>
  import type { AcpPlanEntry } from './acp-types.js'
  import { uiM } from '../../../../messages.js'
  import Badge from '../../../primitives/Badge.svelte'
  import MarkdownRenderer from '../MarkdownRenderer.svelte'

  const {
    entries = [],
    markdown,
  }: { entries?: readonly AcpPlanEntry[], markdown?: string } = $props()

  const titleId = $props.id()
</script>

{#if entries.length || markdown}
  <section aria-labelledby={titleId} class='grid min-w-0 gap-2 rounded-box border border-base-300 p-3'>
    <h3 id={titleId} class='text-sm font-semibold'>{uiM('acp_plan')}</h3>
    {#if markdown}
      <MarkdownRenderer content={markdown} showCopyButton={false} remoteImages={false} />
    {/if}
    {#if entries.length}
      <ol class='list-decimal space-y-2 pl-5 text-sm'>
        {#each entries as entry, index (entry.id ?? index)}
          <li>
            <span class='break-words'>{entry.content}</span>
            <Badge size='sm'
                   class='ml-1.5'
                   variant={entry.status === 'completed'
                     ? 'success'
                     : entry.status === 'in_progress'
                     ? 'info'
                     : 'default'}>
              {uiM(`acp_status_${entry.status}`)}
            </Badge>
          </li>
        {/each}
      </ol>
    {/if}
  </section>
{/if}
