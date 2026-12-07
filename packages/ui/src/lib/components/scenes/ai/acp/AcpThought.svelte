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
  import type { DataAttributes } from '../../../../types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import MarkdownRenderer from '../MarkdownRenderer.svelte'

  /**
   * 显示可折叠的思考文本。数据属性透传到外层 details。
   * @example 模块内部上下文
   * ```ts
   * const props: Props = { content: '查看项目文档', 'data-testid': 'agent-thought' }
   * ```
   */
  interface Props extends DataAttributes {
    content: string
    open?: boolean
  }

  const { content, open = false, ...restProps }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))
</script>

{#if content}
  <details {open} class='rounded-box border border-base-300 text-sm' {...dataAttributes}>
    <summary class='cursor-pointer px-3 py-2 font-medium text-base-content/80'>{uiM('acp_thought')}</summary>
    <div class='min-w-0 px-3 pb-2'>
      <MarkdownRenderer {content} showCopyButton={false} remoteImages={false} />
    </div>
  </details>
{/if}
