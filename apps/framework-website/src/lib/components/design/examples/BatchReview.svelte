<script lang='ts'>
  import { Button, CrudPage, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const rows = ['Mina', 'Sam', 'Yuki', 'Lin'].map((name, index) => ({
    id: index + 1,
    name,
    done: false,
  }))
  let selected = $state<(string | number)[]>([])
  let submitted = $state<string[]>([])
  let failed = $state<string[]>([])
  let failOnce = true
  const crud = ui.defineCrud<typeof rows[number]>({
    name: 'member-review',
    label: m.ui_members(),
    searchable: true,
    defaultPageSize: 2,
    fields: [
      {
        id: 'name',
        type: 'text',
        label: m.ui_name(),
      },
      {
        id: 'done',
        type: 'boolean',
        label: m.ui_status(),
        render: value => value
          ? m.design_review_done()
          : m.design_wait_review(),
      },
    ],
    api: {
      async list({ search, page, pageSize }) {
        const term = String(search ?? '').trim().toLowerCase()
        const matches = rows.filter(row => row.name.toLowerCase().includes(term))
        const size = Number(pageSize)
        const start = (Number(page) - 1) * size
        return {
          items: matches.slice(start, start + size),
          total: matches.length,
          page: Number(page),
          pageSize: size,
        }
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })
  const pending = $derived(rows.filter(row => selected.includes(row.id) && !row.done))

  async function review() {
    // 模拟逐项回执。实际提交选中的 ID，由服务端逐项校验并返回结果。
    const targets = pending
    submitted = targets.map(row => row.name)
    const retry = targets.filter(row => failOnce && row.id === 2)
    for (const row of targets) {
      if (!retry.includes(row))
        row.done = true
    }
    if (retry.length)
      failOnce = false
    failed = retry.map(row => row.name)
    selected = retry.map(row => row.id)
    await controller.reload()
  }
</script>

<div class='flex max-h-[32rem] flex-col gap-2 p-3'>
  <CrudPage {crud} data={controller.data} nav={controller.nav} loaded={controller.loaded}
            loading={controller.loading} error={controller.error} onRetry={controller.reload}
            selection='multiple' bind:selectedKeys={selected} isRowSelectable={row => !row.done}
            showHeader={false} rowClickDetail={false} tablePreferencesKey=''>
    {#snippet batchActions()}
      <Button size='sm' variant='primary' disabled={!pending.length || controller.loading}
              onclick={review}>{m.design_batch_review()}</Button>
      <span class='text-sm'>{pending.map(row => row.name).join(' · ')}</span>
    {/snippet}
  </CrudPage>
  <div role='status' class='text-sm'>
    {#if submitted.length}
      <p>{m.design_last_batch()} · {submitted.join(' · ')}</p>
      {#if failed.length}
        <p>{m.design_retry_only()} · {failed.join(' · ')}</p>
      {:else}
        <p>{m.design_review_done()}</p>
      {/if}
    {/if}
  </div>
</div>
