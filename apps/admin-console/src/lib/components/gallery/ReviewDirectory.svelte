<script lang='ts'>
  import type { TreeNode } from '@h-ai/ui'
  import { Button, Combobox, DataTable, Drawer, FormField, MasterDetail, Popover, Tabs, TreeView } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const nodes: TreeNode[] = $derived([
    {
      id: 'orders',
      label: m.gallery_review_order(),
      children: [
        {
          id: 'checkout',
          label: m.gallery_review_checkout(),
        },
        {
          id: 'shipping',
          label: m.gallery_review_shipping(),
        },
      ],
    },
    {
      id: 'service',
      label: m.gallery_review_service(),
      children: [
        {
          id: 'refund',
          label: m.gallery_review_refund(),
          children: [
            {
              id: 'approval',
              label: m.gallery_review_approval(),
            },
          ],
        },
        {
          id: 'returns',
          label: m.gallery_review_return(),
        },
      ],
    },
    {
      id: 'members',
      label: m.gallery_review_account(),
      children: [
        {
          id: 'profile',
          label: m.gallery_review_profile(),
        },
        {
          id: 'notice',
          label: m.gallery_review_notice(),
        },
      ],
    },
  ])
  const options = $derived([
    m.gallery_review_rule1(),
    m.gallery_review_rule2(),
    m.gallery_review_rule3(),
    m.gallery_review_rule4(),
  ]
    .map((label, index) => ({ label, value: `R-00${index + 1}` })))
  const history = [
    {
      version: 'v2.6.0',
      rules: ['R-001', 'R-003'],
    },
    {
      version: 'v2.5.1',
      rules: ['R-001', 'R-004'],
    },
    {
      version: 'v2.4.0',
      rules: ['R-002'],
    },
  ]
  const branches = [
    'main',
    'release/2.6',
    'release/2.5',
    'feature/checkout',
  ]
  const tags = history.map(row => row.version)
  let versionOpen = $state(false)
  let historyOpen = $state(false)
  let search = $state('')
  let selected = $state<string>()
  let expanded = $state(['orders', 'service', 'refund'])
  const drafts = $state<Record<string, { baseline: string, rules: string[] }>>({})
  const current = $derived(nodes.flatMap(node => [
    node,
    ...node.children?.flatMap(child => [
      child,
      ...child.children ?? [],
    ]) ?? [],
  ]).find(node => node.id === selected))
  const draft = $derived(selected ? drafts[selected] : undefined)

  function open(id: string) {
    drafts[id] ??= {
      baseline: 'main',
      rules: ['R-001', 'R-002', 'R-003'],
    }
  }

  function restore(version: string, rules: string[]) {
    if (selected) {
      drafts[selected] = {
        baseline: version,
        rules: [...rules],
      }
    }
    historyOpen = false
  }
</script>

<MasterDetail data-testid='review-directory' active={!!current} onback={() => selected = undefined} class='h-[26rem]'>
  {#snippet list()}
    <TreeView class='p-3' {nodes} searchable bind:expanded bind:selected onselect={open}>
      {#snippet item(node, active)}
        <span class={node.children ? 'icon-[tabler--folder] size-4 shrink-0' : 'icon-[tabler--box] size-4 shrink-0 text-primary'} aria-hidden='true'></span>
        <span class={[
          'ml-1 min-w-0 wrap-anywhere',
          { 'font-medium': active },
        ]}>{node.label}</span>
      {/snippet}
    </TreeView>
  {/snippet}
  {#snippet detail()}
    {#if draft && current}
      <div class='space-y-5 p-4 sm:p-6'>
        <div class='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <p class='text-xs text-base-content/65'>{m.gallery_review_draft()}</p>
            <h3 class='mt-1 text-lg font-semibold'>{current.label}</h3>
          </div>
          <Button variant='outline' size='sm' onclick={() => historyOpen = true}>
            <span class='icon-[tabler--history] size-4' aria-hidden='true'></span>{m.gallery_review_versions()}
          </Button>
        </div>
        <div class='flex flex-wrap items-center justify-between gap-2 border-y border-base-content/10 py-3 text-sm'>
          <span>{m.gallery_review_baseline()}</span>
          <Popover bind:open={versionOpen} ariaLabel={m.gallery_review_baseline()} align='end' nativeTrigger
                   triggerClass='btn btn-sm btn-outline' panelClass='w-72 p-3' onopen={() => search = ''}>
            {#snippet triggerContent()}
              <span class='icon-[tabler--git-branch] size-4' aria-hidden='true'></span>
              {draft?.baseline}<span class='icon-[tabler--chevron-down] size-4' aria-hidden='true'></span>
            {/snippet}
            <Tabs size='sm' active='branch' items={[
              {
                key: 'branch',
                label: m.gallery_review_branch(),
              },
              {
                key: 'tag',
                label: m.gallery_review_tag(),
              },
            ]}>
              {#snippet children({ active })}
                <input class='input input-sm mb-2 w-full' type='search' bind:value={search} aria-label={m.gallery_review_version_search()} placeholder={m.gallery_review_version_search()} />
                {#each (active === 'branch'
                  ? branches
                  : tags).filter(value => value.includes(search.trim())) as version (version)}
                  <button type='button' class='btn btn-sm btn-ghost w-full justify-start font-mono font-normal aria-pressed:bg-primary/10 aria-pressed:text-primary'
                          aria-pressed={version === draft?.baseline} onclick={() => {
                            if (draft)
                              draft.baseline = version
                            versionOpen = false
                          }}>{version}
                  </button>
                {:else}
                  <p class='p-2 text-sm text-base-content/65'>{m.gallery_review_empty()}</p>
                {/each}
              {/snippet}
            </Tabs>
          </Popover>
        </div>
        <div class='space-y-2'>
          <FormField label={m.gallery_review_rules()}>
            <Combobox multiple {options} maxVisibleTags={1} value={draft.rules} placeholder={m.gallery_review_add()}
                      onchange={(value) => {
                        if (draft && Array.isArray(value))
                          draft.rules = value
                      }}>
              {#snippet option(item, checked)}
                <span class={[
                  'flex w-full items-center justify-between gap-3',
                  { 'text-primary': checked },
                ]}>
                  {item.label}<code class='text-xs text-base-content/60'>{item.value}</code>
                </span>
              {/snippet}
            </Combobox>
          </FormField>
          <ul class='grid gap-1.5 pt-1 text-sm'>
            {#each options.filter(option => draft?.rules.includes(option.value)) as rule (rule.value)}
              <li class='flex items-center gap-2'>
                <code class='text-xs text-base-content/65'>{rule.value}</code>{rule.label}
              </li>
            {/each}
          </ul>
        </div>
      </div>
    {/if}
  {/snippet}
</MasterDetail>

<Drawer bind:open={historyOpen} title={m.gallery_review_versions()} width='30rem'>
  <DataTable data={history} keyField='version' columns={[
    {
      key: 'version',
      label: m.gallery_review_version(),
    },
    {
      key: 'rules',
      label: m.gallery_review_rules(),
      render: row => row.rules.join(', '),
    },
  ]}>
    {#snippet actions(row)}
      <Button variant='ghost' size='xs' onclick={() => restore(row.version, row.rules)}>{m.gallery_review_use()}</Button>
    {/snippet}
  </DataTable>
</Drawer>
