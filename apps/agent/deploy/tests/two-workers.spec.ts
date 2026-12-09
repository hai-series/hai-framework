import type { Page } from '@playwright/test'
import type { AgentTurn } from '../../src/lib/workspace.js'
import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { startWorkspaceProxy } from './workspace-proxy.js'

const marker = 'HAI_COMPOSE_APPLICATION_VERIFIED'
const terminal = new Set([
  'succeeded',
  'failed',
  'cancelled',
  'unknown',
])

async function submit(page: Page, number: 1 | 2) {
  const created = page.waitForResponse(response => new URL(response.url()).pathname === '/api/workspace'
    && response.request().method() === 'POST' && response.request().postDataJSON()?.type === 'new')
  await page.getByRole('button', { name: 'New task', exact: true }).click()
  const creation = await created
  expect(creation.ok(), `Create task ${number} HTTP ${creation.status()}`).toBe(true)
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await message.fill(`HAI_COMPOSE_E2E_${number} Use hai create and Docker Compose to start PostgreSQL and Redis, then run the application integration tests.`)
  const reply = page.waitForResponse(response => new URL(response.url()).pathname === '/api/workspace'
    && response.request().method() === 'POST' && response.request().postDataJSON()?.type === 'send')
  const stream = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === '/api/workspace' && url.searchParams.get('stream') === '1'
  })
  void stream.catch(() => {})
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  const accepted = await reply
  if (!accepted.ok())
    throw new Error(`Submit task ${number} returned HTTP ${accepted.status()}: ${(await accepted.text()).slice(0, 300)}`)
  const turn = await accepted.json() as AgentTurn
  expect(turn.receipt).toMatch(/^[\da-f]{64}$/u)
  const updates = await stream
  expect(updates.status()).toBe(200)
  expect(updates.headers()['content-type']).toMatch(/^text\/event-stream/u)
  return turn
}

async function waitForPrefix(page: Page, number: 1 | 2) {
  const prefix = page.getByText(`HAI_SSE_PREFIX_${number}`, { exact: true })
  await expect.poll(async () => {
    const approval = page.getByRole('button', { name: 'Allow once', exact: true }).first()
    if (await approval.isVisible())
      await approval.click()
    if (await page.getByText('The Codex tool did not complete the acceptance command.', { exact: true }).count())
      throw new Error(`Codex did not finish the inner Compose commands for turn ${number}`)
    return prefix.isVisible()
  }, {
    timeout: 510_000,
    intervals: [300, 600],
  }).toBe(true)
  return prefix
}

test('runs two Codex Compose tasks and recovers streamed replies', async ({ page, context, request }) => {
  const password = process.env.HAI_ADMIN_DEFAULT_PASSWORD
  const api = process.env.HAI_AGENT_COMPOSE_API
  const output = process.env.HAI_COMPOSE_EVIDENCE
  const upstream = process.env.HAI_AGENT_COMPOSE_WEB
  const port = Number(process.env.HAI_AGENT_BROWSER_PORT)
  const project = process.env.HAI_COMPOSE_PROJECT
  const config = process.env.HAI_COMPOSE_FILE_LIST
  if (!password || !api || !output || !upstream || !port || !project || !config)
    throw new Error('Run this test via deploy/tests/run.sh')
  const exec = promisify(execFile)
  const files = config.split(':').flatMap(path => ['-f', path])
  const readDb = await readFile(new URL('./read-db.mjs', import.meta.url), 'utf8')
  async function compose(...args: string[]) {
    return (await exec('docker', [
      'compose',
      '-p',
      project!,
      ...files,
      'exec',
      '-T',
      ...args,
    ], { timeout: 20_000 })).stdout.trim()
  }
  function redis(...args: string[]) {
    return compose('cache', 'redis-cli', '--raw', ...args)
  }
  async function readRow<T>(mode: 'turn' | 'events', key: string): Promise<T> {
    return JSON.parse(await compose('runner-api', 'node', '--input-type=module', '-e', readDb, '--', 'acceptance', mode, key)) as T
  }
  const proxy = await startWorkspaceProxy(upstream, port)
  try {
    expect((await request.get(`${api}/api/workspace`)).status()).toBe(404)
    expect((await page.request.get('/api/workspace')).status()).toBe(401)
    await page.goto('/')
    await page.getByLabel('Username', { exact: true }).fill('admin')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('button', { name: 'New task', exact: true })).toBeEnabled()
    const headers = { origin: new URL(page.url()).origin }
    for (const memoryWrite of ['none', 'confirm']) {
      const response = await page.request.post('/api/workspace', {
        headers,
        data: {
          type: 'personal',
          preferences: { memoryWrite },
        },
      })
      expect(response.ok(), `Save preferences HTTP ${response.status()}`).toBe(true)
    }
    expect(await (await page.request.get('/api/workspace')).json()).toMatchObject({
      preferences: { memoryWrite: 'confirm' },
    })
    const payload = 'Dual database workspace resource'
    const upload = await page.request.post('/api/workspace', {
      headers,
      multipart: {
        file: {
          name: 'verify.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from(payload),
        },
      },
    })
    expect(upload.ok(), `Upload workspace resource HTTP ${upload.status()}`).toBe(true)
    const uploaded = await upload.json() as { id: string }
    const download = await page.request.get(`/api/workspace?download=${uploaded.id}`)
    expect(await download.text()).toBe(payload)
    const other = await context.newPage()
    await other.goto('/')

    const [one, two] = await Promise.all([
      submit(page, 1),
      submit(other, 2),
    ])
    expect(one.receipt).not.toBe(two.receipt)
    const submitTime = Date.now()
    async function streamKey(turn: AgentTurn) {
      return redis('--scan', '--pattern', `hai:agent:response:${turn.receipt}:*`)
    }
    const [resumed, expired] = await Promise.all([
      (async () => {
        const first = await waitForPrefix(page, 1)
        const key = await streamKey(one)
        expect(key).toBeTruthy()
        await expect.poll(() => proxy.checkpoint, { timeout: 3000 }).toMatch(/:[1-9]\d*$/u)
        const lastEventId = await proxy.reconnect
        expect(lastEventId).toBe(proxy.checkpoint)
        expect(lastEventId?.split(':')[0]).toBe(one.receipt)
        const lastFragment = Number(lastEventId?.split(':').at(-1))
        await expect.poll(async () => {
          const json = await compose('cache', 'redis-cli', '--json', 'XRANGE', key, `(${lastFragment}-0`, '+')
          const rows = JSON.parse(json) as [string, [string, string]][]
          return rows.map(row => row[1][1]).join('')
        }, { timeout: 14_000 }).toContain('HAI_SSE_RESUMED_1')
        const fragments = Number(await redis('XLEN', key))
        const bytes = Number(await redis('MEMORY', 'USAGE', key))
        const ttlMs = Number(await redis('PTTL', key))
        expect(fragments).toBeGreaterThanOrEqual(2)
        expect(ttlMs).toBeGreaterThan(3_500_000)
        proxy.resume()
        await expect(page.getByText('HAI_SSE_RESUMED_1', { exact: true })).toBeVisible()
        await expect(first).toHaveCount(1)
        await expect(page.getByText(marker, { exact: true })).toHaveCount(0)
        await page.screenshot({
          path: join(output, 'workspace-resumed.png'),
          fullPage: true,
        })
        return { lastEventId, fragments, bytes, ttlMs }
      })(),
      (async () => {
        const first = await waitForPrefix(other, 2)
        const key = await streamKey(two)
        expect(key).toBeTruthy()
        expect(await redis('PEXPIRE', key, '1')).toBe('1')
        await expect.poll(() => redis('EXISTS', key), { timeout: 3000 }).toBe('0')
        await expect(first).toHaveCount(0)
        await expect(other.getByText(marker, { exact: true })).toHaveCount(0)
        await other.screenshot({
          path: join(output, 'workspace-expired.png'),
          fullPage: true,
        })
        await other.close()
        const before = await readRow<AgentTurn>('turn', two.id)
        expect(terminal.has(before.status)).toBe(false)
        return { key, before: before.status }
      })(),
    ])

    const closed = await Promise.all([one, two].map(async (initial) => {
      let latest: AgentTurn | undefined
      await expect.poll(async () => {
        // 直接读取关系库。第二轮关闭了唯一页面，任何工作台查询都会掩盖归档依赖浏览器的问题。
        latest = await readRow<AgentTurn>('turn', initial.id)
        return terminal.has(latest?.status ?? '')
      }, {
        timeout: 90_000,
        intervals: [500, 1000, 1500],
      }).toBe(true)
      expect(latest?.status).toBe('succeeded')
      expect(latest?.output?.text).toContain(marker)
      expect(latest?.output?.text).toContain(initial.id === two.id
        ? 'HAI_SSE_RESUMED_2'
        : 'HAI_SSE_RESUMED_1')
      expect(latest?.eventSummary?.some(event => event.type === 'tool' && event.status === 'completed')).toBe(true)
      const eventTypes = await readRow<string[]>('events', initial.receipt!)
      expect(eventTypes).toContain('tool')
      expect(eventTypes).not.toContain('text')
      return {
        id: initial.id,
        receipt: initial.receipt,
        status: latest?.status,
        durableEvents: eventTypes.length,
      }
    }))
    expect(await redis('EXISTS', expired.key)).toBe('0')

    const restored = await context.newPage()
    await restored.addInitScript(id => sessionStorage.setItem('agent-active-task', id), two.task)
    await restored.goto('/')
    await expect(restored.getByText('HAI_SSE_PREFIX_2', { exact: true })).toBeVisible()
    await expect(restored.getByText('HAI_SSE_RESUMED_2', { exact: true })).toBeVisible()
    for (const [active, label] of [
      [page, 'one'],
      [restored, 'two'],
    ] as const) {
      await expect(active.getByText(marker, { exact: true }).first()).toBeVisible()
      await active.screenshot({
        path: join(output, `workspace-turn-${label}.png`),
        fullPage: true,
      })
    }
    await writeFile(join(output, 'workbench-receipts.json'), JSON.stringify({
      submitTime,
      turns: closed,
      resumed,
      expired,
    }, null, 2))
  }
  finally {
    proxy.close()
  }
})
