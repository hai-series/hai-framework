import type { Page } from '@playwright/test'
import type { TaskView } from '../src/lib/client.js'
import type { AgentTurn } from '../src/lib/workspace.js'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { drainWorkspaceRoutes, fetchTaskSnapshot, fulfillTaskView, guardRoute, viewAfter } from './workspace-events.js'

test.afterEach(drainWorkspaceRoutes)

async function signup(page: Page, username: string) {
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Reliable-Passphrase-42')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('button', { name: 'New task' })).toBeEnabled()
}

test('accepts same-origin registration forms and rejects cross-site forms', async ({ page }) => {
  await signup(page, `csrf-${Date.now()}`)
  const rejected = await page.request.post('/?/login', {
    headers: { Origin: 'https://other.example.invalid' },
    form: { username: `blocked-${Date.now()}`, password: 'Reliable-Passphrase-42', operation: 'signup' },
  })
  expect(rejected.status()).toBe(403)
  expect(await rejected.text()).toContain('Cross-site POST form submissions are forbidden')
  expect((await page.request.get('/api/workspace')).status()).toBe(200)
})

test('selects liquid glass and keeps the choice after reloading the workspace', async ({ page }, testInfo) => {
  await signup(page, `theme-${Date.now()}`)
  const themeSelector = page.getByRole('button', { name: 'Select theme' })
  await themeSelector.click()
  await page.getByRole('button', { name: 'Liquid glass' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
  await expect(themeSelector).toBeEnabled()
  await page.getByRole('button', { name: 'New task', exact: true }).click()
  await page.getByRole('textbox', { name: 'Message' }).fill('Summarize the project notes for the next release.')
  await page.screenshot({
    path: testInfo.outputPath('agent-workspace-liquid-glass.png'),
  })
  await themeSelector.click()
  await expect(page.getByRole('button', { name: 'Liquid glass' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('keeps each workspace pane accessible after resizing or collapsing its neighbours', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await signup(page, `panes-${Date.now()}`)
  await page.getByRole('button', { name: 'New task', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Message' })
  await editor.fill('Keep this draft')
  const dividers = page.getByRole('separator', { name: /resize/ })
  await expect(dividers).toHaveCount(1)
  await expect(page.getByRole('complementary', { name: 'Results' })).toBeHidden()
  await page.getByRole('button', { name: 'Show results', exact: true }).click()
  await expect(dividers).toHaveCount(2)
  await dividers.first().press('End')
  await expect(dividers).toHaveCount(2)
  await dividers.first().press('Home')
  await dividers.last().press('ArrowRight')
  const innerWidth = await dividers.last().getAttribute('aria-valuenow')
  const history = page.getByRole('complementary', { name: 'Task history' })
  const results = page.getByRole('complementary', { name: 'Results' })
  await page.getByRole('button', { name: 'Hide first pane' }).first().click()
  await expect(history).toBeHidden()
  await page.getByRole('button', { name: 'Hide first pane' }).click()
  await expect(editor).toBeHidden()
  await expect(results).toBeVisible()
  await page.getByRole('button', { name: 'Show first pane' }).last().click()
  await page.getByRole('button', { name: 'Show first pane' }).click()
  await page.getByRole('button', { name: 'Hide second pane' }).last().click()
  await expect(results).toBeHidden()
  await expect(history).toBeVisible()
  await page.getByRole('button', { name: 'Show second pane' }).click()
  await expect(dividers.last()).toHaveAttribute('aria-valuenow', innerWidth!)
  await expect(editor).toHaveValue('Keep this draft')
})

test('finds an older task by title and loads it from the next history page', async ({ page }) => {
  await signup(page, `history-${Date.now()}`)
  const headers = { Origin: new URL(page.url()).origin }
  const old = randomUUID()
  const post = async (data: { type: 'new' | 'rename', id: string, title?: string }) => {
    expect((await page.request.post('/api/workspace', { headers, data })).ok()).toBe(true)
  }
  await post({ type: 'new', id: old })
  await post({ type: 'rename', id: old, title: 'Earlier release checklist' })
  for (let i = 0; i < 101; i++) {
    await post({
      type: 'new',
      id: randomUUID(),
    })
  }

  await page.reload()
  const history = page.getByRole('complementary', { name: 'Task history' })
  const earlier = history.getByRole('button', { name: 'Earlier release checklist' })
  const more = history.getByRole('button', { name: 'Load more' })
  await expect(more).toBeVisible()
  await expect(earlier).toHaveCount(0)
  await history.getByRole('textbox', { name: 'Search tasks' }).fill('release checklist')
  await expect(earlier).toBeVisible()
  await history.getByRole('textbox', { name: 'Search tasks' }).clear()
  await more.click()
  await expect(earlier).toBeVisible()
  await earlier.click()
  await expect(page.getByRole('heading', { name: 'Earlier release checklist' })).toBeVisible()
})

test('sign-out can be retried when the server cannot confirm revocation', async ({ page }) => {
  await signup(page, `logout-${Date.now()}`)
  const endpoint = (url: URL) => url.searchParams.has('/logout')
  await page.route(endpoint, guardRoute(async (route) => {
    // 模拟 SvelteKit 的 503 action 回包，第二次提交走真实路由。
    await route.fulfill({
      status: 503,
      json: {
        type: 'failure',
        status: 503,
        data: JSON.stringify([
          { error: 1, traceId: 2 },
          'logout-unconfirmed',
          '8123456789abcdef0123456789abcdef',
        ]),
      },
    })
  }), { times: 1 })

  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('The server could not confirm sign-out.')
  await expect(page.getByText(/8123456789abcdef0123456789abcdef/)).toHaveCount(0)
  const toggle = alert.locator('[aria-expanded]')
  await toggle.click()
  await expect(alert.locator('code')).toHaveText('8123456789abcdef0123456789abcdef')
  await toggle.click()
  await expect(alert.locator('code')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toHaveCount(0)
  expect((await page.request.get('/api/workspace')).status()).toBe(200)
  await page.getByRole('button', { name: 'Retry sign-out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  expect((await page.request.get('/api/workspace')).status()).toBe(401)
})

test('reopening a conversation continues tracking the original unconfirmed turn', async ({ page }) => {
  await signup(page, `recover-${Date.now()}`)
  let pending: AgentTurn | undefined
  let confirmed = false
  let cancelled: string | undefined
  let sends = 0
  await page.route(url => url.pathname === '/api/workspace', guardRoute(async (route) => {
    const request = route.request()
    const location = new URL(request.url())
    if (request.method() === 'GET' && location.searchParams.has('task')) {
      const response = await fetchTaskSnapshot(route)
      const view = await response.json() as TaskView
      view.task.settings.agentId = 'fixture'
      if (pending?.task === view.task.id) {
        view.turns = [
          confirmed
            ? {
                ...pending,
                status: cancelled ? 'cancelled' : 'running',
                receipt: 'retained-receipt',
                output: { text: 'Recovered output' },
              }
            : pending,
        ]
      }
      return fulfillTaskView(route, response, view)
    }
    if (request.method() === 'POST' && request.headers()['content-type']?.includes('application/json')) {
      const job = request.postDataJSON() as { type: string, turn: string, task: string, text: string, id: string }
      if (job.type === 'send') {
        sends++
        pending = {
          id: job.turn,
          task: job.task,
          text: job.text,
          status: 'submitting',
          startedAt: Date.now(),
        }
        return route.abort()
      }
      if (job.type === 'cancel') {
        cancelled = job.id
        return route.fulfill({ json: 'cancelling' })
      }
    }
    return route.continue()
  }))
  await page.getByRole('button', { name: 'New task' }).click()
  await page.getByLabel('Message').fill('One original submission')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.getByText('Confirming submission')).toBeVisible()
  confirmed = true
  await page.reload()
  await expect(page.getByText('Recovered output')).toBeVisible()
  await page.getByRole('button', { name: 'Stop task' }).click()
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible()
  expect(cancelled).toBe(pending?.id)
  expect(sends).toBe(1)
})

test('keeps one tool card through reconnect and shows its ACP file change', async ({ page }) => {
  await signup(page, `acp-controls-${Date.now()}`)
  let running: AgentTurn | undefined
  let finished = false
  await page.route(url => url.pathname === '/api/workspace', guardRoute(async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'GET' && url.searchParams.has('task') && running?.task === url.searchParams.get('task')) {
      const response = await fetchTaskSnapshot(route)
      const view = await response.json() as TaskView
      const at = viewAfter(route)
      view.turns = [running]
      view.events = [
        {
          sequence: 1,
          createdAt: new Date(1).toISOString(),
          data: {
            type: 'tool',
            id: 'tool-1',
            title: 'Update release notes',
            status: 'in_progress',
          },
        },
        {
          sequence: 2,
          createdAt: new Date(2).toISOString(),
          data: {
            type: 'tool',
            id: 'tool-1',
            status: 'completed',
            content: [
              {
                type: 'diff' as const,
                path: 'release.md',
                oldText: 'Draft release',
                newText: 'Published release',
              },
            ],
          },
        },
      ].filter(item => item.sequence > at && (finished || item.sequence === 1))
      return fulfillTaskView(route, response, view)
    }
    if (request.method() === 'GET' && url.searchParams.has('task')) {
      const response = await route.fetch()
      const view = await response.json() as TaskView
      view.task.settings.agentId = 'fixture'
      return route.fulfill({ response, json: view })
    }
    if (request.method() === 'POST' && request.headers()['content-type']?.includes('application/json')) {
      const input = request.postDataJSON() as { type: string, task: string, turn: string, text: string }
      if (input.type === 'send') {
        running = {
          id: input.turn,
          task: input.task,
          text: input.text,
          status: 'running',
          receipt: 'fixture-acp',
          startedAt: Date.now(),
        }
        return route.fulfill({ json: running })
      }
    }
    return route.continue()
  }))
  await page.getByRole('button', { name: 'New task', exact: true }).click()
  await page.getByLabel('Message').fill('Update release notes.')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  const card = page.getByText('Update release notes', { exact: true })
  await expect(card).toHaveCount(1)
  await expect(page.getByText('In progress', { exact: true })).toBeVisible()
  await card.click()
  finished = true
  await expect(page.getByText('release.md', { exact: true })).toBeVisible()
  await expect(card).toHaveCount(1)
  await page.reload()
  await expect(card).toHaveCount(1)
  await card.click()
  await expect(page.getByText('release.md', { exact: true })).toBeVisible()
  await expect(page.getByText('Published release', { exact: false })).toBeVisible()
})

test('keeps settings, memory, knowledge and task history in the authenticated account', async ({ browser, page }) => {
  const a = `alice-${Date.now()}`
  await signup(page, a)
  await page.getByRole('button', { name: 'Personal' }).click()
  await page.getByLabel('Response preference').fill('Always answer with a checklist')
  await page.getByLabel('Use my memory').check()
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Settings saved')).toBeVisible()
  await page.getByRole('button', { name: 'Memory' }).click()
  await page.getByLabel('New memory').fill('Alice prefers checklists')
  await page.getByRole('button', { name: 'Add memory' }).click()
  await expect(page.getByText('Alice prefers checklists')).toBeVisible()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel('New memory').fill('Alice prefers concise checklists')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Alice prefers concise checklists')).toBeVisible()
  await page.getByRole('button', { name: 'Knowledge' }).click()
  await page.getByLabel('Knowledge name').fill('Private handbook')
  await page.getByRole('button', { name: 'Create knowledge base' }).click()
  await expect(page.getByRole('button', { name: 'Private handbook Ready', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add and index document' })).toBeVisible()
  await page.getByRole('button', { name: 'New task' }).click()
  await expect(page.getByLabel('Message')).toBeVisible()
  const useMemory = page.getByRole('button', { name: 'Use my memory', exact: true })
  await expect(useMemory).toHaveAttribute('aria-pressed', 'true')
  await useMemory.click()
  await page.getByLabel('Message').fill('An unfinished draft')
  await page.locator('input[type=file]:not([accept])').setInputFiles({
    name: 'first-task.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Data selected for only the first task'),
  })
  await expect(page.getByRole('button', { name: 'first-task.txt' })).toBeVisible()
  await page.getByRole('button', { name: 'New task' }).click()
  await expect(page.getByLabel('Message')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'first-task.txt' })).toHaveCount(0)
  await expect(useMemory).toHaveAttribute('aria-pressed', 'true')
  const other = await browser.newPage({ locale: 'en-US' })
  try {
    await signup(other, `bob-${Date.now()}`)
    await other.getByRole('button', { name: 'Memory' }).click()
    await expect(other.getByText('Alice prefers concise checklists')).toHaveCount(0)
    await other.getByRole('button', { name: 'Knowledge' }).click()
    await expect(other.getByText('Private handbook')).toHaveCount(0)
  }
  finally {
    await other.close()
  }
})

test('keeps uploaded files private and validates mutation origins', async ({ browser, page }) => {
  await signup(page, `files-${Date.now()}`)
  await page.getByRole('button', { name: 'Files', exact: true }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'private-notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Private notes from the owner'),
  })
  await expect(page.getByText('private-notes.txt')).toBeVisible()
  const download = (await page.getByRole('link', { name: 'Download' }).getAttribute('href'))!
  const owned = await page.request.get(download)
  expect(owned.status()).toBe(200)
  expect(await owned.text()).toBe('Private notes from the owner')
  const rejected = await page.request.post('/api/workspace', {
    headers: { Origin: 'https://other.example.invalid' },
    data: { type: 'new' },
  })
  expect(rejected.status()).toBe(403)
  expect((await page.request.post('/api/media', {
    data: { text: 'no origin' },
  })).status()).toBe(403)

  const other = await browser.newPage({ locale: 'en-US' })
  try {
    expect((await other.request.get(new URL(download, page.url()).href)).status()).toBe(401)
    await signup(other, `other-files-${Date.now()}`)
    expect((await other.request.get(new URL(download, page.url()).href)).status()).toBe(404)
  }
  finally {
    await other.close()
  }
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect((await page.request.get(download)).status()).toBe(401)
})
