<script lang='ts'>
  import { Button, Input, SettingsLayout, Switch, ThemeToggle } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const { panel }: { panel?: string } = $props()
  let active = $state('account')
  let name = $state('Yuki')
  let notifications = $state(true)
  let theme = $state('light')
  let saved = $state('')
  const sections = [
    {
      id: 'account',
      label: m.ui_account(),
      icon: 'icon-[tabler--user]',
    },
    {
      id: 'theme',
      label: m.ui_theme(),
      icon: 'icon-[tabler--palette]',
    },
    {
      id: 'alerts',
      label: m.ui_notice(),
      icon: 'icon-[tabler--bell]',
    },
  ]
</script>

{#snippet form(selected: string)}
  <div class='w-full min-w-0 space-y-6' oninput={() => saved = ''}>
    {#if selected === 'account'}
      <label class='grid gap-2'>{m.ui_name()}<Input bind:value={name} /></label>
    {:else if selected === 'alerts'}
      <Switch label={m.ui_notes()} bind:checked={notifications} />
    {:else}
      <ThemeToggle currentTheme={theme} onchange={value => theme = value} />
    {/if}
    <div class='flex items-center gap-4'>
      <Button variant='primary' onclick={() => saved = selected}>{m.ui_save()}</Button>
      {#if saved === selected}<span role='status' class='text-success'>{m.ui_done()}</span>{/if}
    </div>
  </div>
{/snippet}

{#if panel}
  <div class='w-full' data-theme={theme}>{@render form(panel)}</div>
{:else}
  <SettingsLayout data-theme={theme} class='min-h-96 bg-base-100 px-5 pt-5 text-base-content'
                  title={m.ui_settings()} {sections} {active} onselect={(id) => {
                    active = id
                    saved = ''
                  }}>
    <div class='mb-5 rounded-xl border border-base-300 p-5 @min-[680px]:ms-3'>{@render form(active)}</div>
  </SettingsLayout>
{/if}
