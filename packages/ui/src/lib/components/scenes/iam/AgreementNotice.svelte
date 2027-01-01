<!-- 登录和注册共用协议提示；弹窗不会清空表单或触发提交。 -->
<script lang='ts'>
  import type { AgreementDisplay } from '../types.js'
  import { uiM } from '../../../messages.js'
  import BareButton from '../../primitives/BareButton.svelte'

  const { agreements }: { agreements?: AgreementDisplay } = $props()
  let selected = $state<'user' | 'privacy'>('user')
  let open = $state(false)
  let dialog = $state<Promise<typeof import('./AgreementDialog.svelte')>>()
  const hasUserAgreement = $derived(Boolean(agreements?.userAgreementMarkdown || agreements?.userAgreementUrl))
  const hasPrivacyPolicy = $derived(Boolean(agreements?.privacyPolicyMarkdown || agreements?.privacyPolicyUrl))

  function show(kind: 'user' | 'privacy') {
    dialog = import('./AgreementDialog.svelte')
    selected = kind
    open = true
  }
</script>

{#if hasUserAgreement || hasPrivacyPolicy}
  <p class='text-xs text-base-content/50 text-center'>
    {uiM('agreement_prefix')}
    {#if hasUserAgreement}
      <BareButton type='button' class='link link-primary' onclick={() => show('user')}>{uiM('agreement_user_agreement')}</BareButton>
    {/if}
    {#if hasUserAgreement && hasPrivacyPolicy}{uiM('agreement_and')}{/if}
    {#if hasPrivacyPolicy}
      <BareButton type='button' class='link link-primary' onclick={() => show('privacy')}>{uiM('agreement_privacy_policy')}</BareButton>
    {/if}
  </p>
  {#if open && agreements && dialog}
    {#await dialog}
      <p role='status' class='text-sm'>{uiM('common_loading')}</p>
    {:then component}
      <component.default bind:open {selected} {agreements} />
    {:catch}
      <p role='alert' class='text-sm text-error'>{uiM('agreement_load_failed')}</p>
    {/await}
  {/if}
{/if}
