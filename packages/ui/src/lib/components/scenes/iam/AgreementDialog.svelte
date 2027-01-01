<!-- 打开协议时才加载弹窗与安全 Markdown 渲染器。 -->
<script lang='ts'>
  import type { AgreementDisplay } from '../types.js'
  import { uiM } from '../../../messages.js'
  import Modal from '../../compounds/Modal.svelte'
  import MarkdownRenderer from '../ai/MarkdownRenderer.svelte'

  let { agreements, selected, open = $bindable() }: {
    agreements: AgreementDisplay
    selected: 'user' | 'privacy'
    open: boolean
  } = $props()

  const url = $derived(selected === 'user'
    ? agreements.userAgreementUrl
    : agreements.privacyPolicyUrl)
  const markdown = $derived(selected === 'user'
    ? agreements.userAgreementMarkdown
    : agreements.privacyPolicyMarkdown)
  const title = $derived(selected === 'user'
    ? uiM('agreement_user_agreement')
    : uiM('agreement_privacy_policy'))
</script>

{#snippet openPage()}
  <a href={url} target='_blank' rel='noopener noreferrer' class='link link-primary text-sm'>{uiM('agreement_open_page')}</a>
{/snippet}

<Modal bind:open {title} size='lg' height='min(80dvh, 48rem)' bodyClass='p-0' footer={url ? openPage : undefined}>
  {#if open && markdown}
    <!-- 正文优先；复用安全 Markdown 渲染，不开启原始 HTML 或协议页不需要的代码工具。 -->
    <MarkdownRenderer content={markdown} class='p-6' enableHighlight={false} showCopyButton={false} breaks={false} />
  {:else if open && url}
    <!-- 配置只允许 HTTP(S)；协议隔离显示，不允许执行脚本或顶层导航。 -->
    <iframe src={url} {title} sandbox='' referrerpolicy='no-referrer' class='h-full min-h-80 w-full border-0 bg-white'></iframe>
  {/if}
</Modal>
