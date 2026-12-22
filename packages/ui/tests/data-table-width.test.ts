import { render } from 'svelte/server'
import { describe, expect, it, vi } from 'vitest'
import DataTable from '../src/lib/components/compounds/DataTable.svelte'
import Drawer from '../src/lib/components/compounds/Drawer.svelte'

describe('data table 列宽', () => {
  it('显式 4rem 宽度不应被默认最小列宽覆盖', () => {
    const { body } = render(DataTable, {
      props: {
        data: [
          { id: 'asset_1', name: 'this-is-a-very-long-asset-file-name.png' },
        ],
        columns: [
          { key: 'name', label: '名称', width: '4rem' },
        ],
        keyField: 'id',
      },
    })

    const columnStyle = 'width: min(4rem, 20vw); min-width: 0; max-width: min(4rem, 20vw);'
    expect(body.split(columnStyle)).toHaveLength(3)
    expect(body).toContain('class="block min-w-0 truncate" style="max-width: min(4rem, 20vw);" title="this-is-a-very-long-asset-file-name.png"')
  })

  it('配置列点击回调时应渲染可访问的单元格按钮', () => {
    const { body } = render(DataTable, {
      props: {
        data: [
          { id: 'asset_1', title: '安全公告' },
        ],
        columns: [
          {
            key: 'title',
            label: '标题',
            onclick: () => undefined,
          },
        ],
        keyField: 'id',
      },
    })

    expect(body).toContain('<button type="button"')
    expect(body).toContain('title="安全公告"')
  })

  it('保留普通数字并格式化带 At 或 _at 后缀的时间戳', () => {
    const timestamp = Date.UTC(2030, 0, 1)
    const { body } = render(DataTable, {
      props: {
        data: [
          {
            id: 'row',
            rate: 95,
            createdAt: timestamp,
            updated_at: timestamp,
          },
        ],
        columns: [
          { key: 'rate', label: 'Rate' },
          { key: 'createdAt', label: 'Created' },
          { key: 'updated_at', label: 'Updated' },
        ],
        keyField: 'id',
      },
    })

    expect(body).toContain('title="95"')
    expect(body.split(`title="${new Date(timestamp).toLocaleString()}"`)).toHaveLength(3)
  })

  it('可调整宽度的横向抽屉应渲染拖动手柄', () => {
    const { body } = render(Drawer, {
      props: {
        open: true,
        position: 'right',
        resizable: true,
        widthStorageKey: 'drawer-test-width',
      },
    })

    expect(body).toContain('data-drawer-resize-handle')
    expect(body).toContain('aria-label="调整抽屉宽度"')
  })
})

it('服务端渲染按声明顺序输出表头，不读取浏览器偏好或触发受控排序', () => {
  const getItem = vi.fn()
  const onsort = vi.fn()
  vi.stubGlobal('localStorage', { getItem })
  try {
    const { body } = render(DataTable, {
      props: {
        data: [],
        columns: [
          { key: 'name', label: 'Name', sortable: true },
          { key: 'score', label: 'Score' },
        ],
        keyField: 'id',
        preferencesKey: 'people',
        onsort,
      },
    })
    expect(body).toMatch(/Name[\s\S]+Score/)
    expect(body).toContain('aria-label="列设置"')
    expect(getItem).not.toHaveBeenCalled()
    expect(onsort).not.toHaveBeenCalled()
  }
  finally {
    vi.unstubAllGlobals()
  }
})
