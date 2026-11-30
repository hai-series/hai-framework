<!--
  @component AcpThought
  折叠显示智能体发送的思考内容。

  @example
  ```svelte
  <script lang="ts">
    import { AcpThought } from '@h-ai/ui/components/scenes/ai/index'
  </script>
  <AcpThought content="先阅读项目说明。" />
  ```
-->
<script lang='ts'>
  import { uiM } from '../../../../messages.js'
  import MarkdownRenderer from '../MarkdownRenderer.svelte'

  const { content, open = false }: { content: string, open?: boolean } = $props()
</script>

{#if content}
  <details {open} class='rounded-box border border-base-300 text-sm'>
    <summary class='cursor-pointer px-3 py-2 font-medium text-base-content/80'>{uiM('acp_thought')}</summary>
    <div class='min-w-0 px-3 pb-2'>
      <MarkdownRenderer {content} showCopyButton={false} remoteImages={false} />
    </div>
  </details>
{/if}
