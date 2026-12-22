// @vitest-environment jsdom
import type { CodeWorkspaceSearchPage, CodeWorkspaceSearchQuery, CodeWorkspaceSource } from '../src/lib/components/scenes/code/code-types.js'
import { flushSync, mount, unmount } from 'svelte'
import { expect, it, vi } from 'vitest'
import CodeWorkspace from '../src/lib/components/scenes/code/CodeWorkspace.svelte'
import { uiM } from '../src/lib/messages.js'

class PaginatedSource implements CodeWorkspaceSource {
  #secondPage: CodeWorkspaceSearchPage = {
    hits: [
      {
        node: { id: 'second', kind: 'file', name: 'second-result.ts' },
      },
    ],
  }

  #attempts = 0

  listChildren() {
    return []
  }

  readFile() {
    return { text: '' }
  }

  search(query: CodeWorkspaceSearchQuery): CodeWorkspaceSearchPage {
    if (query.cursor === 'page-2') {
      if (this.#attempts++ === 0)
        throw new Error('Temporary search failure')
      return this.#secondPage
    }
    return {
      hits: [
        {
          node: { id: 'first', kind: 'file', name: 'first-result.ts' },
        },
      ],
      nextCursor: 'page-2',
    }
  }
}

it('搜索分页及重试均使用同一个数据源实例和游标', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const target = document.body.appendChild(document.createElement('div'))
  const source = new PaginatedSource()
  const search = vi.spyOn(source, 'search')
  const component = mount(CodeWorkspace, {
    target,
    props: { source },
  })
  const button = (key: string) => [
    ...target.querySelectorAll('button'),
  ].find(item => item.textContent?.trim() === uiM(key))!
  try {
    flushSync()
    button('code_findFiles').click()
    flushSync()
    const query = target.querySelector<HTMLInputElement>('input[type="search"]')!
    query.value = 'result'
    query.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.waitFor(() => expect(target.textContent).toContain('first-result.ts'))

    button('code_more').click()
    await vi.waitFor(() => expect(target.textContent).toContain(uiM('code_searchFailed')))
    button('code_retry').click()
    await vi.waitFor(() => expect(target.textContent).toContain('second-result.ts'))
    expect(target.textContent).toContain('first-result.ts')
    expect(search.mock.calls.map(([query]) => query)).toEqual([
      { mode: 'files', query: 'result' },
      { mode: 'files', query: 'result', cursor: 'page-2' },
      { mode: 'files', query: 'result', cursor: 'page-2' },
    ])
  }
  finally {
    await unmount(component)
    target.remove()
    vi.unstubAllGlobals()
  }
})

it('外部定位优先于初始文件，版本不符时不向宿主报告旧范围', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const target = document.body.appendChild(document.createElement('div'))
  const source = {
    listChildren: () => [],
    readFile: vi.fn(() => ({ text: 'Ready', version: 'v2' })),
  }
  const onlocationchange = vi.fn()
  const component = mount(CodeWorkspace, {
    target,
    props: {
      source,
      onlocationchange,
      initialFile: { kind: 'file', id: 'a', name: 'a.ts' },
      target: {
        node: {
          kind: 'file',
          id: 'b',
          name: 'b.ts',
          version: 'v1',
        },
        range: {
          startLine: 1,
          startColumn: 1,
          endLine: 1,
          endColumn: 5,
        },
      },
    },
  })
  try {
    flushSync()
    await vi.waitFor(() => expect(target.textContent).toContain(uiM('code_staleLocation')))
    expect(source.readFile).toHaveBeenCalledOnce()
    expect(onlocationchange).toHaveBeenLastCalledWith(expect.objectContaining({ version: 'v2' }), null)
    flushSync(() => target.querySelector<HTMLButtonElement>('.close-tab')!.click())
    expect(onlocationchange).toHaveBeenLastCalledWith(null, null)
  }
  finally {
    await unmount(component)
    target.remove()
    vi.unstubAllGlobals()
  }
})
