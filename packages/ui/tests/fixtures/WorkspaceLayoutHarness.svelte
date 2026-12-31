<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { PageHeader } from '../../src/lib/components/compounds/index.js'
  import { SettingsLayout, WorkspaceLayout, WorkspaceLink, WorkspaceSidebar } from '../../src/lib/components/scenes/app/index.js'
  import { CrudPage, ui } from '../../src/lib/components/scenes/crud/index.js'

  const { mode = 'header' }: { mode?: 'header' | 'crud' | 'settings' | 'directory' | 'legacy' | 'selection' } = $props()
  let title = $state('Records')
  const crud = ui.defineCrud({
    name: 'records',
    label: 'Records',
    fields: [
      {
        id: 'name',
        label: 'Name',
        type: 'text',
        inList: true,
      },
    ],
    searchable: false,
    api: {
      list: async () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      }),
      create: async () => ({ id: 'new', name: 'Created' }),
    },
  })
</script>

<button type='button' onclick={() => {
  title = title === 'Records'
    ? 'Other'
    : 'Records'
}}>Switch navigation</button>
{#snippet subpages()}
  <nav aria-label='Sections'><a href='/records' aria-current='page'>Records</a></nav>
{/snippet}
{#if mode === 'directory'}
  <WorkspaceSidebar data-testid='primary'>
    {#snippet header()}Console{/snippet}
    <nav aria-label='Primary'><a href='/records' aria-current='true'>Team</a></nav>
    {#snippet footer()}Account{/snippet}
  </WorkspaceSidebar>
{/if}
<WorkspaceLayout {title} navigation={mode === 'directory'
  ? subpages
  : undefined}>
  {#if mode === 'header'}
    <PageHeader title='Records' description='Record details'>
      {#snippet actions()}<button type='button'>Export</button>{/snippet}
    </PageHeader>
  {:else if mode === 'settings'}
    <SettingsLayout title='Records' description='Record details'><button type='button'>Export</button></SettingsLayout>
  {:else if mode === 'directory' || mode === 'legacy' || mode === 'selection'}
    <WorkspaceLink href='/profile' label='Profile' description='Edit account' layout='tile' />
    {#snippet legacy(item: Record<string, unknown>)}<p class='legacy'>{String(item.name)}</p>{/snippet}
    {#snippet record(item: Record<string, unknown>, actions: Snippet, openDetail: (() => void) | undefined)}
      <article>
        <button type='button' onclick={openDetail}>{String(item.name)}</button>
        {@render actions()}
      </article>
    {/snippet}
    <CrudPage
      {crud}
      card={mode === 'legacy'
        ? legacy
        : record}
      cardFields={[]}
      responsiveCards={mode !== 'legacy'}
      selection={mode === 'selection'
        ? 'multiple'
        : undefined}
      data={{
        items: [
          { id: '1', name: 'Aki' },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      }}
    />
  {:else}
    <CrudPage {crud} data={{
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    }}>
      {#snippet headerActions()}<button type='button'>Import</button>{/snippet}
    </CrudPage>
  {/if}
  {#snippet footer()}Build v1{/snippet}
</WorkspaceLayout>
