<script lang='ts'>
  import type { CodeWorkspaceFile } from '@h-ai/ui'
  import { CodeWorkspace } from '@h-ai/ui'

  const files: CodeWorkspaceFile[] = [
    {
      node: { kind: 'file', id: 'index', name: 'index.ts' },
      language: 'typescript',
      text: 'export const pageSize = 20',
    },
    {
      node: { kind: 'file', id: 'view', name: 'view.ts' },
      language: 'typescript',
      text: 'export const formats = ["grid", "table", "list"]',
    },
  ]
</script>

<div class='h-[26rem] min-w-0'>
  <CodeWorkspace initialFile={files[0].node} source={{
    listChildren: () => files.map(file => file.node),
    readFile: node => files.find(file => file.node.id === node.id)!,
  }} />
</div>
