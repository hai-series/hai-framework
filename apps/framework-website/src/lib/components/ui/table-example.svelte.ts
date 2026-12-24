export function createTaskTables(labels: string[], people: { id: number, name: string }[]) {
  const directions = $state<Record<number, 'asc' | 'desc'>>({})
  const done = $state<Record<string, boolean>>({})
  // 用本地数据模拟分页接口，按请求排序，返回当前页和未分页总数。
  function loader<T extends { name: string, hours: number }>(rows: T[]) {
    return async ({ page, pageSize, sortKey, sortDir, signal }: {
      page: number
      pageSize: number
      sortKey?: string
      sortDir?: 'asc' | 'desc' | null
      signal: AbortSignal
    }) => {
      await new Promise(resolve => setTimeout(resolve, 180))
      signal.throwIfAborted()
      const ordered = [...rows]
      if (sortKey === 'hours' || sortKey === 'name') {
        ordered.sort((a, b) => sortKey === 'name'
          ? a.name.localeCompare(b.name)
          : a.hours - b.hours)
        if (sortDir === 'desc')
          ordered.reverse()
      }
      return {
items: ordered.slice((page - 1) * pageSize, page * pageSize),
total: ordered.length,
}
    }
  }

  const rows = people.map((parent) => {
    const tasks = labels.map((name, id) => ({
      id,
      name,
      hours: (parent.id + 1) * (id + 1),
      get completed() {
        return !!done[`${parent.id}-${id}`]
      },
    }))
    return {
      ...parent,
      get progress() {
        return `${tasks.filter(task => task.completed).length} / ${tasks.length}`
      },
      hours: tasks.reduce((sum, task) => sum + task.hours, 0),
      tasks,
      loadTasks: loader(tasks),
    }
  })
  function toggle(parent: number, id: number) {
    const key = `${parent}-${id}`
    done[key] = !done[key]
  }
  return {
rows,
loadPeople: loader(rows),
toggle,
directions,
}
}
