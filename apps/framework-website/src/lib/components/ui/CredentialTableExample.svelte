<script lang='ts'>
  import type { Values } from './examples.js'
  import { DataTable, Pagination, TableToolbar } from '@h-ai/ui/components/compounds/index'
  import { untrack } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    properties: Values
    update: (key: string, value: unknown) => void
    report: (event: string) => void
  }
  const { properties, report, update }: Props = $props()
  // 只演示草稿、已提交条件和翻页之间的关系，不连接凭证库。
  const records = [
    { id: 'office', service: 'ldap' },
    { id: 'reports', service: 'postgresql' },
    { id: 'reports-backup', service: 'postgresql' },
    { id: 'reports-ci', service: 'gitlab' },
    { id: 'staff', service: 'ldap' },
  ]
  const columns = [
    {
      key: 'id',
      label: m.ui_credential_id(),
    },
    {
      key: 'service',
      label: m.ui_credential_service(),
    },
  ]
  const pageSize = 2
  let page = $state(1)
  const filterValues = $derived(properties.filterValues as Values)
  function selectedServices() {
    const value = filterValues.service
    return Array.isArray(value)
      ? value.map(String)
      : value
      ? [
        String(value),
      ]
      : []
  }
  let applied = $state({
    keyword: '',
    services: untrack(selectedServices),
  })
  const matches = $derived(records.filter((row) => {
    const serviceMatches = !applied.services.length || applied.services.includes(row.service)
    return serviceMatches && row.id.includes(applied.keyword)
  }))
  function search(keyword: string) {
    applied = {
      keyword: keyword.trim().toLowerCase(),
      services: selectedServices(),
    }
    page = 1
    report('onsearch')
  }
  function reset() {
    applied = { keyword: '', services: [] }
    page = 1
    report('onclearfilters')
  }
</script>

<TableToolbar {...properties} bind:filterValues={() => filterValues, value => update('filterValues', value)} resultCount={matches.length}
              onsearch={search} onclearfilters={reset} onfilterchange={() => report('onfilterchange')} />
<!-- hai-allow CRUD001 -- 官网演示 DataTable 与凭证操作插槽的独立用法，数据来自内存样例 -->
<DataTable class='my-3' {columns} keyField='id' data={matches.slice((page - 1) * pageSize, page * pageSize)} density='compact' />
<Pagination {page} {pageSize} total={matches.length} size='xs' showTotal={false} onchange={next => page = next} />
