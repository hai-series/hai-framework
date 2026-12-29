import type { DataAttributes } from '../../../types.js'

/**
 * 二级导航中的页面或分组。页面使用应用已解析的唯一地址，分组可继续包含页面和子组。
 * @example
 * ```ts
 * import type { WorkspaceNavigationItem } from '@h-ai/ui'
 * const items: WorkspaceNavigationItem[] = [{ label: '账号', children: [{ label: '用户', href: '/users' }] }]
 * void items
 * ```
 */
export type WorkspaceNavigationItem = DataAttributes & { label: string } & (
  | { href: string, children?: never }
  | { children: readonly WorkspaceNavigationItem[], href?: never }
)
