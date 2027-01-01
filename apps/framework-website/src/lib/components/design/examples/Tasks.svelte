<script lang='ts'>
  import { Button, DataTable } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const people = $state(['Mina', 'Sam'].map((name, id) => ({
    id,
    name,
    tasks: [
      m.ui_design(),
      m.ui_release(),
    ].map((label, key) => ({ key, label, done: false })),
  })))
</script>

<div class='p-3'>
  <DataTable data={people} keyField='id' columns={[
    {
      key: 'name',
      label: m.ui_name(),
    },
    {
      key: 'tasks',
      label: m.ui_tasks(),
    },
  ]}>
    {#snippet cell(row, key)}
      {#if key === 'tasks'}{row.tasks.filter(task => task.done).length} / {row.tasks.length}
      {:else}{row.name}{/if}
    {/snippet}
    {#snippet rowDetail(person)}
      {#each person.tasks as task (task.key)}
        <div class='flex items-center justify-between gap-2 p-2'>
          <span class={{ 'line-through': task.done }}>{task.label}</span>
          <Button variant='outline' size='sm' onclick={() => task.done = !task.done}>
            {task.done
              ? m.ui_table_undo()
              : m.ui_table_done()}
          </Button>
        </div>
      {/each}
    {/snippet}
  </DataTable>
</div>
