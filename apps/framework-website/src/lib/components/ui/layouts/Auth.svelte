<script lang='ts'>
  import type { AuthPanelMode } from '@h-ai/ui'
  import { AuthPanel, AuthShell, Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import { demoActions, demoConfig } from '../auth-demo.js'
  import coast from '/hai-coast.webp?url'

  let variant = $state<'split' | 'card'>('split')
  let page = $state<{ mode: AuthPanelMode }>({ mode: 'login' })
  let done = $state(false)
  const pages = {
    login: m.ui_login(),
    register: m.ui_register(),
    forgot: m.ui_forgot(),
    reset: m.ui_renew(),
  } as const
  const actions = demoActions((event) => {
    if (event === 'requestPasswordReset')
      page = { mode: 'reset' }
    else if (event !== 'sendOtp')
      done = true
  })
</script>

<div class='flex flex-wrap gap-1 border-b border-base-300 bg-base-100 p-3'>
  {#each Object.entries(pages) as [id, label] (id)}
    <button type='button' class='btn btn-sm btn-ghost' onclick={() => {
      page = { mode: id as AuthPanelMode }
      done = false
    }}>{label}</button>
  {/each}
  <button type='button' class='btn btn-sm ms-auto' onclick={() => variant = variant === 'split'
    ? 'card'
    : 'split'}>
    {variant === 'card'
      ? m.ui_split()
      : m.ui_card()}
  </button>
</div>
<AuthShell {variant} handlePosition='center' class='min-h-[31rem]'>
  {#snippet brand()}
    <img alt='' class='absolute inset-0 size-full object-cover' src={coast} />
    <div class='relative flex flex-1 flex-col justify-between text-slate-950'>
      <b class='text-lg tracking-tight'>hai / studio</b>
      <div class='mb-6 text-3xl font-semibold text-white'>{m.ui_title()}</div>
    </div>
  {/snippet}
  {#if done}
    <div class='space-y-4 text-center'>
      <span class='icon-[tabler--circle-check] size-12 text-success'></span>
      <h2 class='text-xl font-bold'>{m.ui_done()}</h2>
      <Button onclick={() => {
        done = false
        page = { mode: 'login' }
      }}>{m.ui_back()}</Button>
    </div>
  {:else}
    {#key page}
      <AuthPanel embedded config={demoConfig} {actions} initialMode={page.mode} />
    {/key}
  {/if}
  {#snippet footer()}{m.ui_local()}{/snippet}
</AuthShell>
