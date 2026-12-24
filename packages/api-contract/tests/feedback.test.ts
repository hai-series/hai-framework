import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { apiContract, FeedbackAddMessageInputSchema, FeedbackLimitsSchema, FeedbackListInputSchema, FeedbackSetStatusInputSchema, FeedbackSubmitInputSchema } from '../src/index.js'

describe('反馈契约', () => {
  const id = randomUUID()
  const file = { name: 'instructions.txt', contentType: 'text/plain', dataBase64: 'YQ==' }
  const defaultWrites = apiContract.createFeedbackWriteSchemas(FeedbackLimitsSchema.parse({}))

  it('反馈检索校验提交时间半开区间及关键词，拒绝伪造身份和无效边界', () => {
    expect(FeedbackListInputSchema.parse({ search: '  交付  ', startTime: '0', endTime: '120' }))
      .toEqual({ search: '交付', startTime: 0, endTime: 120 })
    for (const input of [
      { startTime: 1, endTime: 1 },
      { startTime: 2, endTime: 1 },
      { startTime: false },
      { endTime: '' },
      { startTime: -1 },
      { endTime: '9007199254740992' },
      {
        search: 'a'.repeat(257),
      },
      { userId: 'other' },
    ]) {
      expect(FeedbackListInputSchema.safeParse(input).success).toBe(false)
    }
  })

  it('允许纯文件的提交和双向消息，身份字段由服务端决定', () => {
    expect(FeedbackSubmitInputSchema.parse({
      id,
      body: '',
      attachments: [file],
    }).attachments).toEqual([file])
    expect(FeedbackSubmitInputSchema.safeParse({ id, body: ' ', userId: 'untrusted' }).success).toBe(false)
    expect(FeedbackAddMessageInputSchema.safeParse({
      id,
      messageId: randomUUID(),
      kind: 'request_info',
      body: '',
      attachments: [file],
    }).success).toBe(true)
    expect(FeedbackSetStatusInputSchema.safeParse({ id, status: 'awaiting_user' }).success).toBe(false)
    expect(apiContract.pathOf(apiContract.feedback.reports.listMine)).toBe('/feedback/my-reports')
    expect(apiContract.pathOf(apiContract.feedback.reports.addMessage)).toBe('/feedback/reports/{id}/messages')
  })

  it('拒绝空提交、非法文件名、损坏 Base64 与大小超限', () => {
    const encode = (size: number) => Buffer.alloc(size).toString('base64')
    for (const attachments of [
      [],
      [
        { ...file, name: 'folder/file.txt' },
      ],
      [
        { ...file, dataBase64: 'invalid?' },
      ],
      Array.from({ length: 6 }).fill(file),
      [
        {
          ...file,
          dataBase64: encode(5 * 1024 * 1024 + 1),
        },
      ],
      Array.from({ length: 3 }, () => ({
        ...file,
        dataBase64: encode(4 * 1024 * 1024),
      })),
    ]) {
      expect(defaultWrites.submit.safeParse({ id, body: '', attachments }).success).toBe(false)
    }
  })

  it('首帖的现场独立分类并计入总量，消息和补充请求拒绝现场字段', () => {
    const replay = { name: 'replay.json', contentType: 'application/json', dataBase64: 'W3t9XQ==' }
    expect(FeedbackSubmitInputSchema.safeParse({
      id,
      body: '',
      capture: { replay, includeServerLogs: true },
    }).success).toBe(true)
    expect(FeedbackSubmitInputSchema.safeParse({
      id,
      body: '',
      capture: { screenshot: replay },
    }).success).toBe(false)
    expect(FeedbackAddMessageInputSchema.safeParse({
      id,
      messageId: randomUUID(),
      body: 'More details',
      kind: 'request_info',
      capture: { replay },
    }).success).toBe(false)
    const full = {
      ...file,
      dataBase64: Buffer.alloc(5 * 1024 * 1024).toString('base64'),
    }
    expect(defaultWrites.submit.safeParse({
      id,
      body: '',
      attachments: [full, full],
      capture: { replay },
    }).success).toBe(false)
    const logs = {
      ...replay,
      dataBase64: Buffer.alloc(512 * 1024 + 1).toString('base64'),
    }
    expect(defaultWrites.submit.safeParse({
      id,
      body: '',
      capture: { browserLogs: logs },
    }).success).toBe(false)
  })
})
