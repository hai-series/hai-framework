<script lang='ts'>
  import { Button, Input, SettingsLayout, Switch, ThemeToggle } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let active = $state('account')
  let name = $state('Yuki')
  let notifications = $state(true)
  let theme = $state('light')
  let saved = $state(false)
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

<div class='min-h-96 bg-base-100 p-5 text-base-content' data-theme={theme}>
  <SettingsLayout title={m.ui_settings()} {sections} {active} onselect={(id) => {
    active = id
    saved = false
  }}>
    <div class='space-y-6 rounded-xl border border-base-300 p-5'>
      {#if active === 'account'}
        <label class='grid gap-2'>{m.ui_name()}<Input bind:value={name} /></label>
      {:else if active === 'alerts'}
        <Switch label={m.ui_notes()} bind:checked={notifications} />
      {:else}
        <ThemeToggle currentTheme={theme} onchange={value => theme = value} />
      {/if}
      <div class='flex items-center gap-4'>
        <Button variant='primary' onclick={() => saved = true}>{m.ui_save()}</Button>
        {#if saved}<span role='status' class='text-success'>{m.ui_done()}</span>{/if}
      </div>
    </div>
  </SettingsLayout>
</div>
