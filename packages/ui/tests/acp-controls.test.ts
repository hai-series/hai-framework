// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as acp from '../src/lib/acp.js'
import AcpCommandMenu from '../src/lib/components/scenes/ai/acp/AcpCommandMenu.svelte'
import AcpConfigOptions from '../src/lib/components/scenes/ai/acp/AcpConfigOptions.svelte'
import AcpDiff from '../src/lib/components/scenes/ai/acp/AcpDiff.svelte'
import AcpElicitation from '../src/lib/components/scenes/ai/acp/AcpElicitation.svelte'
import AcpPermission from '../src/lib/components/scenes/ai/acp/AcpPermission.svelte'
import AcpPlan from '../src/lib/components/scenes/ai/acp/AcpPlan.svelte'
import AcpSessionList from '../src/lib/components/scenes/ai/acp/AcpSessionList.svelte'
import AcpStopButton from '../src/lib/components/scenes/ai/acp/AcpStopButton.svelte'
import AcpTerminal from '../src/lib/components/scenes/ai/acp/AcpTerminal.svelte'
import AcpThought from '../src/lib/components/scenes/ai/acp/AcpThought.svelte'
import AcpToolCard from '../src/lib/components/scenes/ai/acp/AcpToolCard.svelte'
import { setUILocale } from '../src/lib/messages.js'

function host() {
  const target = document.createElement('div')
  document.body.append(target)
  return target
}

beforeEach(() => setUILocale('en-US'))
afterEach(() => setUILocale('zh-CN'))

describe('acp controls', () => {
  it('短入口导出原组件，已决审批只读，计划和工具支持自定义片段', async () => {
    expect(Object.keys(acp)).toHaveLength(11)
    expect(acp.AcpPermission).toBe(AcpPermission)
    const target = host()
    const snippet = createRawSnippet(() => ({
      render: () => '<span>Metadata</span>',
    }))
    const permission = mount(acp.AcpPermission, {
      target,
      props: {
        status: 'approved',
        resolvedSummary: 'Allowed once',
        details: snippet,
        options: [
          { id: 'again', label: 'Repeat' },
        ],
        onselect: vi.fn(),
      },
    })
    const plan = mount(acp.AcpPlan, {
      target,
      props: {
        entries: [
          { content: 'Check', status: 'pending' },
        ],
        actions: snippet,
      },
    })
    const onexpand = vi.fn()
    const tool = mount(acp.AcpToolCard, {
      target,
      props: {
        title: 'Tool',
        onexpand,
        meta: snippet,
        statusBadge: snippet,
      },
    })
    try {
      expect(target.textContent).toContain('Approved')
      expect(target.textContent).toContain('Allowed once')
      expect(target.textContent?.match(/Metadata/gu)).toHaveLength(4)
      expect(target.querySelector('button')).toBeNull()
      expect(onexpand).not.toHaveBeenCalled()
      const details = target.querySelector('details')!
      details.open = true
      await vi.waitFor(() => expect(onexpand).toHaveBeenCalledOnce())
      details.open = false
      await new Promise(resolve => setTimeout(resolve, 10))
      expect(onexpand).toHaveBeenCalledOnce()
    }
    finally {
      await Promise.all([
        unmount(permission),
        unmount(plan),
        unmount(tool),
      ])
      target.remove()
    }
  })

  it('遮罩不回填默认值，受控链接只在宿主确认打开后答复', async () => {
    const target = host()
    const onrespond = vi.fn()
    const form = mount(acp.AcpElicitation, {
      target,
      props: {
        request: {
          id: 'a',
          mode: 'form',
          message: 'Input',
          fields: [
            {
              name: 'masked',
              type: 'string',
              label: 'Hidden',
              writeOnly: true,
              default: 'ignored',
            },
          ],
        },
        onrespond,
      },
    })
    const open = vi.fn(async () => false)
    const request = {
      id: 'one',
      mode: 'url' as const,
      url: 'https://example.com/',
      message: 'Confirm',
    }
    const link = mount(acp.AcpElicitation, {
      target,
      props: {
        request,
        onrespond,
        onopenurl: open,
        validateUrl: url => url === request.url,
      },
    })
    const denied = mount(acp.AcpElicitation, {
      target,
      props: {
        request: { ...request, id: 'two' },
        onrespond,
        validateUrl: () => false,
      },
    })
    try {
      expect(target.querySelector('input')).toMatchObject({ type: 'password', autocomplete: 'new-password', value: '' })
      expect(target.innerHTML).not.toContain('ignored')
      expect(target.querySelector('a')).toBeNull()
      const button = [
        ...target.querySelectorAll('button'),
      ].find(b => b.textContent?.includes('Open requested page'))!
      button.click()
      button.click()
      await vi.waitFor(() => expect(target.querySelector('[role=alert]')).toBeTruthy())
      expect(open).toHaveBeenCalledOnce()
      expect(onrespond).not.toHaveBeenCalled()
      open.mockResolvedValueOnce(true)
      button.click()
      await vi.waitFor(() => expect(onrespond).toHaveBeenCalledWith({ action: 'accept' }))
      const masked = target.querySelector('input')!
      masked.value = 'synthetic-input'
      masked.form!.requestSubmit()
      expect(onrespond).toHaveBeenLastCalledWith({
        action: 'accept',
        content: { masked: 'synthetic-input' },
      })
      expect(masked.value).toBe('')
    }
    finally {
      await Promise.all([
        unmount(form),
        unmount(link),
        unmount(denied),
      ])
      target.remove()
    }
  })

  it('only mounts expanded tool details and renders agent markdown without fetching remote images', async () => {
    const target = host()
    const tool = mount(AcpToolCard, {
      target,
      props: { title: 'Read a file', status: 'cancelled', output: 'Tool result' },
    })
    const markdown = '**Details** ![Agent image](https://invalid.example/pixel.png)'
    const thought = mount(AcpThought, {
      target,
      props: { content: markdown },
    })
    const plan = mount(AcpPlan, {
      target,
      props: { markdown },
    })
    try {
      flushSync()
      expect(target.textContent).toContain('Cancelled')
      expect(target.textContent).not.toContain('Tool result')
      target.querySelector('details')!.open = true
      await vi.waitFor(() => expect(target.textContent).toContain('Tool result'))
      expect(target.querySelector('strong')?.textContent).toBe('Details')
      expect(target.querySelector('img')).toBeNull()
    }
    finally {
      await unmount(tool)
      await unmount(thought)
      await unmount(plan)
      target.remove()
    }
  })

  it('returns only a permission option supplied by the host and blocks pending decisions', async () => {
    const target = host()
    const onselect = vi.fn()
    const options = [
      { id: 'opaque-allow', label: 'Allow once' },
      { id: 'opaque-deny', label: 'Deny' },
    ]
    const idle = mount(AcpPermission, {
      target,
      props: {
        options,
        onselect,
        'data-testid': 'permission-request',
        'data-pending': false,
      },
    })
    const pending = mount(AcpPermission, {
      target,
      props: { options, onselect, pending: 'opaque-allow' },
    })
    try {
      flushSync()
      const request = target.querySelector('section[data-testid="permission-request"]')
      expect(request?.getAttribute('data-pending')).toBe('false')
      const [allow, deny, pendingAllow, pendingDeny] = target.querySelectorAll('button')
      expect(allow.textContent).toContain('Allow once')
      deny.click()
      pendingAllow.click()
      pendingDeny.click()
      expect(onselect.mock.calls).toEqual([
        ['opaque-deny'],
      ])
      expect(target.querySelector('[aria-busy="true"]')).not.toBeNull()
    }
    finally {
      await unmount(idle)
      await unmount(pending)
      target.remove()
    }
  })

  it('reports a stop request once per host acknowledgement and exposes the pending label', async () => {
    const target = host()
    const onstop = vi.fn()
    const idle = mount(AcpStopButton, {
      target,
      props: { onstop, 'data-testid': 'stop-agent' },
    })
    const pending = mount(AcpStopButton, {
      target,
      props: { onstop, pending: true },
    })
    try {
      flushSync()
      const [stop, stopping] = target.querySelectorAll('button')
      expect(stop.getAttribute('data-testid')).toBe('stop-agent')
      expect(stop.textContent).toContain('Stop task')
      expect(stopping.textContent).toContain('Stopping')
      stop.click()
      stopping.click()
      expect(onstop).toHaveBeenCalledTimes(1)
    }
    finally {
      await unmount(idle)
      await unmount(pending)
      target.remove()
    }
  })

  it('keeps patch and terminal output inert and displays an explicit empty or zero result', async () => {
    const target = host()
    const escape = String.fromCharCode(27)
    const diff = mount(AcpDiff, {
      target,
      props: { path: 'src/test.ts', patch: '+<img src=x onerror=alert(1)>\n-previous', truncated: true },
    })
    const terminal = mount(AcpTerminal, {
      target,
      props: { output: `${escape}[31mERROR${escape}[0m\r\n${escape}]8;;https://invalid.example${escape}\\label${escape}]8;;${escape}\\`, exitCode: 0, truncated: true },
    })
    try {
      flushSync()
      const [patch, output] = target.querySelectorAll('pre')
      expect(patch.textContent).toContain('+<img src=x onerror=alert(1)>')
      expect(output.textContent).toBe('ERROR\nlabel')
      expect(target.querySelector('img, a')).toBeNull()
      expect(target.textContent).toContain('Exit code 0')
      expect(target.textContent).toContain('Output truncated')
      expect(target.textContent).toContain('File preview truncated')
    }
    finally {
      await unmount(diff)
      await unmount(terminal)
      target.remove()
    }
  })

  it('validates elicitation values and submits typed defaults, including false and zero', async () => {
    const target = host()
    const onrespond = vi.fn()
    const component = mount(AcpElicitation, {
      target,
      props: {
        agentName: 'Fixture agent',
        request: {
          id: 'form',
          mode: 'form',
          message: 'Review your answers',
          fields: [
            {
              name: 'branch',
              label: 'Branch',
              type: 'string',
              required: true,
            },
            {
              name: 'count',
              label: 'Count',
              type: 'integer',
              default: 0,
            },
            {
              name: 'bounded',
              label: 'Bounded count',
              type: 'integer',
              min: 1.5,
              max: 3.8,
            },
            {
              name: 'verbose',
              label: 'Verbose',
              type: 'boolean',
              default: false,
            },
            {
              name: 'files',
              label: 'Files',
              type: 'multi-select',
              minItems: 2,
              choices: [
                { value: 'readme', label: 'README' },
                { value: 'source', label: 'Source' },
              ],
              default: ['readme'],
            },
            { name: 'absent', label: 'Optional', type: 'string' },
          ],
        },
        onrespond,
      },
    })
    try {
      flushSync()
      expect(target.querySelector('h3')?.textContent).toContain('Fixture agent')
      const submit = target.querySelector<HTMLButtonElement>('button[type="submit"]')!
      const branch = target.querySelector<HTMLInputElement>('input[name="branch"]')!
      const bounded = target.querySelector<HTMLInputElement>('input[name="bounded"]')!
      const files = target.querySelector<HTMLSelectElement>('select[name="files"]')!
      expect(branch.labels?.[0]?.textContent).toContain('Branch')
      expect(bounded.min).toBe('2')
      expect(bounded.max).toBe('3')
      expect(files.validity.valid).toBe(false)
      submit.click()
      expect(onrespond).not.toHaveBeenCalled()
      branch.value = 'docs'
      files.options[1].selected = true
      files.dispatchEvent(new Event('change', { bubbles: true }))
      submit.click()
      expect(onrespond).toHaveBeenCalledWith({
        action: 'accept',
        content: {
          branch: 'docs',
          count: 0,
          verbose: false,
          files: ['readme', 'source'],
        },
      })
      bounded.value = '3'
      files.options[0].selected = false
      files.options[1].selected = false
      files.dispatchEvent(new Event('change', { bubbles: true }))
      submit.click()
      expect(onrespond).toHaveBeenLastCalledWith({
        action: 'accept',
        content: {
          branch: 'docs',
          count: 0,
          bounded: 3,
          verbose: false,
        },
      })
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('shows the external URL before consent, isolates navigation and suppresses unsafe URLs', async () => {
    const target = host()
    const onrespond = vi.fn()
    const safe = mount(AcpElicitation, {
      target,
      props: {
        request: {
          id: 'safe',
          mode: 'url',
          message: 'Continue',
          url: 'https://example.com/start?id=fixture',
        },
        onrespond,
      },
    })
    const unsafe = mount(AcpElicitation, {
      target,
      props: {
        request: {
          id: 'unsafe',
          mode: 'url',
          message: 'Continue',
          url: 'javascript:alert(1)',
        },
        onrespond,
      },
    })
    try {
      flushSync()
      expect(target.textContent).toContain('example.com')
      expect(target.textContent).toContain('https://example.com/start?id=fixture')
      expect(target.textContent).toContain('This link cannot be opened')
      expect(target.querySelectorAll('a')).toHaveLength(1)
      const link = target.querySelector('a')!
      expect(link.target).toBe('_blank')
      expect(link.rel.split(' ')).toEqual(['noopener', 'noreferrer'])
      expect(onrespond).not.toHaveBeenCalled()
      link.addEventListener('click', event => event.preventDefault(), { once: true })
      link.click()
      const alternatives = [
        ...target.querySelectorAll('button'),
      ]
      alternatives.find(button => button.textContent?.trim() === 'Decline')?.click()
      alternatives.find(button => button.textContent?.trim() === 'Cancel')?.click()
      expect(onrespond.mock.calls).toEqual([
        [
          { action: 'accept' },
        ],
        [
          { action: 'decline' },
        ],
        [
          { action: 'cancel' },
        ],
      ])
    }
    finally {
      await unmount(safe)
      await unmount(unsafe)
      target.remove()
    }
  })

  it('keeps grouped configuration and sends candidate values without replacing the confirmed selection', async () => {
    const target = host()
    const onchange = vi.fn()
    const component = mount(AcpConfigOptions, {
      target,
      props: {
        options: [
          {
            id: 'model',
            label: 'Model',
            type: 'select',
            value: 'fast',
            options: [
              { value: 'fast', label: 'Fast', group: 'Available' },
              { value: 'slow', label: 'Slow' },
            ],
          },
          {
            id: 'auto',
            label: 'Auto',
            type: 'boolean',
            value: false,
            disabled: true,
          },
        ],
        onchange,
      },
    })
    try {
      flushSync()
      const select = target.querySelector('select')!
      expect(select.querySelector('optgroup')?.label).toBe('Available')
      expect(target.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled).toBe(true)
      select.value = 'slow'
      select.dispatchEvent(new Event('change', { bubbles: true }))
      expect(onchange).toHaveBeenCalledWith('model', 'slow')
      expect(select.value).toBe('fast')
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('selects commands without submitting and lets the host choose or paginate sessions', async () => {
    const target = host()
    const command = { name: 'review', description: 'Review code', inputHint: '[path]' }
    const oncommand = vi.fn()
    const onsession = vi.fn()
    const onloadmore = vi.fn()
    const commands = mount(AcpCommandMenu, {
      target,
      props: {
        commands: [command],
        onselect: oncommand,
      },
    })
    const sessions = mount(AcpSessionList, {
      target,
      props: {
        sessions: [
          { id: 'one', title: 'One' },
          { id: 'two', title: 'Two' },
        ],
        currentId: 'one',
        onselect: onsession,
        onloadmore,
      },
    })
    try {
      flushSync()
      const menu = target.querySelector('details')!
      menu.open = true
      menu.querySelector('button')!.click()
      expect(menu.open).toBe(false)
      expect(oncommand).toHaveBeenCalledWith(command)
      expect(target.querySelector('[aria-current="true"]')?.textContent).toContain('One')
      const buttons = [
        ...target.querySelectorAll('button'),
      ]
      buttons.find(button => button.textContent?.trim() === 'Two')?.click()
      buttons.find(button => button.textContent?.trim() === 'Load more')?.click()
      expect(onsession).toHaveBeenCalledWith('two')
      expect(onloadmore).toHaveBeenCalledTimes(1)
    }
    finally {
      await unmount(commands)
      await unmount(sessions)
      target.remove()
    }
  })
})
