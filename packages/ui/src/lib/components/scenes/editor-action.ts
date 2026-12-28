import type { Size } from '../../types.js'
import { uiM } from '../../messages.js'
import { notifyWarning } from '../../toast.svelte.js'

// 高度沿用表单控件的档位，图标沿用 IconButton 的八档尺寸，单位为 rem。小地图宽度上限使用 CSS 像素。
const sizes: Record<Size, [height: number, font: number, icon: number, minimap: number]> = {
  'xs': [2, 0.75, 0.75, 44],
  'sm': [2.25, 0.875, 1, 56],
  'md': [2.5, 0.875, 1.25, 68],
  'lg': [3, 1, 1.5, 80],
  'xl': [3.5, 1.125, 1.75, 92],
  '2xl': [3.5, 1.125, 2, 104],
  '3xl': [3.5, 1.125, 2.25, 116],
  '4xl': [3.5, 1.125, 2.5, 128],
}

/**
 * 文档、纯文本和 Monaco 按同一档位限制小地图宽度。
 *
 * @example 模块内部上下文
 * ```ts
 * const width = minimapWidth('sm')
 * ```
 */
export function minimapWidth(size: Size = 'md') {
  return (sizes[size] ?? sizes.md)[3]
}

/**
 * 只给操作区设置尺寸变量，保留未指定尺寸时各组件原有的布局。
 *
 * @example 模块内部上下文
 * ```ts
 * const style = editorActionStyle('sm')
 * ```
 */
export function editorActionStyle(size?: Size) {
  if (!size || !sizes[size])
    return undefined
  const [height, font, icon] = sizes[size]
  return `--hai-editor-height:${height}rem;--hai-editor-font:${font}rem;--hai-editor-icon:${icon}rem;--hai-editor-gap:${height / 6}rem`
}

/**
 * 让表格行高跟随控件高度，单元格换行时仍能自然增高。
 *
 * @example 模块内部上下文
 * ```ts
 * const style = editorTableStyle('sm')
 * ```
 */
export function editorTableStyle(size?: Size) {
  if (!size || !sizes[size])
    return undefined
  const [height, font] = sizes[size]
  return `--hai-table-height:${height}rem;--hai-table-font:${font}rem;--hai-table-padding:${(height - 1.5 * font) / 2}rem ${height / 3}rem`
}

/**
 * 统一处理自定义操作的同步异常和异步拒绝，不把宿主错误中的文档内容展示给用户。
 *
 * @example 模块内部上下文
 * ```ts
 * await runEditorAction(() => document.getSelection()?.removeAllRanges())
 * ```
 */
export async function runEditorAction(run: () => void | Promise<void>) {
  try {
    await run()
  }
  catch {
    notifyWarning(uiM('editor_actionFailed'))
  }
}
