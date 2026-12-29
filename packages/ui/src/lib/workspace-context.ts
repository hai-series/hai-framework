/**
 * 工作区导航标题按实例共享，读取 getter 以跟随路由及语言变化。
 * @example 模块内部上下文
 * ```ts
 * const context: WorkspaceContext = { title: '用户管理' }
 * void context
 * ```
 */
export interface WorkspaceContext {
  readonly title: string
}

/**
 * 仅供布局和标题组件协作，不属于公开 API。
 * @example 模块内部上下文
 * ```ts
 * const key: symbol = workspaceContextKey
 * void key
 * ```
 */
export const workspaceContextKey = Symbol('hai-workspace')

/**
 * 向最近的二级导航报告顶栏已占用的宽度，单位为 CSS 像素。
 * @example 模块内部上下文
 * ```ts
 * const key: symbol = workspaceNavigationKey
 * void key
 * ```
 */
export const workspaceNavigationKey = Symbol('hai-workspace-navigation')
