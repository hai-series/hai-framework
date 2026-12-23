// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { expect, it } from 'vitest'
import Breadcrumb from '../src/lib/components/compounds/Breadcrumb.svelte'
import Avatar from '../src/lib/components/primitives/Avatar.svelte'
import Progress from '../src/lib/components/primitives/Progress.svelte'

it.each([
  {
    value: 67,
    step: 10,
    max: 100,
    expected: 60,
  },
  {
    value: 0.3,
    step: 0.1,
    max: 1,
    expected: 0.3,
  },
  {
    value: 23,
    step: 5,
    max: 23,
    expected: 23,
  },
  {
    value: 70,
    step: 0,
    max: 100,
    expected: 70,
  },
])('进度和标签同步按步长显示 $value / $max', async ({ value, step, max, expected }) => {
  const target = document.createElement('div')
  const component = mount(Progress, {
    target,
    props: {
      value,
      step,
      max,
      showLabel: true,
      striped: true,
      animated: true,
    },
  })
  try {
    flushSync()
    expect(target.querySelector('progress')?.value).toBeCloseTo(expected)
    expect(target.textContent).toContain(`${Math.round(expected / max * 100)}%`)
  }
  finally {
    await unmount(component)
  }
})

it('无图头像优先使用占位文字，图片优先于文字', async () => {
  const target = document.createElement('div')
  const props = { name: 'Yuki Lin', placeholder: '访客', ring: true }
  const fallback = mount(Avatar, { target, props })
  const image = mount(Avatar, {
    target,
    props: { ...props, src: '/logo.png' },
  })
  try {
    flushSync()
    expect(target.textContent?.trim()).toBe('访客')
    expect(target.querySelectorAll('img')).toHaveLength(1)
  }
  finally {
    await unmount(fallback)
    await unmount(image)
  }
})

it('自定义分隔符只出现在相邻面包屑之间，按纯文本呈现', async () => {
  const target = document.createElement('div')
  const items = ['A', 'B', 'C'].map(label => ({ label }))
  const component = mount(Breadcrumb, {
    target,
    props: { items, separator: '<i>' },
  })
  try {
    flushSync()
    expect(target.textContent?.replaceAll(/\s/g, '')).toBe('A<i>B<i>C')
    expect(target.querySelector('i')).toBeNull()
  }
  finally {
    await unmount(component)
  }
})
