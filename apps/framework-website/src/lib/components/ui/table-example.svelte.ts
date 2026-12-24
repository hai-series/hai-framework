export function createTaskTables(labels: string[]) {
  const pages = $state<Record<number, number>>({})
  const directions = $state<Record<number, 'asc' | 'desc'>>({})
  const done = $state<Record<string, boolean>>({})
  const pageSize = 2
  function details(parent: number) {
    return labels.map((name, id) => ({
      id,
      name,
      hours: (parent + 1) * (id + 1),
      completed: !!done[`${parent}-${id}`],
    }))
  }
  function summary<T extends { id: number }>(items: T[]) {
    return items.map((item) => {
      const tasks = details(item.id)
      return {
        ...item,
        progress: `${tasks.filter(task => task.completed).length} / ${tasks.length}`,
        hours: tasks.reduce((sum, task) => sum + task.hours, 0),
      }
    })
  }
  function rows(parent: number) {
    const start = ((pages[parent] ?? 1) - 1) * pageSize
    const tasks = details(parent)
    if (directions[parent] === 'desc')
      tasks.reverse()
    return tasks.slice(start, start + pageSize)
  }
  function sort(parent: number, direction: 'asc' | 'desc') {
    directions[parent] = direction
    pages[parent] = 1
  }
  function toggle(parent: number, id: number) {
    const key = `${parent}-${id}`
    done[key] = !done[key]
  }
  return {
    summary,
    rows,
    sort,
    toggle,
    pages,
    directions,
    pageSize,
    total: labels.length,
  }
}
