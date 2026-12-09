import type { Page } from '@playwright/test'
import type { AgentTurn } from '../../src/lib/workspace.js'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'

const marker = 'HAI_COMPOSE_APPLICATION_VERIFIED'
const terminal = new Set([
  'succeeded',
  'failed',
  'cancelled',
  'unknown',
])

async function submit(page: Page, number: 1 | 2) {
  await page.getByRole('button', { name: 'New task', exact: true }).click()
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

test('runs two Codex Compose tasks through the deployed workspace', async ({ page, context, request }) => {
  const password = process.env.HAI_ADMIN_DEFAULT_PASSWORD
  const api = process.env.HAI_AGENT_COMPOSE_API
  const output = process.env.HAI_COMPOSE_EVIDENCE
  if (!password || !api || !output)
    throw new Error('Run this test via deploy/tests/run.sh')

  expect((await request.get(`${api}/api/workspace`)).status()).toBe(404)
  expect((await page.request.get('/api/workspace')).status()).toBe(401)
  await page.goto('/')
  await page.getByLabel('Username', { exact: true }).fill('admin')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'New task', exact: true })).toBeEnabled()
  const other = await context.newPage()
  await other.goto('/')

  const [one, two] = await Promise.all([
    submit(page, 1),
    submit(other, 2),
  ])
  expect(one.receipt).not.toBe(two.receipt)
  const submitTime = Date.now()
  const tabs = [
    [one, page],
    [two, other],
  ] as const
  const closed = await Promise.all(tabs.map(async ([initial, tab]) => {
    let latest: AgentTurn | undefined
    await expect.poll(async () => {
      const approval = tab.getByRole('button', { name: 'Allow once', exact: true }).first()
      if (await approval.isVisible())
        await approval.click()
      const response = await tab.request.get(`/api/workspace?task=${initial.task}&latest=1`)
      // 状态查询可能遇到暂时不可用，最终仍要求两轮任务成功。
      if ([502, 503, 504].includes(response.status()))
        return false
      expect(response.ok(), `Workspace state HTTP ${response.status()}`).toBe(true)
      const view = await response.json() as { turns: AgentTurn[] }
      latest = view.turns.find(turn => turn.id === initial.id)
      return terminal.has(latest?.status ?? '')
    }, {
      timeout: 510_000,
      intervals: [500, 1000, 2000],
    }).toBe(true)
    expect(latest?.status).toBe('succeeded')
    expect(latest?.output?.text).toContain(marker)
    expect(latest?.eventSummary?.some(event => event.type === 'tool' && event.status === 'completed')).toBe(true)
    return { id: initial.id, receipt: initial.receipt, status: latest?.status }
  }))
  for (const [active, label] of [
    [page, 'one'],
    [other, 'two'],
  ] as const) {
    await expect(active.getByText(marker, { exact: true }).first()).toBeVisible({ timeout: 20_000 })
    await active.screenshot({
      path: join(output, `workspace-turn-${label}.png`),
      fullPage: true,
    })
  }
  await writeFile(join(output, 'workbench-receipts.json'), JSON.stringify({ submitTime, turns: closed }, null, 2))
})
