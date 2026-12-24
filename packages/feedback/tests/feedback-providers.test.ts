import type { DbTestEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mysqlEnv, postgresEnv, sqliteMemoryEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { feedback, HaiFeedbackError } from '../src/index.js'

const owner = {
  scopeId: 'team-A',
  userId: 'account-A',
  permissions: ['feedback:create'],
}
const staff = {
  scopeId: owner.scopeId,
  userId: 'staff',
  permissions: ['feedback:read', 'feedback:process'],
}

describe.each([
  ['SQLite', sqliteMemoryEnv],
  ['PostgreSQL', postgresEnv],
  ['MySQL', mysqlEnv],
] as const)('%s 反馈数据库', (_label, createEnvironment) => {
  let environment: DbTestEnv | undefined

  beforeAll(async () => {
    environment = await createEnvironment()
    expect(await reldb.init(environment.config)).toMatchObject({ success: true })
    expect(await feedback.init({ appId: 'order-app' })).toMatchObject({ success: true })
  }, 180_000)

  afterAll(async () => {
    try {
      await feedback.close()
      await reldb.close()
    }
    finally {
      await environment?.release?.()
    }
  }, 60_000)

  it('保存超过 64 KiB 的消息附件，较长正文与附件重启后仍完整', async () => {
    const id = randomUUID()
    const body = '注文を確認してください。'.repeat(150)
    const file = {
      name: 'instructions.dat',
      contentType: 'application/octet-stream',
      dataBase64: Buffer.alloc(100_000, 0xC8).toString('base64'),
    }
    expect(await feedback.submit({ id, body }, owner)).toMatchObject({
      success: true,
      data: { body },
    })
    const result = await feedback.addMessage({
      id,
      messageId: randomUUID(),
      kind: 'request_info',
      body,
      attachments: [file],
    }, staff)
    expect(result.success).toBe(true)
    if (!result.success)
      return

    expect((await feedback.close()).success).toBe(true)
    expect((await feedback.init({ appId: 'order-app' })).success).toBe(true)
    expect(await feedback.get(id, owner)).toMatchObject({
      success: true,
      data: {
        report: { body, status: 'awaiting_user' },
      },
    })
    const attachmentId = result.data.attachments[0]!.id
    expect(await feedback.getAttachment({ id, attachmentId }, owner)).toMatchObject({ success: true, data: file })
  })

  it('列表和对话接口按精确范围及作者校验身份', async () => {
    const id = randomUUID()
    expect((await feedback.submit({ id, body: 'Scoped report' }, owner)).success).toBe(true)
    for (const scopeId of ['team-a', 'téam-A', 'team-A ']) {
      expect(await feedback.listMessages({ id }, { ...staff, scopeId })).toMatchObject({
        success: false,
        error: { code: HaiFeedbackError.NOT_FOUND.code },
      })
      expect(await feedback.list({}, { ...staff, scopeId })).toMatchObject({
        success: true,
        data: { total: 0 },
      })
    }
    expect(await feedback.listMine({}, { ...owner, userId: 'account-a' })).toMatchObject({
      success: true,
      data: { total: 0 },
    })
  })

  it('按首帖字面关键词与提交时间筛选后分页，权限与总数使用相同范围', async () => {
    const author = { ...owner, scopeId: 'search' }
    const reader = { ...staff, scopeId: author.scopeId }
    const submit = async (body: string, created: number, context = author) => {
      const id = randomUUID()
      expect((await feedback.submit({ id, body }, context)).success).toBe(true)
      expect((await reldb.sql.execute('UPDATE hai_feedback_reports SET created_at = ? WHERE id = ?', [created, id])).success).toBe(true)
      return id
    }
    const id = await submit('订单 A!%_b', 1000)
    await submit('订单 a!%_B', 1999, { ...author, userId: 'second' })
    await submit('订单 A!%_b', 2000)
    await submit('订单 A!xxb', 1500)
    await submit('订单 A!%_b', 1500, owner)
    const replyOnly = await submit('其他', 1500)
    expect((await feedback.addMessage({
      id: replyOnly,
      messageId: randomUUID(),
      kind: 'reply',
      body: '订单 A!%_b',
    }, author)).success).toBe(true)
    const filter = {
      search: '  a!%_b ',
      startTime: 1000,
      endTime: 2000,
      status: 'pending' as const,
    }
    expect(await feedback.listMine(filter, author)).toMatchObject({
      success: true,
      data: {
        total: 1,
        items: [
          { id },
        ],
      },
    })
    expect(await feedback.list(filter, author)).toMatchObject({ success: false })
    const page = await feedback.list({ ...filter, page: 2, pageSize: 1 }, reader)
    expect(page).toMatchObject({
      success: true,
      data: { total: 2, page: 2 },
    })
    if (page.success)
      expect(page.data.items).toHaveLength(1)
    expect(await feedback.list({ ...filter, page: 3, pageSize: 1 }, reader)).toMatchObject({
      success: true,
      data: { total: 2, items: [] },
    })
    expect(await feedback.list({ ...filter, status: 'handled' }, reader)).toMatchObject({
      success: true,
      data: { total: 0 },
    })
    expect(await feedback.list({ startTime: 2000, endTime: 1000 }, reader)).toMatchObject({ success: false })
  })

  it('写入和清理节点的时钟偏差不会提前隐藏或清理反馈', async () => {
    const id = randomUUID()
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now - 86_400_000 + 30_000)
    try {
      expect((await feedback.submit({ id, body: 'Fresh' }, owner)).success).toBe(true)
      clock.mockReturnValue(now + 60_000)
      expect((await feedback.init({
        appId: 'order-app',
        retention: { days: 1 },
      })).success).toBe(true)
      expect(await feedback.get(id, owner)).toMatchObject({
        success: true,
        data: {
          report: { id },
        },
      })
    }
    finally {
      clock.mockRestore()
    }
  })

  it('已过期的 ID 在清理前重试不会重新插入', async () => {
    expect((await feedback.init({
      appId: 'order-app',
      retention: { days: 1 },
    })).success).toBe(true)
    const input = {
      id: randomUUID(),
      body: 'Expired',
    }
    expect((await feedback.submit(input, owner)).success).toBe(true)
    expect((await reldb.sql.execute('UPDATE hai_feedback_reports SET updated_at = 0 WHERE id = ?', [input.id])).success).toBe(true)
    expect(await feedback.submit(input, owner)).toMatchObject({
      success: false,
      error: { code: HaiFeedbackError.NOT_FOUND.code },
    })
  })

  if (_label === 'PostgreSQL') {
    it('删除等待行锁期间有新活动时，提交后复核最新时间并保留反馈', async () => {
      const id = randomUUID()
      const created = await feedback.submit({ id, body: 'Updated while blocked' }, owner)
      if (!created.success)
        throw new Error(created.error.message)
      expect((await reldb.sql.execute('UPDATE hai_feedback_reports SET updated_at = 0 WHERE id = ?', [id])).success).toBe(true)

      // 在真实清理流程选出候选后再持锁，避免建表检查阻塞在同一事务上。
      const selected = Promise.withResolvers<void>()
      const resume = Promise.withResolvers<void>()
      const execute = reldb.sql.execute.bind(reldb.sql)
      const spy = vi.spyOn(reldb.sql, 'execute').mockImplementation(async (sql, params) => {
        if (sql.startsWith('DELETE FROM hai_feedback_reports')) {
          selected.resolve()
          await resume.promise
        }
        return execute(sql, params)
      })
      try {
        expect((await feedback.init({
          appId: 'order-app',
          retention: { days: 1 },
        })).success).toBe(true)
        await selected.promise
        const begun = await reldb.tx.begin()
        if (!begun.success)
          throw new Error(begun.error.message)
        const tx = begun.data
        let committed = false
        try {
          expect((await tx.execute('UPDATE hai_feedback_reports SET updated_at = ? WHERE id = ?', [created.data.updatedAt, id])).success).toBe(true)
          const session = await tx.get<{ pid: number }>('SELECT pg_backend_pid() AS pid')
          if (!session.success || !session.data)
            throw new Error('Missing PostgreSQL session')
          const { pid } = session.data
          resume.resolve()
          await vi.waitFor(async () => {
            const blocked = await reldb.sql.get('SELECT pid FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid))', [pid])
            expect(blocked.success && blocked.data).toBeTruthy()
          })
          committed = (await tx.commit()).success
          expect(committed).toBe(true)
        }
        finally {
          if (!committed)
            await tx.rollback()
        }
      }
      finally {
        resume.resolve()
        spy.mockRestore()
        await feedback.close()
      }
      expect((await feedback.init({ appId: 'order-app' })).success).toBe(true)
      expect(await feedback.get(id, owner)).toMatchObject({
        success: true,
        data: {
          report: { id },
        },
      })
    })
  }

  it('启动时只级联清理本应用到期反馈，同库的其他应用继续保留', async () => {
    const id = randomUUID()
    const otherAppId = randomUUID()
    const attachment = { name: 'steps.txt', contentType: 'text/plain', dataBase64: 'YQ==' }
    expect(await feedback.submit({
      id,
      body: 'Old report',
      attachments: [attachment],
    }, owner)).toMatchObject({ success: true })
    expect(await feedback.addMessage({
      id,
      messageId: randomUUID(),
      kind: 'reply',
      body: 'Review',
      attachments: [attachment],
    }, staff)).toMatchObject({ success: true })
    expect(await feedback.setStatus({ id, status: 'handled' }, staff)).toMatchObject({ success: true })
    expect(await feedback.init({ appId: 'Order-App' })).toMatchObject({ success: true })
    expect(await feedback.submit({ id: otherAppId, body: 'Other application' }, owner)).toMatchObject({ success: true })
    const old = Date.now() - 2 * 86_400_000
    expect(await reldb.sql.execute('UPDATE hai_feedback_reports SET updated_at = ? WHERE id IN (?, ?)', [old, id, otherAppId])).toMatchObject({ success: true })
    expect(await feedback.init({
      appId: 'order-app',
      retention: { days: 1 },
    })).toMatchObject({ success: true })
    await vi.waitFor(async () => {
      expect(await reldb.sql.query('SELECT id FROM hai_feedback_reports WHERE id IN (?, ?)', [id, otherAppId])).toMatchObject({
        success: true,
        data: [
          { id: otherAppId },
        ],
      })
    })
    expect(await reldb.sql.query('SELECT id FROM hai_feedback_messages WHERE report_id = ?', [id])).toMatchObject({ success: true, data: [] })
    expect(await reldb.sql.query('SELECT id FROM hai_feedback_attachments WHERE report_id = ?', [id])).toMatchObject({ success: true, data: [] })
  })
})
