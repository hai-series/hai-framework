import type { Component } from 'svelte'
import type { Values } from './examples.js'

// 仅导入公开分组。基础控件预览无需拉取编辑器、图表及工作区依赖。
const groups: Record<string, () => Promise<Record<string, unknown>>> = {
  primitives: () => import('@h-ai/ui/components/primitives/index'),
  compounds: () => import('@h-ai/ui/components/compounds/index'),
  acp: () => import('@h-ai/ui/acp'),
  ai: () => import('@h-ai/ui/components/scenes/ai/index'),
  app: () => import('@h-ai/ui/components/scenes/app/index'),
  charts: () => import('@h-ai/ui/components/scenes/charts/index'),
  code: () => import('@h-ai/ui/components/scenes/code/index'),
  crud: () => import('@h-ai/ui/components/scenes/crud/index'),
  crypto: () => import('@h-ai/ui/components/scenes/crypto/index'),
  error: () => import('@h-ai/ui/components/scenes/error/index'),
  guide: () => import('@h-ai/ui/components/scenes/guide/index'),
  iam: () => import('@h-ai/ui/components/scenes/iam/index'),
  storage: () => import('@h-ai/ui/components/scenes/storage/index'),
  tools: () => import('@h-ai/ui/components/scenes/tools/index'),
}

export async function loadExample(entry: string, name: string) {
  const needsHost = [
    'CrudPage',
    'GuideHost',
    'HelpCenter',
    'SessionRecoveryDialog',
    'ToastContainer',
    'MessageContainer',
    'MessageBoxContainer',
  ].includes(name)
  const [host, components, ui] = await Promise.all([
    import('./Preview.svelte'),
    groups[entry](),
    needsHost
      ? import('./preview-host.js').then(({ ui }) => ui)
      : undefined,
  ])
  const component = components[name]
  if (typeof component !== 'function')
    throw new TypeError(`Missing component in preview: ${name}`)
  return { Preview: host.default, ui, Demo: component as Component<Values> }
}
