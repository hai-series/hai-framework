/** 独立 Node 进程持有真实 PG 空闲和事务连接，服务端断开后进程和连接池必须继续工作。 */
import { fork } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { Pool } from 'pg'
import { build } from 'tsup'
import { expect, it, vi } from 'vitest'
import { acquirePostgresContainer } from './helpers/postgres-container.js'

it('a killed idle PG backend cannot crash the application; a later query opens a new connection', async () => {
  const temporaryRoot = path.resolve(import.meta.dirname, '../../..', 'tmp')
  await mkdir(temporaryRoot, { recursive: true })
  const directory = await mkdtemp(path.join(temporaryRoot, 'reldb-idle-'))
  if (!path.resolve(directory).startsWith(`${temporaryRoot}${path.sep}`))
    throw new Error('Refusing a directory outside the test temporary root')
  let lease: Awaited<ReturnType<typeof acquirePostgresContainer>> | undefined
  let observer: Pool | undefined
  let child: ReturnType<typeof fork> | undefined
  let closed: Promise<{ code: number | null, signal: NodeJS.Signals | null, timedOut: boolean }> | undefined
  let killTimer: ReturnType<typeof setTimeout> | undefined
  try {
    await build({
      config: false,
      entry: {
        index: path.resolve(import.meta.dirname, '../src/index.ts'),
      },
      outDir: path.join(directory, 'bundle'),
      format: ['esm'],
      platform: 'node',
      external: [
        '@h-ai/core',
        'better-sqlite3',
        'pg',
        'mysql2',
        'zod',
      ],
      silent: true,
    })
    const script = path.join(directory, 'application.mjs')
    await writeFile(script, `
import { core } from '@h-ai/core'
// 只验证数据库连接与关闭，不为短生命周期夹具创建 pretty 日志线程。
core.logger.configure({ format: 'json' })
const { reldb } = await import(${JSON.stringify(pathToFileURL(path.join(directory, 'bundle/index.js')).href)})
const config = JSON.parse(process.argv[2])
const initialized = await reldb.init(config)
if (!initialized.success) throw new Error(initialized.error.message)
const first = await reldb.sql.get('SELECT pg_backend_pid()::INTEGER AS pid')
if (!first.success) throw new Error(first.error.message)
process.on('message', async message => {
  if (message.action === 'probe') {
    const result = await reldb.sql.get('SELECT pg_backend_pid()::INTEGER AS pid')
    process.send({ stage: 'probed', result })
  }
  else if (message.action === 'transaction' || message.action === 'schema') {
    const hold = async sql => {
      const pid = await sql.get('SELECT pg_backend_pid()::INTEGER AS pid')
      if (!pid.success) throw new Error(pid.error.code)
      const resume = new Promise(resolve => process.once('message', resolve))
      process.send({ stage: message.action, backend: pid.data.pid })
      await resume
      return core.ok(undefined)
    }
    const result = message.action === 'transaction'
      ? await reldb.tx.wrapResult(hold)
      : await reldb.prepareSchema('lost-connection', ({ sql }) => hold(sql))
    process.send({ stage: message.action + '-result', success: result.success })
  }
  else if (message.action === 'close') {
    const result = await reldb.close()
    process.send({ stage: 'closed', result })
    process.disconnect()
  }
})
process.send({ stage: 'ready', pid: process.pid, backend: first.data.pid })
`)
    lease = await acquirePostgresContainer()
    const config = {
      type: 'postgresql',
      host: lease.host,
      port: lease.port,
      database: lease.database,
      user: lease.user,
      password: lease.password,
    }
    observer = new Pool(config)
    child = fork(script, [
      JSON.stringify(config),
    ], { windowsHide: true, silent: true })
    let output = ''
    child.stdout?.on('data', chunk => output += chunk.toString())
    child.stderr?.on('data', chunk => output += chunk.toString())
    let exited = false
    let timedOut = false
    closed = new Promise(resolve => child!.once('close', (code, signal) => {
      exited = true
      resolve({ code, signal, timedOut })
    }))
    killTimer = setTimeout(() => {
      timedOut = true
      child?.kill()
    }, 20_000)
    const reports = new Map<string, Record<string, unknown>>()
    child.on('message', (message) => {
      if (message && typeof message === 'object' && 'stage' in message && typeof message.stage === 'string') {
        // IPC 边界只接受带 stage 的普通消息，具体结果在断言中校验。
        reports.set(message.stage, message as Record<string, unknown>)
      }
    })
    await vi.waitFor(() => expect(reports.has('ready'), output).toBe(true), { timeout: 10_000 })
    expect(reports.get('ready')!.pid).not.toBe(process.pid)
    const oldBackend = reports.get('ready')!.backend
    const terminated = await observer.query<{ terminated: boolean }>('SELECT pg_terminate_backend($1) AS terminated', [oldBackend])
    expect(terminated.rows[0].terminated).toBe(true)
    await vi.waitFor(() => {
      expect(exited, output).toBe(false)
      expect(output).toContain('PostgreSQL idle connection error')
    }, { timeout: 5_000 })
    child.send({ action: 'probe' })
    await vi.waitFor(() => expect(reports.has('probed'), output).toBe(true), { timeout: 5_000 })
    expect(reports.get('probed')!.result).toEqual({
      success: true,
      data: {
        pid: expect.any(Number),
      },
    })
    expect(reports.get('probed')!.result).not.toEqual({
      success: true,
      data: { pid: oldBackend },
    })
    for (const action of ['transaction', 'schema']) {
      const before = output.split('PostgreSQL borrowed connection lost').length
      child.send({ action })
      await vi.waitFor(() => expect(reports.has(action), output).toBe(true), { timeout: 5000 })
      const killed = await observer.query<{ terminated: boolean }>('SELECT pg_terminate_backend($1) AS terminated', [reports.get(action)!.backend])
      expect(killed.rows[0].terminated).toBe(true)
      await vi.waitFor(() => {
        expect(exited, output).toBe(false)
        expect(output.split('PostgreSQL borrowed connection lost')).toHaveLength(before + 1)
      }, { timeout: 5000 })
      child.send({ action: 'resume' })
      await vi.waitFor(() => expect(reports.get(`${action}-result`)?.success, output).toBe(false), { timeout: 5000 })
    }
    reports.delete('probed')
    child.send({ action: 'probe' })
    await vi.waitFor(() => expect(reports.get('probed')?.result, output).toMatchObject({ success: true }), { timeout: 5000 })
    expect(output).not.toContain(lease.password)
    expect(output).not.toContain('terminating connection due to administrator command')
    child.send({ action: 'close' })
    await vi.waitFor(() => expect(reports.get('closed')?.result, output).toEqual({ success: true }), { timeout: 5_000 })
    expect(await closed, output).toEqual({ code: 0, signal: null, timedOut: false })
  }
  finally {
    if (child && child.exitCode === null)
      child.kill()
    await closed
    if (killTimer)
      clearTimeout(killTimer)
    await observer?.end()
    await lease?.release()
    await rm(directory, { recursive: true, force: true })
  }
}, 180_000)
