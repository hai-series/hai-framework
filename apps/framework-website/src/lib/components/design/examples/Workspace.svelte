<script lang='ts'>
  import { Avatar, Button, Input, Switch, WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const sections = [
    {
      label: m.ui_account(),
      href: '#account',
    },
    {
      label: m.ui_notice(),
      href: '#notifications',
    },
  ]
  let settings = $state(true)
  let current = $state('#account')
  let name = $state('Yuki')
  let enabled = $state(true)
</script>

<div class='@container'>
  <div class='flex min-h-72 flex-col @min-[36rem]:flex-row'>
    <div class='flex shrink-0 flex-wrap gap-2 bg-base-200 p-2 @min-[36rem]:flex-col'>
      <Button variant={settings ? 'primary' : 'ghost'} onclick={() => settings = true}>{m.ui_settings()}</Button>
      <Button variant={settings ? 'ghost' : 'primary'} onclick={() => settings = false}>{m.ui_members()}</Button>
    </div>
    <WorkspaceNavigation items={settings
      ? sections
      : []} label={m.ui_settings()} mode='vertical' {current} onselect={href => current = href}>
      {#snippet children(navigation)}
        <WorkspaceLayout {navigation} title={settings
          ? m.ui_settings()
          : m.ui_members()}>
          {#if !settings}
            {#each [name, 'Mina', 'Lin'] as person, i (i)}
              <div class='flex items-center gap-3 border-b border-base-300 py-2'><Avatar size='sm' name={person} />{person}</div>
            {/each}
          {:else if current === '#account'}
            <label class='grid gap-2'>{m.ui_name()}<Input bind:value={name} /></label>
          {:else}
            <Switch label={m.ui_notes()} bind:checked={enabled} />
          {/if}
        </WorkspaceLayout>
      {/snippet}
    </WorkspaceNavigation>
  </div>
</div>
