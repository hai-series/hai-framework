import type { ResponseMessage } from './genui.js'
import { z } from 'zod'
import { chartSnapshotSchema } from './genui.js'

export const id = z.uuid()
// 回执含两个 64 位标识及最多 128 个 UTF-16 单元的键，预留 JSON 转义和 base64url 开销。
export const toolReceiptLimit = 2048
export const mode = z.enum(['auto', 'shared', 'user', 'task'])
export const profile = z.enum(['read-only', 'workspace', 'full-access'])
export const decision = z.enum([
  'allow-once',
  'allow-session',
  'always-allow',
  'deny',
])
const agentId = z.string().regex(/^[\w.-]{1,100}$/u)

export const settingsSchema = z.object({
  agentId: z.union([
    agentId,
    z.literal(''),
  ]).default(''),
  modelId: agentId.optional(),
  mode: mode.default('auto'),
  profile: profile.default('workspace'),
  project: agentId.optional(),
  tools: z.array(agentId).max(12).default([]),
  rules: z.array(agentId).max(32).default([]),
  output: z.enum(['text', 'json']).default('text'),
  approval: z.enum(['on-request', 'never']).default('on-request'),
  runTimeoutMs: z.number().int().min(1000).max(600_000).optional(),
  reasoningEffort: agentId.optional(),
})

export const prefsSchema = z.object({
  agentId: z.union([
    agentId,
    z.literal(''),
  ]).default(''),
  mode: mode.default('auto'),
  voice: z.string().trim().max(100).default(''),
  preference: z.string().trim().max(3000).default(''),
  memoryRead: z.boolean().default(false),
  memoryWrite: z.enum(['none', 'confirm', 'on-success']).default('confirm'),
})

export const sendSchema = z.object({
  type: z.literal('send'),
  task: id,
  turn: id,
  text: z.string().trim().min(1).max(24_000),
  knowledge: z.array(id).max(6).default([]),
  files: z.array(id).max(8).default([]),
  skills: z.array(agentId).max(8).default([]),
  memory: z.boolean().optional(),
})

export const actionSchema = z.discriminatedUnion('type', [
  sendSchema,
  z.object({
    type: z.literal('new'),
    id,
  }),
  z.object({
    type: z.literal('rename'),
    id,
    title: z.string().trim().min(1).max(120),
  }),
  z.object({
    type: z.literal('archive'),
    id,
    archived: z.boolean(),
  }),
  z.object({
    type: z.literal('settings'),
    id,
    settings: settingsSchema,
    carry: z.boolean().default(false),
  }),
  z.object({
    type: z.literal('plan'),
    id,
    settings: settingsSchema,
  }),
  z.object({
    type: z.literal('cancel'),
    id,
  }),
  z.object({
    type: z.literal('approval'),
    id,
    decision,
  }),
  z.object({
    type: z.literal('acp-elicitation'),
    id,
    response: z.object({
      action: z.enum(['accept', 'decline', 'cancel']),
      content: z.record(z.string(), z.union([
        z.string(),
        z.number(),
        z.boolean(),
        z.array(z.string()),
      ])).optional(),
    }),
  }),
  z.object({
    type: z.literal('acp-config'),
    task: id,
    id: z.string().min(1).max(200),
    value: z.union([
      z.string().max(1000),
      z.boolean(),
    ]),
  }),
  z.object({
    type: z.literal('revoke'),
    id: agentId,
  }),
  z.object({
    type: z.literal('personal'),
    preferences: prefsSchema,
  }),
  z.object({
    type: z.literal('memory-add'),
    text: z.string().trim().min(1).max(4000),
  }),
  z.object({
    type: z.literal('memory-edit'),
    id: z.string().min(1).max(200),
    text: z.string().trim().min(1).max(4000),
  }),
  z.object({
    type: z.literal('memory-remove'),
    id: z.string().min(1).max(200),
  }),
  z.object({
    type: z.literal('memory-confirm'),
    id,
    save: z.boolean(),
  }),
  z.object({
    type: z.literal('knowledge-add'),
    id,
    title: z.string().trim().min(1).max(120),
  }),
  z.object({
    type: z.literal('knowledge-index'),
    id,
    document: id,
    title: z.string().trim().min(1).max(160),
    text: z.string().trim().max(400_000).optional(),
    file: id.optional(),
  }),
  z.object({
    type: z.literal('knowledge-remove'),
    id,
    document: id,
  }),
  z.object({
    type: z.literal('knowledge-delete'),
    id,
  }),
  z.object({
    type: z.literal('publish'),
    id,
  }),
  z.object({
    type: z.literal('artifact-create'),
    id: id.optional(),
    title: z.string().trim().min(1).max(160),
    kind: z.enum(['markdown', 'html', 'table', 'chart']),
    content: z.string().max(1024 * 1024),
  }),
  z.object({
    type: z.literal('artifact-save'),
    id,
    baseVersion: z.number().int().positive().max(999_999),
    content: z.string().max(1024 * 1024),
  }),
  z.object({
    type: z.literal('artifact-rewrite'),
    id,
    baseVersion: z.number().int().positive().max(999_999),
    content: z.string().max(1024 * 1024),
    selectedText: z.string().min(1).max(64_000),
    instruction: z.string().trim().min(1).max(4000),
  }),
  z.object({
    type: z.literal('tool-run'),
    name: z.string().regex(/^[a-z][\w-]{0,63}$/i),
    input: z.record(z.string(), z.unknown()),
    idempotencyKey: z.string().min(1).max(128),
    task: id.optional(),
  }),
  z.object({
    type: z.literal('tool-cancel'),
    id: z.string().min(1).max(toolReceiptLimit),
  }),
])

export type AgentSettings = z.infer<typeof settingsSchema>
export type AgentPreferences = z.infer<typeof prefsSchema>
export type SendTurn = z.infer<typeof sendSchema>
export type WorkspaceAction = z.input<typeof actionSchema>

export interface AgentTask {
  id: string
  title: string
  archived: boolean
  settings: AgentSettings
  acpId?: string
  acpMode?: string
  generation: number
  carry: boolean
  startedAt: number
}

/** 工作台列表按服务端排序返回，存在下一页时携带续页游标。 */
export interface WorkspacePage<T> {
  items: T[]
  nextCursor?: string
}

export interface AgentTurn {
  id: string
  task: string
  text: string
  receipt?: string
  status: string
  output?: { text?: string, json?: unknown, stopReason?: string, error?: string }
  eventSummary?: WorkspaceEntry[]
  responseMessages?: ResponseMessage[]
  plan?: { resolvedMode: string, reason: string, modelId?: string }
  estimate?: { used: number, size?: number }
  compressed?: boolean
  startedAt: number
}

const configBase = {
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  category: z.string().optional(),
  editable: z.boolean().optional(),
}

const toolContent = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('diff'),
    path: z.string(),
    oldText: z.string().nullable(),
    newText: z.string(),
    truncated: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('terminal'),
    terminalId: z.string(),
  }),
])

export const workspaceEventSchema = z.object({
  type: z.string(),
  id: z.string().optional(),
  text: z.string().optional(),
  title: z.string().optional(),
  name: z.string().optional(),
  status: z.string().optional(),
  input: z.string().optional(),
  kind: z.string().optional(),
  result: z.string().optional(),
  excerpt: z.string().optional(),
  approvalId: z.string().optional(),
  summary: z.string().optional(),
  deadline: z.iso.datetime({ precision: 3 }).optional(),
  used: z.number().optional(),
  size: z.number().optional(),
  createdAt: z.number().optional(),
  messageId: z.string().optional(),
  chart: chartSnapshotSchema.optional(),
  textOffset: z.number().int().nonnegative().optional(),
  planId: z.string().optional(),
  markdown: z.string().optional(),
  entries: z.array(z.object({
    content: z.string(),
    status: z.enum(['pending', 'in_progress', 'completed']),
    priority: z.enum(['low', 'medium', 'high']).optional(),
  })).optional(),
  content: z.array(toolContent).optional(),
  terminalId: z.string().optional(),
  output: z.string().optional(),
  exitCode: z.number().nullable().optional(),
  signal: z.string().nullable().optional(),
  truncated: z.boolean().optional(),
  commands: z.array(z.object({
    name: z.string(),
    description: z.string().optional(),
    inputHint: z.string().optional(),
  })).optional(),
  options: z.array(z.discriminatedUnion('type', [
    z.object({
      ...configBase,
      type: z.literal('select'),
      currentValue: z.string(),
      options: z.array(z.object({
        value: z.string(),
        name: z.string(),
        description: z.string().optional(),
        group: z.string().optional(),
      })),
    }),
    z.object({
      ...configBase,
      type: z.literal('boolean'),
      currentValue: z.boolean(),
    }),
  ])).optional(),
  editable: z.boolean().optional(),
  revision: z.number().int().nonnegative().optional(),
  mode: z.enum(['form', 'url']).optional(),
  message: z.string().optional(),
  url: z.string().optional(),
  schema: z.object({
    type: z.literal('object'),
    properties: z.record(z.string(), z.unknown()),
    required: z.array(z.string()).optional(),
  }).optional(),
})

export type WorkspaceEntry = z.infer<typeof workspaceEventSchema>

export function canAdjustAcpOption(category: string | null | undefined) {
  return category === 'thought_level' || category === 'speed'
}

export interface AgentResource {
  id: string
  kind: 'file' | 'knowledge' | 'artifact' | 'memory-proposal'
  knowledgeState?: 'initializing' | 'failed' | 'ready'
  setupAttempt?: string
  title: string
  detail?: string
  project?: string
  revision?: string
  files?: string[]
  size?: number
  createdAt?: number
  artifactKind?: 'markdown' | 'html' | 'table' | 'chart' | 'image' | 'audio' | 'video' | 'file'
  version?: number
  mediaType?: string
  updatedAt?: number
}

export interface WorkspaceCheckpoint {
  executionToken?: string
  receipt?: string
  generation?: string
  sequence: number
  fragment: number
}

export interface ResponseFragments {
  receipt: string
  generation: string
  reset?: true
  items: { sequence: number, text: string }[]
}

export function checkpointId(checkpoint: WorkspaceCheckpoint) {
  const { receipt, generation, sequence, fragment } = checkpoint
  return receipt
    ? `${receipt}:${generation ?? '-'}:${checkpoint.executionToken
      ? `${checkpoint.executionToken}:`
      : ''}${sequence}:${fragment}`
    : ''
}
