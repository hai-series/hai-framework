import type { CodeWorkspaceFile, CodeWorkspaceFolder, CodeWorkspaceSearchHit, CodeWorkspaceSource } from '@h-ai/ui/components/scenes/code/index'

// 文件仅供工作区读取和检索，不运行其中的代码。
export function createProject(note: string, readme?: string) {
  const folder: CodeWorkspaceFolder = { kind: 'folder', id: 'src', name: 'src' }
  const range = {
    startLine: 6,
    startColumn: 14,
    endLine: 6,
    endColumn: 22,
  }
  const guide: CodeWorkspaceFile = {
    node: { kind: 'file', id: 'README.md', name: 'README.md' },
    language: 'markdown',
    text: readme ?? `# README\n\n${note}`,
  }
  const files: CodeWorkspaceFile[] = [
    {
      node: { kind: 'file', id: 'src/paging.ts', name: 'paging.ts' },
      language: 'typescript',
      text: [
        'export interface Page<T> {',
        '  rows: T[]',
        '  total: number',
        '}',
        '',
        'export const pageSize = 20',
        '',
        'export function paginate<T>(items: T[], page: number) {',
        '  const offset = Math.max(0, page - 1) * pageSize',
        '  const rows = items.slice(offset, offset + pageSize)',
        '  const result: Page<T> = { rows, total: items.length }',
        '  const pages = Math.ceil(result.total / pageSize)',
        '',
        '  return { ...result, page, pages, pageSize, hasNext: page < pages, hasPrevious: page > 1 }',
        '}',
      ].join('\n'),
      annotations: [
        {
          label: note,
          range,
          tone: 'info',
          display: 'both',
          hoverText: note,
        },
      ],
    },
    {
      node: { kind: 'file', id: 'src/index.ts', name: 'index.ts' },
      language: 'typescript',
      text: 'import { paginate, pageSize } from \'./paging\'\n\nconst users = [\'Yuki\', \'Lin\', \'Sam\']\nexport const firstPage = paginate(users.slice(0, pageSize), 1)',
    },
    {
      node: { kind: 'file', id: 'settings.json', name: 'settings.json' },
      language: 'json',
      text: '{\n  "pageSize": 20,\n  "sort": "name"\n}',
    },
    guide,
  ]
  const ancestors = (id: string) => id.startsWith('src/')
    ? [folder]
    : []
  const source: CodeWorkspaceSource = {
    listChildren: parent => parent
      ? files.slice(0, 2).map(file => file.node)
      : [folder, files[2].node, guide.node],
    readFile: node => files.find(file => file.node.id === node.id)!,
    search({ mode, query }) {
      const hits: CodeWorkspaceSearchHit[] = []
      for (const { node, text } of files) {
        const hit = {
          node,
          ancestors: ancestors(node.id),
        }
        if (mode === 'files') {
          if (node.id.toLowerCase().includes(query.toLowerCase()))
            hits.push(hit)
          continue
        }
        text.split('\n').forEach((line, i) => {
          const column = line.toLowerCase().indexOf(query.toLowerCase())
          if (column >= 0) {
            hits.push({
              ...hit,
              preview: line.trim(),
              range: {
                startLine: i + 1,
                endLine: i + 1,
                startColumn: column + 1,
                endColumn: column + query.length + 1,
              },
            })
          }
        })
      }
      return { hits }
    },
  }
  const initialFile = readme ? guide.node : files[0].node
  const initialAncestors = ancestors(initialFile.id)
  // 仅更新本页的示例文件，关闭重开和工作区搜索均可读到新内容。
  const markdown = readme
    ? {
        onchange(file: CodeWorkspaceFile, text: string) {
          if (file.node.id === guide.node.id)
            guide.text = text
        },
      }
    : undefined
  return {
    source,
    markdown,
    initialFile,
    initialAncestors,
    target: { node: initialFile, ancestors: initialAncestors, range },
  }
}
