export function createMemberList(host: typeof import('@h-ai/ui').ui, labels: {
  name: string
  title: string
  status: string
  email: string
  statuses: string[]
  created: string
  updated: string
}, minimal = false, timestamps = false) {
  function times(id: number) {
    const date = new Date(Date.UTC(2026, 11, 24, 9, id * 7))
    const display = (time: Date) => time.toISOString().slice(0, 16).replace('T', ' ')
    return {
      created: display(date),
      updated: display(new Date(date.getTime() + 3600000)),
    }
  }
  let nextId = 0
  let members = [
    'Yuki Tanaka',
    'Lin Chen',
    'Sam Lee',
    'Kai Wang',
    'Aki Sato',
    'Ren Ito',
  ].map(name => ({
    ...times(nextId),
    name,
    email: `${name.split(' ')[0]!.toLowerCase()}@example.com`,
    status: labels.statuses[nextId % labels.statuses.length]!,
    id: nextId++,
  }))
  const crud = host.defineCrud<typeof members[number]>({
    name: 'members',
    label: labels.title,
    searchable: !minimal,
    fields: [
      {
        id: 'name',
        type: 'text',
        label: labels.name,
        validation: { required: true },
      },
      {
        id: 'email',
        type: 'email',
        label: labels.email,
        validation: { required: true },
      },
      {
        id: 'status',
        type: 'select',
        label: labels.status,
        filterable: !minimal,
        filterMultiple: true,
        defaultValue: labels.statuses[0],
        options: labels.statuses.map(value => ({ label: value, value })),
      },
      {
        id: 'created',
        type: 'datetime',
        label: labels.created,
        inList: timestamps,
        inCreate: false,
        inEdit: false,
      },
      {
        id: 'updated',
        type: 'datetime',
        label: labels.updated,
        inList: timestamps,
        inCreate: false,
        inEdit: false,
      },
    ],
    api: {
      async list({ search, status, page, pageSize, sortBy, sortDirection }) {
        const query = String(search ?? '').trim().toLowerCase()
        const matches = members.filter(member =>
          (!Array.isArray(status) || !status.length || status.includes(member.status))
          && [member.name, member.email].some(value => value.toLowerCase().includes(query)))
        if (sortBy === 'name') {
          matches.sort((a, b) => a.name.localeCompare(b.name) * (sortDirection === 'desc'
            ? -1
            : 1))
        }
        const size = Number(pageSize)
        const current = Math.min(Number(page), Math.max(1, Math.ceil(matches.length / size)))
        return {
          items: matches.slice((current - 1) * size, current * size),
          total: matches.length,
          page: current,
          pageSize: size,
        }
      },
      async create(input) {
        const member = {
          ...times(nextId),
          id: nextId++,
          name: input.name ?? '',
          email: input.email ?? '',
          status: input.status || labels.statuses[0]!,
        }
        members.unshift(member)
        return member
      },
      async update(id, input) {
        const member = members.find(item => String(item.id) === id)!
        return Object.assign(member, input)
      },
      async remove(id) {
        members = members.filter(item => String(item.id) !== id)
      },
    },
  })
  return {
    crud,
    controller: host.createCrudController(crud, { syncUrl: false }),
  }
}
