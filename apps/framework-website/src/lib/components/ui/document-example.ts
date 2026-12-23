/** 仅用于示例中的纯文本标题、段落。输入时保留光标，离开正文再更新源文。 */
export function documentInput(commit: (markdown: string) => void, unsupported: (value: boolean) => void) {
  let edited: HTMLElement | undefined
  return {
    onpreviewinput(event: Event) {
      if (event.currentTarget instanceof HTMLElement)
        edited = event.currentTarget
    },
    onpreviewblur() {
      if (!edited)
        return
      const nodes = Array.from(edited.childNodes)
      edited = undefined
      const blocks: string[] = []
      for (const node of nodes) {
        if (node.nodeType === Node.COMMENT_NODE)
          continue
        if (node instanceof HTMLElement && (!/^(?:H[1-6]|P|DIV|BR)$/.test(node.tagName) || node.querySelector(':not(br)'))) {
          unsupported(true)
          return
        }
        const text = node instanceof HTMLElement
          ? Array.from(node.childNodes, child => child.nodeName === 'BR'
              ? '\n'
              : child.textContent).join('').trim()
          : node.textContent?.trim()
        if (!text)
          continue
        const heading = /^H([1-6])$/.exec(node.nodeName)
        const prefix = heading
          ? `${'#'.repeat(Number(heading[1]))} `
          : ''
        // 避免把用户输入的标记当作图片、链接或内嵌标签。
        blocks.push(prefix + text.replace(/[\\\x60*_{}[\]()<>#+!~|]/g, '\\$&'))
      }
      unsupported(false)
      commit(blocks.join('\n\n'))
    },
  }
}
