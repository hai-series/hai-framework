import { execFile, fork } from 'node:child_process'
import { once } from 'node:events'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mysqlEnv, postgresEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { HaiRunnerError, runner } from '../src/index.js'
import { observeEventFailure, value, verifyFinalization, verifyRetention, verifyStoredInputs } from './helpers/runner-storage.js'

const warmImage = process.env.HAI_TEST_RUNNER_ARTIFACT_IMAGE
const engine = (process.env.HAI_ACP_E2E_ENGINE ?? process.env.HAI_TEST_CONTAINER_ENGINE) === 'podman'
  ? 'podman'
  : 'docker'

async function leaseEnd(id: string) {
  const row = value(await reldb.sql.get<{ leased_until: string | number }>('SELECT leased_until FROM hai_runner_executions WHERE id = ?', [id]))
  return leaseMillis(row?.leased_until)
}

for (const [backend, setup] of [
  ['postgresql', postgresEnv],
  ['mysql', mysqlEnv],
] as const) {
  describe(`${backend} execution ownership`, () => {
    let release: (() => Promise<void>) | undefined
    let fixtureDatabase: Awaited<ReturnType<typeof setup>>['config']
    const first = runner.create()
    const second = runner.create()
    const scope = { tenantId: 'shared-test', userId: 'worker-owner' }

    beforeAll(async () => {
      const database = await setup()
      release = database.release
      fixtureDatabase = database.config
      expect((await reldb.init(database.config)).success).toBe(true)
      const image = warmImage
        ? (await promisify(execFile)(engine, [
            'image',
            'inspect',
            '--format',
            '{{.Id}}',
            warmImage,
          ])).stdout.trim().replace(/^(?:sha256:)?/u, 'sha256:')
        : undefined
      const environments = image
        ? [
            {
              id: 'tools',
              image,
              resources: {
                cpu: 0.5,
                memoryMiB: 128,
                pids: 24,
                scratchMiB: 64,
              },
            },
          ]
        : []
      const starts = await Promise.all([
        first.init({ nodeId: 'first', engine, environments }),
        second.init({ nodeId: 'second', engine, environments }),
      ])
      expect(starts).toEqual([
        { success: true, data: undefined },
        { success: true, data: undefined },
      ])
    }, 150_000)

    afterAll(async () => {
      try {
        await Promise.all([
          first.close(),
          second.close(),
        ])
      }
      finally {
        try {
          await reldb.close()
        }
        finally {
          await release?.()
        }
      }
    }, 30_000)

    it('读取共享库使用量和本地清理进度', async () => {
      const stats = await first.stats()
      expect(stats).toMatchObject({
        success: true,
        data: {
          executions: 0,
          events: 0,
          eventBytes: 0,
          oldestDueAt: null,
          cleanup: { failures: 0 },
        },
      })
      if (stats.success && backend === 'postgresql')
        expect(stats.data.storage?.map(row => row.table)).toContain('hai_runner_executions')
    })

    it('reads scoped stored inputs across page boundaries', () => verifyStoredInputs(first, second), 20_000)

    it('keeps manually retained jobs until a matching purge', () => verifyRetention(first, second), 20_000)

    it('外置事件提交后可从独立连接查询，确认后清空待发正文', async () => {
      const worker = runner.create()
      const kind = 'progress.external'
      const observed: number[] = []
      try {
        expect((await worker.init({
          nodeId: 'publisher',
          eventStorage: { mode: 'external' },
        }, {
          eventSink: {
            id: 'host',
            kinds: [kind],
            async publish(event) {
              const pending = await reldb.sql.get<{ pending_json: string }>(
                'SELECT pending_json FROM hai_runner_event_delivery WHERE id = ? AND execution_token = ?',
                [event.executionId, event.executionToken],
              )
              if (!pending.success || !pending.data?.pending_json)
                return 'conflict'
              if (backend === 'postgresql' && event.sequence === 1) {
                // 故意保持外置发布未确认，独立连接应能看到该执行续租。
                const deadline = await leaseEnd(event.executionId)
                await expect.poll(() => leaseEnd(event.executionId), { timeout: 3000 }).toBeGreaterThan(deadline)
              }
              observed.push(event.sequence)
              return 'committed'
            },
          },
        })).success).toBe(true)
        expect(worker.register(kind, async (_, context) => {
          for (const step of [1, 2])
            expect((await context.emit({ step })).success).toBe(true)
          return 'ok'
        }).success).toBe(true)
        const job = await worker.submit({ scope, kind, input: null })
        if (!job.success)
          throw new Error(job.error.message)
        await expect.poll(() => worker.eventStatus(scope, job.data.id), { timeout: 5000 }).toMatchObject({
          success: true,
          data: { state: 'succeeded', latestSequence: 2, pending: false },
        })
        expect(observed).toEqual([1, 2])
        expect(await reldb.sql.query('SELECT event_json FROM hai_runner_events WHERE execution_id = ?', [job.data.id]))
          .toMatchObject({ success: true, data: [] })
      }
      finally {
        await worker.close()
      }
    })

    it('排空不抢新单，保留续租、事件和控制消息，关闭后移除心跳', async () => {
      const worker = runner.create()
      const hold = Promise.withResolvers<void>()
      try {
        expect((await worker.init({ nodeId: 'retiring', pollMs: 20, leaseMs: 1000 })).success).toBe(true)
        expect(worker.register('retiring', async (input, context) => {
          if (input === 'hold') {
            await hold.promise
            if (!(await context.emit('after')).success)
              throw new Error('Lost lease')
          }
          return context.owner.nodeId
        }).success).toBe(true)
        const request = {
          scope,
          kind: 'retiring',
          input: 'hold',
          nodeId: 'retiring',
        }
        const task = await first.submit(request)
        if (!task.success)
          throw new Error(task.error.message)
        await expect.poll(() => worker.get(scope, task.data.id)).toMatchObject({
          data: { status: 'running' },
        })
        expect((await worker.drain()).success).toBe(true)
        expect(worker.isDraining).toBe(true)
        expect((await worker.drain()).success).toBe(true)
        expect(await second.nodes()).toMatchObject({
          data: expect.arrayContaining([
            expect.objectContaining({
              nodeId: 'retiring',
              draining: true,
              active: 1,
              slots: expect.objectContaining({
                default: { used: 1, limit: 8 },
              }),
            }),
          ]),
        })
        const unregister = second.register(request.kind, async () => 'second')
        if (!unregister.success)
          throw new Error(unregister.error.message)
        try {
          for (const child of [false, true]) {
            const next = await first.submit({
              scope,
              kind: request.kind,
              input: 'another',
              parentId: child ? task.data.id : undefined,
            })
            if (!next.success)
              throw new Error(next.error.message)
            await expect.poll(() => first.get(scope, next.data.id)).toMatchObject({
              data: {
                status: 'succeeded',
                output: child ? 'retiring' : 'second',
              },
            })
          }
          await new Promise(resolve => setTimeout(resolve, 1100))
          hold.resolve()
          await expect.poll(() => first.get(scope, task.data.id)).toMatchObject({
            data: { status: 'succeeded', output: 'retiring' },
          })
          expect(await first.eventsPage(scope, task.data.id)).toMatchObject({
            data: {
              latestSequence: 1,
              items: [
                { data: 'after' },
              ],
            },
          })
        }
        finally { unregister.data() }
      }
      finally {
        hold.resolve()
        await worker.close()
      }
      expect(await first.nodes()).toMatchObject({
        data: expect.not.arrayContaining([
          expect.objectContaining({ nodeId: 'retiring' }),
        ]),
      })
    })

    it.runIf(!!warmImage)('transfers one prewarmed container atomically between two executors', async () => {
      const pool = {
        key: 'tools',
        kind: 'tool.v1',
        environmentId: 'tools',
        minReady: 1,
        maxRunning: 1,
        maxTotal: 1,
      }
      for (const instance of [first, second]) {
        expect((await instance.register(pool.kind, async (_input, context) => {
          const previousUmask = process.umask(0o077)
          const launched = await context.start({
            command: '/bin/sh',
            args: [
              '-ec',
              [
                'test "$(stat -c %a /run/hai-config/warm-launch.json)" = 444',
                'test "$(stat -c %a /input/fixture)" = 444',
                'cat /input/fixture',
              ].join('\n'),
            ],
            inputs: { fixture: 'dmVyaWZpZWQ=' },
          }).finally(() => {
            process.umask(previousUmask)
          })
          if (!launched.success)
            throw new Error(launched.error.message)
          launched.data.stderr.resume()
          let output = ''
          for await (const chunk of launched.data.stdout)
            output += String(chunk)
          expect((await launched.data.wait()).code).toBe(0)
          return output
        })).success).toBe(true)
        expect(instance.registerWarmPool({
          ...pool,
          minReady: instance === first
            ? 1
            : 0,
        }).success).toBe(true)
      }
      const ready = () => reldb.sql.get<{ container_json: string | { id: string } }>(
        'SELECT container_json FROM hai_runner_executions WHERE state = \'running\' AND warm_state = \'ready\'',
      )
      await expect.poll(ready, { timeout: 8000 }).toMatchObject({
        success: true,
        data: {
          container_json: expect.anything(),
        },
      })
      const before = await ready()
      const job = await second.submit({
        scope,
        kind: pool.kind,
        input: null,
        capacityClass: 'tool',
        environmentId: 'tools',
        warmPool: true,
        concurrency: { key: pool.key, limit: 1 },
      })
      if (!job.success)
        throw new Error(job.error.message)
      await expect.poll(() => second.get(scope, job.data.id), { timeout: 8000 })
        .toMatchObject({
          success: true,
          data: { status: 'succeeded', output: 'verified' },
        })
      const receipt = await reldb.sql.get<{ container_json: string | { id: string } }>(
        'SELECT container_json FROM hai_runner_executions WHERE id = ?',
        [job.data.id],
      )
      expect(receipt).toEqual(before)
    }, 20_000)

    it('only lets one executor claim and publish the request accepted on two API instances', async () => {
      const calls: string[] = []
      for (const instance of [first, second]) {
        expect((await instance.register('once.v1', async (input, context) => {
          calls.push(context.owner.nodeId)
          expect((await context.emit({ owner: context.owner.nodeId })).success).toBe(true)
          return input
        })).success).toBe(true)
      }
      const payload = {
        scope,
        kind: 'once.v1',
        input: {
          text: 'a'.repeat(600),
        },
        idempotencyKey: 'same-operation',
      }
      const [a, b] = await Promise.all([
        first.submit(payload),
        second.submit(payload),
      ])
      expect(a.success && b.success).toBe(true)
      if (!a.success || !b.success)
        throw new Error('submission failed')
      expect(a.data.id).toBe(b.data.id)
      await expect.poll(() => second.get(scope, a.data.id), { timeout: 5000 })
        .toMatchObject({
          success: true,
          data: { status: 'succeeded', output: payload.input },
        })
      expect(calls).toHaveLength(1)
      expect(await first.events(scope, a.data.id)).toMatchObject({
        success: true,
        data: [
          {
            sequence: 1,
            data: { owner: calls[0] },
          },
        ],
      })
      expect(await first.find(scope, payload.kind, payload.idempotencyKey)).toMatchObject({
        success: true,
        data: { id: a.data.id },
      })
    })

    if (backend === 'postgresql') {
      it('按主体占用公平领取，跨主体服从活动并发组最小上限，核验后释放未知任务名额', async () => {
        const worker = runner.create()
        const kind = 'capacity.root'
        const nodeId = 'capacity'
        const started: string[] = []
        const submit = async (userId: string, input: string, limit?: number) => {
          const subject = { tenantId: 'capacity', userId }
          const { id } = value(await first.submit({
            nodeId,
            kind,
            scope: subject,
            input,
            concurrency: limit
              ? { key: 'shared', limit }
              : undefined,
          }))
          return {
            id,
            status: async () => value(await second.get(subject, id)).status,
          }
        }
        try {
          value(await worker.init({ nodeId, maxRunning: 1, maxRunningPerScope: 2 }))
          // 注册处理器前准备同一批候选。A 已满，B 仍有一个名额，B 的旧任务还占用跨主体的并发组。
          const held = [
            await submit('a', 'a1'),
            await submit('a', 'a2'),
            await submit('b', 'b1', 1),
          ].map(row => row.id)
          value(await reldb.sql.execute(`UPDATE hai_runner_executions SET state = 'unknown', reason = 'owner-lost'
            WHERE id IN (?, ?, ?)`, held))
          const full = await submit('a', 'full')
          const group = await submit('c', 'group', 8)
          const partial = await submit('b', 'partial')
          const free = await submit('c', 'free')
          // 显式确保 B 排在 C 之前，验证首要排序依据是占用数。
          value(await reldb.sql.execute('UPDATE hai_runner_executions SET created_at = ? WHERE id = ?', [
            reldb.config?.type === 'mysql'
              ? 1
              : new Date(1).toISOString(),
            partial.id,
          ]))
          value(worker.register(kind, async (input) => {
            started.push(String(input))
            return input
          }))
          await expect.poll(partial.status, { timeout: 5000 }).toBe('succeeded')
          expect(started).toEqual(['free', 'partial'])
          expect(await free.status()).toBe('succeeded')
          expect(await full.status()).toBe('queued')
          expect(await group.status()).toBe('queued')
          value(await reldb.sql.execute('UPDATE hai_runner_executions SET reconciled_at = updated_at WHERE id IN (?, ?, ?)', held))
          await expect.poll(full.status, { timeout: 5000 }).toBe('succeeded')
          await expect.poll(group.status, { timeout: 5000 }).toBe('succeeded')
          expect(started.slice(2).sort()).toEqual(['full', 'group'])
        }
        finally {
          await worker.close()
        }
      }, 20_000)

      it('结算持有共享锁时，其他节点仍可领取并完成普通根任务', async () => {
        const kind = 'settlement.parallel'
        const unregister = value(second.register(kind, async () => 'done'))
        const tx = value(await reldb.tx.begin())
        try {
          expect(value(await tx.get('SELECT id FROM hai_runner_gate WHERE id = 1 FOR KEY SHARE'))).toEqual({ id: '1' })
          const { id } = value(await first.submit({
            scope,
            kind,
            input: null,
            nodeId: 'second',
          }))
          await expect.poll(() => first.get(scope, id), { timeout: 5000 })
            .toMatchObject({
              success: true,
              data: { status: 'succeeded', output: 'done' },
            })
        }
        finally {
          value(await tx.rollback())
          unregister()
        }
      })

      it.each([
        'claim',
        'gate',
        'execution',
        'missing',
        'failure',
      ] as const)(
        '区分结算锁竞争与存储故障，恢复后不重放处理器（%s）',
        mode => verifyFinalization(first, second, mode),
        15_000,
      )

      it('五路持续写事件跨越初始租期，续租和事件均能提交', async () => {
        const worker = runner.create()
        const nodeId = 'event-stream'
        const kind = 'event-stream.v1'
        const leaseMs = 1500
        const stop = new AbortController()
        let written = 0
        try {
          value(await worker.init({ nodeId, leaseMs, pollMs: 30 }))
          value(worker.register(kind, async (_, ctx) => {
            await Promise.all(Array.from({ length: 5 }, async (_, lane) => {
              while (!stop.signal.aborted && !ctx.signal.aborted) {
                value(await ctx.emit({ lane }))
                written++
              }
            }))
            return written
          }))
          const { id } = value(await first.submit({ scope, nodeId, kind, input: null }))
          await expect.poll(() => written, { timeout: 5000 }).toBeGreaterThanOrEqual(5)
          const deadline = await leaseEnd(id)
          await expect.poll(() => leaseEnd(id), { timeout: 5000 }).toBeGreaterThan(deadline + leaseMs)
          stop.abort()
          await expect.poll(() => second.get(scope, id), { timeout: 5000 })
            .toMatchObject({
              success: true,
              data: { status: 'succeeded' },
            })
          expect(value(await first.eventStatus(scope, id)).latestSequence).toBe(written)
          expect(value(await first.get(scope, id)).output).toBe(written)
        }
        finally {
          stop.abort()
          await worker.close()
        }
      }, 20_000)

      it('扫尾跳过被长事务锁住的过期执行，其他节点仍能领取任务并结算排队超时', async () => {
        const worker = runner.create()
        const nodeId = 'sweep-owner'
        const kind = 'sweep.v1'
        const hold = Promise.withResolvers<void>()
        // 本用例故意保留未核验的 unknown，它仍占用主体名额。
        const blocked = { ...scope, userId: 'sweep-blocked' }
        const other = { ...scope, userId: 'independent' }
        try {
          value(await worker.init({ nodeId, leaseMs: 1200, pollMs: 30 }))
          value(worker.register(kind, async (_, ctx) => {
            value(await ctx.emit('started'))
            await hold.promise
            return 'late'
          }))
          value(second.register(kind, async () => 'ready'))
          const { id } = value(await first.submit({
            scope: blocked,
            nodeId,
            kind,
            input: null,
          }))
          await expect.poll(() => first.events(blocked, id)).toMatchObject({
            success: true,
            data: [
              { data: 'started' },
            ],
          })
          const lock = value(await reldb.tx.begin())
          try {
            expect(value(await lock.get('SELECT id FROM hai_runner_executions WHERE id = ? FOR UPDATE', [id]))).toEqual({ id })
            await expect.poll(() => lock.get(`SELECT leased_until::timestamptz <= clock_timestamp() AS expired
              FROM hai_runner_executions WHERE id = ?`, [id]), { timeout: 5000 })
              .toMatchObject({
                success: true,
                data: { expired: true },
              })
            const queued = value(await first.submit({
              scope: other,
              kind: 'sweep.absent',
              input: null,
              queueTimeoutMs: 100,
            }))
            const healthy = value(await first.submit({
              scope: other,
              nodeId: 'second',
              kind,
              input: null,
            }))
            await expect.poll(() => first.get(other, queued.id), { timeout: 3000 })
              .toMatchObject({
                success: true,
                data: { status: 'failed', failure: 'queue-timeout' },
              })
            await expect.poll(() => first.get(other, healthy.id), { timeout: 3000 })
              .toMatchObject({
                success: true,
                data: { status: 'succeeded', output: 'ready' },
              })
            expect(value(await lock.get('SELECT state FROM hai_runner_executions WHERE id = ?', [id]))).toEqual({ state: 'running' })
          }
          finally {
            value(await lock.rollback())
          }
          hold.resolve()
          await expect.poll(() => second.get(blocked, id), { timeout: 5000 })
            .toMatchObject({
              success: true,
              data: { status: 'unknown', failure: 'owner-lost', output: undefined },
            })
        }
        finally {
          hold.resolve()
          await worker.close()
        }
      }, 20_000)

      it('关联事件行锁超时与失败回执，重复请求保留已提交的写入且不重放', async () => {
        const worker = runner.create()
        const request = {
          scope,
          kind: 'event-lock.v1',
          nodeId: 'event-lock',
          input: null,
          idempotencyKey: 'report-1',
        }
        const resume = Promise.withResolvers<void>()
        const failed = Promise.withResolvers<string | number>()
        const failure = observeEventFailure()
        try {
          // 租约与 Compose 一致，确保验证的是事件行锁超时而非失租。
          expect((await worker.init({ nodeId: request.nodeId, leaseMs: 60_000 })).success).toBe(true)
          expect((await reldb.sql.execute('CREATE TABLE report_effects (id TEXT NOT NULL)')).success).toBe(true)
          expect(worker.register(request.kind, async (_input, ctx) => {
            const saved = await reldb.sql.execute('INSERT INTO report_effects VALUES (?)', [ctx.id])
            if (!saved.success)
              throw new Error('Report write failed')
            await resume.promise
            const emitted = await ctx.emit({ type: 'report', text: 'private-event-body' })
            if (!emitted.success) {
              failed.resolve(emitted.error.code)
              throw new Error('Report event failed')
            }
            return 'ok'
          }).success).toBe(true)
          const { id } = value(await first.submit(request))
          const effects = async () => value(await reldb.sql.query<{ id: string }>('SELECT id FROM report_effects ORDER BY id')).map(row => row.id)
          await expect.poll(effects, { timeout: 5000 }).toEqual([id])
          const lock = value(await reldb.tx.begin())
          try {
            expect(await lock.get('SELECT id FROM hai_runner_executions WHERE id = ? FOR UPDATE', [id]))
              .toMatchObject({
                success: true,
                data: { id },
              })
            resume.resolve()
            expect(await failed.promise).toBe(HaiRunnerError.UNAVAILABLE.code)
          }
          finally {
            value(await lock.rollback())
          }

          await expect.poll(() => second.get(scope, id), { timeout: 5000 })
            .toMatchObject({
              success: true,
              data: { status: 'failed', failure: 'handler-failed' },
            })
          expect(await first.events(scope, id)).toMatchObject({ success: true, data: [] })
          expect(await second.submit(request)).toMatchObject({
            success: true,
            data: { id },
          })
          expect(await effects()).toEqual([id])
          failure.verify(id, 'lock')

          const next = value(await second.submit({ ...request, idempotencyKey: 'report-2' }))
          await expect.poll(() => first.get(scope, next.id), { timeout: 5000 })
            .toMatchObject({
              success: true,
              data: { status: 'succeeded' },
            })
          expect(await second.events(scope, next.id)).toMatchObject({
            success: true,
            data: [
              { sequence: 1 },
            ],
          })
          expect(await effects()).toEqual([id, next.id].sort())
        }
        finally {
          failure.stop()
          resume.resolve()
          await worker.close()
          await reldb.ddl.dropTable('report_effects')
        }
      }, 30_000)
    }

    it.each(['renewal', 'completion'] as const)(
      'keeps expired ownership fenced when %s waits for a database row lock',
      async (operation) => {
        const executor = runner.create()
        const release = Promise.withResolvers<void>()
        const nodeId = `lease-lock-${operation}`
        const kind = 'lease-lock.v1'
        const lockScope = { ...scope, userId: nodeId }
        try {
          expect((await executor.init({ nodeId, leaseMs: 1000, pollMs: 20 })).success).toBe(true)
          expect(executor.register(kind, async (_input, context) => {
            expect((await context.emit('started')).success).toBe(true)
            const stopped = new Promise<void>((resolve) => {
              context.signal.addEventListener('abort', () => resolve(), { once: true })
              if (context.signal.aborted)
                resolve()
            })
            await Promise.race([release.promise, stopped])
            return 'completed'
          }).success).toBe(true)

          const receipt = await first.submit({
            scope: lockScope,
            kind,
            nodeId,
            input: null,
          })
          if (!receipt.success)
            throw new Error(receipt.error.message)
          const { id } = receipt.data
          await expect.poll(() => second.events(lockScope, id)).toMatchObject({
            success: true,
            data: [
              { data: 'started' },
            ],
          })

          const locked = await reldb.tx.begin()
          if (!locked.success)
            throw new Error(locked.error.message)
          try {
            expect(await locked.data.get('SELECT id FROM hai_runner_executions WHERE id = ? FOR UPDATE', [id]))
              .toMatchObject({
                success: true,
                data: { id },
              })
            if (operation === 'completion')
              release.resolve()
            const clock = backend === 'postgresql'
              ? `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
              : 'CAST(UNIX_TIMESTAMP(SYSDATE(3)) * 1000 AS UNSIGNED)'
            await expect.poll(() => locked.data.get(`SELECT CASE WHEN leased_until <= ${clock} THEN 1 ELSE 0 END AS expired
              FROM hai_runner_executions WHERE id = ?`, [id]), { timeout: 5000 })
              .toMatchObject({
                success: true,
                data: { expired: 1 },
              })
          }
          finally {
            expect((await locked.data.commit()).success).toBe(true)
          }
          await expect.poll(() => second.get(lockScope, id), { timeout: 5000 }).toMatchObject({
            success: true,
            data: { status: 'unknown', failure: 'owner-lost', output: undefined },
          })
        }
        finally {
          release.resolve()
          await executor.close()
        }
      },
      15_000,
    )

    it('renews another execution while the scheduling gate and an unrelated row are locked', async () => {
      const executor = runner.create()
      const finish = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      // 被故意锁过租期的记录继续占额度，使用专用主体以隔离后续核验场景。
      const heartbeatScope = { ...scope, userId: 'heartbeat-test' }
      const nodeId = 'independent-heartbeats'
      const kind = 'independent-heartbeats.v1'
      const queuedKind = 'queued-during-heartbeats.v1'
      const leaseMs = 1200
      const databaseClock = backend === 'postgresql'
        ? `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
        : 'CAST(UNIX_TIMESTAMP(SYSDATE(3)) * 1000 AS UNSIGNED)'
      try {
        expect((await executor.init({ nodeId, leaseMs, pollMs: 20 })).success).toBe(true)
        expect(executor.register(kind, async (input, context) => {
          expect((await context.emit('started')).success).toBe(true)
          await (input === 'blocked'
            ? finish.promise
            : release.promise)
          return input
        }).success).toBe(true)
        const blocked = await first.submit({
          scope: heartbeatScope,
          kind,
          nodeId,
          input: 'blocked',
        })
        const healthy = await first.submit({
          scope: heartbeatScope,
          kind,
          nodeId,
          input: 'healthy',
        })
        const queued = await first.submit({
          scope: heartbeatScope,
          kind: queuedKind,
          nodeId,
          input: 'queued',
          queueTimeoutMs: 10_000,
        })
        if (!blocked.success || !healthy.success || !queued.success)
          throw new Error('Could not submit heartbeat checks')
        for (const id of [blocked.data.id, healthy.data.id]) {
          await expect.poll(() => second.events(heartbeatScope, id)).toMatchObject({
            success: true,
            data: [
              { data: 'started' },
            ],
          })
        }
        const locked = await reldb.tx.begin()
        if (!locked.success)
          throw new Error(locked.error.message)
        try {
          expect((await locked.data.get('SELECT id FROM hai_runner_gate WHERE id = 1 FOR UPDATE')).success).toBe(true)
          expect((await locked.data.get('SELECT id FROM hai_runner_executions WHERE id = ? FOR UPDATE', [blocked.data.id])).success).toBe(true)
          expect(executor.register(queuedKind, async () => 'queued').success).toBe(true)
          const lease = () => reldb.sql.get<{ leased_until: string, valid: number }>(
            `SELECT leased_until, CASE WHEN leased_until > ${databaseClock} THEN 1 ELSE 0 END AS valid FROM hai_runner_executions WHERE id = ?`,
            [healthy.data.id],
          )
          const before = await lease()
          if (!before.success || !before.data)
            throw new Error('Could not read the independent lease')
          finish.resolve()
          await expect.poll(() => locked.data.get(`SELECT CASE WHEN leased_until <= ${databaseClock} THEN 1 ELSE 0 END AS expired
            FROM hai_runner_executions WHERE id = ?`, [blocked.data.id]), { timeout: 5000 })
            .toMatchObject({
              success: true,
              data: { expired: 1 },
            })
          const minimumDeadline = leaseMillis(before.data.leased_until) + leaseMs
          await expect.poll(async () => {
            const observed = await lease()
            return observed.success && Number(observed.data?.valid) === 1 && leaseMillis(observed.data?.leased_until) > minimumDeadline
          }, { timeout: 5000 }).toBe(true)
        }
        finally {
          expect((await locked.data.commit()).success).toBe(true)
        }
        release.resolve()
        await expect.poll(() => second.get(heartbeatScope, healthy.data.id)).toMatchObject({
          success: true,
          data: { status: 'succeeded', output: 'healthy' },
        })
        await expect.poll(() => second.get(heartbeatScope, queued.data.id)).toMatchObject({
          success: true,
          data: { status: 'succeeded', output: 'queued' },
        })
      }
      finally {
        finish.resolve()
        release.resolve()
        expect((await executor.close()).success).toBe(true)
      }
    }, 15_000)

    it('removes expired terminal jobs and their events in bounded maintenance while preserving unresolved children', async () => {
      const live = Promise.withResolvers<void>()
      const request = {
        scope,
        kind: 'retention.v1',
        input: { example: 'short-lived' },
        idempotencyKey: 'aged-parent',
      }
      for (const instance of [first, second]) {
        expect(instance.register(request.kind, async (input, context) => {
          expect((await context.emit({ ready: true })).success).toBe(true)
          await live.promise
          return input
        }).success).toBe(true)
      }
      try {
        const parent = await first.submit(request)
        if (!parent.success)
          throw new Error(parent.error.message)
        await expect.poll(() => second.get(scope, parent.data.id)).toMatchObject({
          success: true,
          data: { status: 'running' },
        })
        const children = await Promise.all(['unknown-child', 'finished-child'].map(idempotencyKey => first.submit({
          ...request,
          parentId: parent.data.id,
          idempotencyKey,
        })))
        const [unresolved, terminal] = children
        if (!unresolved.success || !terminal.success)
          throw new Error('Child submission failed')
        await expect.poll(async () => Promise.all(children.map(child => child.success && first.events(scope, child.data.id))))
          .toMatchObject([
            {
              success: true,
              data: [
                { sequence: 1 },
              ],
            },
            {
              success: true,
              data: [
                { sequence: 1 },
              ],
            },
          ])
        expect((await reldb.sql.execute('UPDATE hai_runner_executions SET leased_until = ? WHERE id = ?', [
          reldb.config?.type === 'mysql'
            ? 0
            : new Date(0).toISOString(),
          unresolved.data.id,
        ])).success).toBe(true)
        await expect.poll(() => second.get(scope, unresolved.data.id)).toMatchObject({
          success: true,
          data: { status: 'unknown' },
        })
        live.resolve()
        await expect.poll(() => first.get(scope, parent.data.id)).toMatchObject({
          success: true,
          data: { status: 'succeeded' },
        })
        await expect.poll(() => second.get(scope, terminal.data.id)).toMatchObject({
          success: true,
          data: {
            status: expect.stringMatching(/^(?:cancelled|succeeded)$/),
          },
        })
        expect((await first.submit(request)).success).toBe(true)
        expect((await reldb.sql.execute('UPDATE hai_runner_executions SET updated_at = ? WHERE id IN (?, ?, ?)', [
          reldb.config?.type === 'mysql'
            ? 0
            : new Date(0).toISOString(),
          parent.data.id,
          unresolved.data.id,
          terminal.data.id,
        ])).success).toBe(true)
        await expect.poll(() => first.get(scope, terminal.data.id), { timeout: 5000 })
          .toMatchObject({ success: false })
        expect(await second.get(scope, parent.data.id)).toMatchObject({ success: true })
        expect(await second.get(scope, unresolved.data.id)).toMatchObject({
          success: true,
          data: { status: 'unknown' },
        })
        const events = await reldb.sql.get<{ total: string | number }>('SELECT COUNT(*) AS total FROM hai_runner_events WHERE execution_id = ?', [terminal.data.id])
        expect(events.success && Number(events.data?.total)).toBe(0)
        expect((await reldb.sql.execute('UPDATE hai_runner_executions SET reconciled_at = ? WHERE id = ?', [
          reldb.config?.type === 'mysql'
            ? 1
            : new Date(1).toISOString(),
          unresolved.data.id,
        ])).success).toBe(true)
        await expect.poll(() => second.find(scope, request.kind, request.idempotencyKey), { timeout: 5000 })
          .toMatchObject({ success: true, data: undefined })
        expect(await first.events(scope, parent.data.id)).toMatchObject({ success: false })
      }
      finally {
        live.resolve()
      }
    }, 20_000)

    it.runIf(process.platform === 'linux')('reconciles only after the original host process and the parent are verified stopped', async () => {
      const nodeId = 'owner-recovery'
      const review = { operatorId: 'ops', reason: 'Confirmed host resources stopped', hostResourcesStopped: true } as const
      const child = fork(fileURLToPath(new URL('./fixtures/runner-owner-node.mjs', import.meta.url)), [], {
        execArgv: [],
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
        env: {
          ...process.env,
          HAI_TEST_RUNNER_OWNER: JSON.stringify({ database: fixtureDatabase, nodeId }),
        },
      })
      const exit = once(child, 'exit')
      const replacement = runner.create()
      const request = { scope, kind: 'owner.v1', input: null }
      const hold = Promise.withResolvers<void>()
      try {
        const [ready] = await once(child, 'message', {
          signal: AbortSignal.timeout(5000),
        })
        expect(ready).toEqual({ ready: true })
        const parent = await first.submit({ ...request, nodeId, idempotencyKey: 'original-owner' })
        if (!parent.success)
          throw new Error(parent.error.message)
        await expect.poll(() => first.events(scope, parent.data.id)).toMatchObject({
          success: true,
          data: [
            {
              data: { entered: true },
            },
          ],
        })
        const control = await second.submit({ ...request, parentId: parent.data.id, idempotencyKey: 'original-control' })
        if (!control.success)
          throw new Error(control.error.message)
        await expect.poll(() => second.events(scope, control.data.id)).toMatchObject({
          success: true,
          data: [
            {
              data: { entered: true },
            },
          ],
        })
        expect((await reldb.sql.execute('UPDATE hai_runner_executions SET leased_until = ? WHERE id IN (?, ?)', [
          reldb.config?.type === 'mysql'
            ? 0
            : new Date(0).toISOString(),
          parent.data.id,
          control.data.id,
        ])).success)
          .toBe(true)
        await expect.poll(() => second.get(scope, control.data.id)).toMatchObject({
          success: true,
          data: { status: 'unknown' },
        })
        expect((await replacement.init({ nodeId, maxControlRunning: 1 })).success).toBe(true)
        expect((await replacement.reconcileUnknown(scope, parent.data.id, review)).success).toBe(false)

        expect(child.kill('SIGKILL')).toBe(true)
        await exit
        expect(replacement.register(request.kind, async (input, context) => {
          if (!context.parentId) {
            expect((await context.emit({ entered: true })).success).toBe(true)
            await hold.promise
          }
          return input
        }).success).toBe(true)
        const fresh = await first.submit({ ...request, nodeId, idempotencyKey: 'fresh-owner' })
        if (!fresh.success)
          throw new Error(fresh.error.message)
        await expect.poll(() => first.events(scope, fresh.data.id)).toMatchObject({
          success: true,
          data: [
            {
              data: { entered: true },
            },
          ],
        })
        const queued = await first.submit({ ...request, parentId: fresh.data.id })
        if (!queued.success)
          throw new Error(queued.error.message)
        expect(await first.get(scope, queued.data.id)).toMatchObject({
          success: true,
          data: { status: 'queued' },
        })
        expect((await replacement.reconcileUnknown(scope, control.data.id, review)).success).toBe(false)
        expect((await replacement.reconcileUnknown(scope, parent.data.id, { operatorId: 'ops', reason: 'Missing attestation' })).success).toBe(false)
        expect(await replacement.reconcileUnknown(scope, parent.data.id, review)).toMatchObject({
          success: true,
          data: {
            status: 'unknown',
            failure: 'owner-lost',
            reconciledAt: expect.any(String),
          },
        })
        expect(await replacement.reconcileUnknown(scope, control.data.id, review)).toMatchObject({
          success: true,
          data: {
            status: 'unknown',
            failure: 'owner-lost',
            reconciledAt: expect.any(String),
          },
        })
        await expect.poll(() => second.get(scope, queued.data.id)).toMatchObject({
          success: true,
          data: { status: 'succeeded' },
        })
        expect(await first.submit({ ...request, nodeId, idempotencyKey: 'original-owner' })).toMatchObject({
          success: true,
          data: { id: parent.data.id, status: 'unknown' },
        })
      }
      finally {
        if (child.exitCode === null && child.signalCode === null)
          child.kill('SIGKILL')
        await exit
        hold.resolve()
        await replacement.close()
      }
    }, 20_000)

    it('协调行缺失时拒绝取消，恢复后另一实例可以安全取消', async () => {
      const { id } = value(await first.submit({ scope, kind: 'missing-gate', input: null }))
      const removed = await reldb.sql.execute('DELETE FROM hai_runner_gate WHERE id = 1')
      expect(removed).toMatchObject({
        success: true,
        data: { changes: 1 },
      })
      try {
        expect(await second.cancel(scope, id)).toMatchObject({
          success: false,
          error: { code: HaiRunnerError.UNAVAILABLE.code },
        })
        expect(await first.get(scope, id)).toMatchObject({
          success: true,
          data: { status: 'queued' },
        })
      }
      finally {
        const restored = await reldb.sql.execute('INSERT INTO hai_runner_gate (id, revision) VALUES (1, 0)')
        expect(restored.success).toBe(true)
      }
      expect(await first.cancel(scope, id)).toMatchObject({
        success: true,
        data: { status: 'cancelled' },
      })
    })

    it('调度门被占用时独立租户仍可入队', async () => {
      const tx = value(await reldb.tx.begin())
      const ids: string[] = []
      try {
        expect(value(await tx.get('SELECT id FROM hai_runner_gate WHERE id = 1 FOR UPDATE'))).toBeTruthy()
        const submissions = Promise.all([first, second].map(async (node, index) => {
          const result = await node.submit({
            scope: { ...scope, tenantId: `gate-${index}` },
            kind: 'independent',
            input: null,
          })
          if (result.success)
            ids.push(result.data.id)
          return result.success
        }))
        const deadline = AbortSignal.timeout(1500)
        expect(await Promise.race([
          submissions,
          new Promise(resolve => deadline.addEventListener('abort', () => resolve(null))),
        ])).toEqual([true, true])
      }
      finally {
        value(await tx.rollback())
      }
      expect(ids).toHaveLength(2)
    })

    it('独立分片在全局容量边缘退回串行复核，不超卖也不重复受理', async () => {
      const queued = async () => {
        const result = await reldb.sql.get<{ total: number | string }>('SELECT COUNT(*) AS total FROM hai_runner_executions WHERE state = \'queued\' AND parent_id IS NULL')
        return Number(value(result)?.total)
      }
      const initial = await queued()
      const nodes = [
        runner.create(),
        runner.create(),
      ]
      const maxQueued = initial + 17
      try {
        for (const [index, node] of nodes.entries())
          expect((await node.init({ nodeId: `admit-${index}`, executor: false, maxQueued })).success).toBe(true)
        const submit = (i: number) => nodes[i % 2]!.submit({
          scope: { ...scope, tenantId: `cap-${i}` },
          kind: 'capacity',
          input: null,
          idempotencyKey: 'one',
        })
        const results = await Promise.all(Array.from({ length: 30 }, (_, i) => submit(i)))
        expect(results.filter(result => result.success)).toHaveLength(17)
        const index = results.findIndex(result => result.success)
        const accepted = results[index]!
        if (accepted.success) {
          expect(await submit(index)).toMatchObject({
            success: true,
            data: { id: accepted.data.id },
          })
        }
        expect(await queued()).toBe(maxQueued)
      }
      finally {
        await Promise.all(nodes.map(node => node.close()))
      }
    }, 30_000)
  })
}

function leaseMillis(time?: number | string) {
  return typeof time === 'string' && time.length === 24
    ? Date.parse(time)
    : Number(time)
}
