import type { ACPPlatformRequest, AIConfig, ChatMessage } from '@h-ai/ai'
import type { RunnerScope } from '@h-ai/runner'
import type { actionSchema, AgentSettings, AgentTask, AgentTurn, SendTurn, WorkspaceEntry } from '#lib/workspace.js'
import type { StoredTurn } from './data.js'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { ai, AIConfigSchema, HaiAIError } from '@h-ai/ai'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { RunnerConfigSchema } from '@h-ai/runner'
import { z } from 'zod'
import { chartSnapshotSchema, chartTool, responseMessages } from '#lib/genui.js'
import { settingsSchema, workspaceEventSchema } from '#lib/workspace.js'
import { artifactStore } from './artifacts.js'
import { config } from './config.js'
import { activeTurn, findTask, getPrefs, insertTask, listResources, listTurns, missing, owner, pendingTurns, publicTurn, removeResource, reserveTurn, resource, turnById, value, withTask, WorkspaceError, workspaceTime, writePrefs, writeTask, writeTurn } from './data.js'
import { collection, confirmMemory, knowledgeDocuments, memory, projects, readFile, readText, readyKnowledge, setupKnowledge } from './resources.js'
import { toolHost } from './tool-host.js'

const aiConfig = (): AIConfig => AIConfigSchema.parse(core.config.get('ai'))
const acp = (scope: RunnerScope) => ai.acp.scoped(scope)
const liveStates = new Set(['queued', 'running', 'cancelling'])
// submit 在这些校验处尚未调用 Runner。存储或通信故障仍待核对。
const rejectedBeforeDispatch = new Set([
  HaiAIError.ACP_INVALID_REQUEST.code,
  HaiAIError.ACP_UNSUPPORTED.code,
  HaiAIError.ACP_CLOSED.code,
  HaiAIError.ACP_MODEL_INCOMPATIBLE.code,
])

function defaultSettings(agentId?: string, mode?: AgentSettings['mode']) {
  return settingsSchema.parse({
    agentId: agentId || aiConfig().acp?.agents.find(agent => agent.enabled)?.id,
    mode,
  })
}

function planInput(settings: AgentSettings): ACPPlatformRequest {
  const { agentId, mode, profile, modelId, project, tools, rules, output, runTimeoutMs, approval, reasoningEffort } = settings
  if (!agentId)
    throw new WorkspaceError(503, 'backend-unavailable')
  const containerTests = config().containerTests
  const environmentId = containerTests?.agentId === agentId
    ? containerTests.environmentId
    : undefined
  if (tools.includes(chartTool) && (mode !== 'task' || output !== 'text'))
    throw new WorkspaceError(400, 'invalid')
  return {
    agentId,
    model: { id: modelId, reasoningEffort },
    execution: {
      mode: environmentId && mode === 'auto'
        ? 'task'
        : mode,
      environmentId,
    },
    permissions: {
      profile: mode === 'shared'
        ? 'read-only'
        : profile,
      approval,
      ruleIds: rules,
    },
    workspaceId: project,
    tools: { allow: tools },
    limits: { runTimeoutMs },
    output: { format: output },
  }
}

function cleanTask(task: AgentTask) {
  const { acpId, ...publicTask } = task
  return publicTask
}

function projectOutput(input: unknown): AgentTurn['output'] {
  return z.object({
    text: z.string().optional(),
    json: z.unknown().optional(),
    stopReason: z.string().optional(),
    error: z.string().optional(),
  }).parse(input ?? {})
}

const retainedEventTypes = new Set([
  'approval',
  'approval-resolved',
  'tool',
  'citation',
  'artifact',
  'usage',
  'thought',
  'plan',
  'plan-removed',
  'terminal',
  'commands',
  'config',
])

function workspaceEntry(data: unknown): WorkspaceEntry {
  if (data && typeof data === 'object' && 'type' in data && data.type === 'tool-display'
    && 'tool' in data && data.tool === chartTool && 'content' in data) {
    const chart = chartSnapshotSchema.safeParse(data.content)
    return {
      type: 'chart',
      textOffset: 'textOffset' in data && typeof data.textOffset === 'number'
        ? data.textOffset
        : undefined,
      chart: chart.success ? chart.data : undefined,
    }
  }
  const parsed = workspaceEventSchema.safeParse(data)
  return parsed.success
    ? parsed.data
    : { type: 'unknown' }
}

async function conclude(scope: RunnerScope, turn: StoredTurn, status: string, output: AgentTurn['output']) {
  if (!turn.receipt)
    return turn
  let cursor = 0
  let pages = 0
  let display: WorkspaceEntry | undefined
  const details = new Map<string, WorkspaceEntry>()
  while (true) {
    const previousCursor = cursor
    const events = value(await acp(scope).tasks.events(turn.receipt, cursor, 100))
    for (const row of events) {
      if (row.sequence <= cursor)
        continue
      cursor = row.sequence
      const event = workspaceEntry(row.data)
      if (event.type === 'chart')
        display ??= event
      if (pages >= 5 || !retainedEventTypes.has(event.type))
        continue
      const key = event.type === 'plan' || event.type === 'plan-removed'
        ? `plan:${event.planId ?? ''}`
        : `${event.type}:${event.approvalId ?? event.id ?? event.messageId ?? event.terminalId ?? ''}`
      const previous = details.get(key)
      if (event.type === 'thought') {
        details.set(key, {
          ...event,
          text: `${previous?.text ?? ''}${event.text ?? ''}`.slice(0, 32_000),
        })
      }
      else {
        details.set(key, event.type === 'tool'
          ? {
              ...previous,
              ...event,
            }
          : event)
      }
    }
    if (events.length < 100)
      break
    if (cursor === previousCursor)
      throw new WorkspaceError(503, 'operation-failed')
    pages++
  }
  const displayMessages = display && output?.json === undefined
    ? responseMessages(turn.receipt, output?.text ?? '', display)
    : undefined
  const text = displayMessages?.filter(message => message.role === 'assistant').map(message => message.content).join('\n\n')
  const { turn: final } = await writeTurn(owner(scope), turn, {
    status: output?.error ? 'failed' : status,
    output: text
      ? { ...output, text }
      : output,
    responseMessages: displayMessages,
    eventSummary: [
      ...details.values(),
    ].slice(-100),
  })
  return final
}

async function recoverSubmission(scope: RunnerScope, turn: StoredTurn): Promise<StoredTurn> {
  if (turn.status !== 'submitting' || turn.receipt)
    return turn
  const user = owner(scope)
  const submission = turn.submission
  if (!submission)
    return (await writeTurn(user, turn, { status: 'unknown' })).turn
  if (submission.sessionId) {
    const result = await acp(scope).tasks.findSubmission(submission.sessionId, turn.id)
    if (result.success && result.data) {
      return (await writeTurn(user, turn, {
        receipt: result.data.taskId,
        status: liveStates.has(result.data.status)
          ? result.data.status
          : 'queued',
      })).turn
    }
    if (!result.success && result.error.code !== HaiAIError.ACP_NOT_FOUND.code)
      return value<never>(result)
  }
  if (submission.deadline > await workspaceTime())
    return turn
  return (await writeTurn(user, turn, {
    status: submission.sessionId ? 'unknown' : 'failed',
  })).turn
}

async function checkTurn(scope: RunnerScope, stored: StoredTurn) {
  const turn = await recoverSubmission(scope, stored)
  if (!turn.receipt || !liveStates.has(turn.status))
    return turn
  const current = await acp(scope).tasks.get(turn.receipt)
  if (!current.success) {
    if (current.error.code === HaiAIError.ACP_NOT_FOUND.code) {
      return (await writeTurn(owner(scope), turn, { status: 'unknown' })).turn
    }
    return value<never>(current)
  }
  const status = current.data.status
  return liveStates.has(status)
    ? { ...turn, status, streamGeneration: current.data.owner?.generation }
    : finalizeTurn(scope, turn, status, current.data.output)
}

// 同一节点上的页面查询和后台任务共用一次终态投影。不同节点由 writeTurn 的版本比较保护。
const finalizing = new Map<string, Promise<StoredTurn>>()

async function finalizeTurn(scope: RunnerScope, turn: StoredTurn, status: string, output: unknown) {
  const existing = finalizing.get(turn.id)
  if (existing)
    return existing
  const pending = conclude(scope, turn, status, projectOutput(output))
  finalizing.set(turn.id, pending)
  try {
    return await pending
  }
  finally {
    finalizing.delete(turn.id)
  }
}

export function startTurnFinalizer() {
  const controller = new AbortController()
  const { signal } = controller
  const key = 'hai:agent:turn-finalizer'
  const ttl = 8
  const loop = (async () => {
    while (!signal.aborted) {
      let owner: string | undefined
      try {
        const lock = await cache.lock.acquire(key, { ttl })
        if (!lock.success)
          throw new Error('Finalizer lease unavailable')
        owner = lock.data ?? undefined
        let boundary: StoredTurn | undefined
        while (!signal.aborted) {
          if (!owner)
            break
          if (boundary) {
            const extended = await cache.lock.extend(key, ttl, owner)
            if (!extended.success || !extended.data)
              break
          }
          const page = await pendingTurns(boundary)
          const results = await Promise.allSettled(page.map((turn) => {
            boundary = turn
            return turn.subject && checkTurn(turn.subject, turn)
          }))
          const failures = results.filter(result => result.status === 'rejected').length
          if (failures)
            core.logger.warn('Agent could not settle pending turns', { module: 'agent', failures })
          if (page.length < 16)
            break
        }
      }
      catch {
        core.logger.warn('Agent could not read pending turns', { module: 'agent' })
      }
      finally {
        // 完整轮次结束后保留短租约，避免错峰的副本重复扫描同一页。
        if (owner) {
          if (!signal.aborted)
            await delay(2000, undefined, { signal }).catch(() => {})
          const released = await cache.lock.release(key, owner)
          if (!released.success)
            core.logger.warn('Agent could not release finalizer lease', { module: 'agent' })
        }
      }
      if (owner)
        continue
      await delay(2000, undefined, { signal }).catch(() => {})
    }
  })()
  return async () => {
    controller.abort()
    await loop
  }
}

export async function view(scope: RunnerScope, task?: string, after = 0, offset = 0, latestOnly = false) {
  const user = owner(scope)
  if (!task) {
    const prefs = await getPrefs(user)
    const agents = await Promise.all((aiConfig().acp?.agents ?? []).filter(agent => agent.enabled && agent.environmentIds.length).map(async (agent) => {
      const result = await acp(scope).agents.describe(agent.id)
      return {
        id: agent.id,
        name: agent.name,
        adapter: agent.adapter,
        models: agent.modelIds,
        modes: config().containerTests?.agentId === agent.id
          ? ['task']
          : result.success
            ? result.data.workerModes
            : ['task'],
      }
    }))
    const [tts, asr] = await Promise.all([
      ai.audio.getCapabilities({ operation: 'synthesize' }),
      ai.audio.getCapabilities({ operation: 'transcribe' }),
    ])
    return {
      workbench: { artifacts: config().workbench.artifacts, tools: config().workbench.tools },
      preferences: prefs,
      agents,
      projects: (await projects(scope)).map(project => ({ id: project.id, title: project.title })),
      tools: config().toolUrl && config().workbench.tools
        ? (await toolHost.taskCatalog(scope)).map(tool => ({ id: tool.name, description: tool.description }))
        : [],
      skills: config().skills.map(skill => ({ id: skill.id, title: skill.title })),
      speech: {
        tts: tts.success,
        asr: asr.success,
      },
    }
  }
  const current = await findTask(user, task)
  const all = await listTurns(user, current.id, offset, latestOnly ? 1 : 40)
  const tail = all.at(-1)
  const running = tail
    ? await checkTurn(scope, tail)
    : undefined
  if (running)
    all[all.length - 1] = running
  const page = running?.receipt && liveStates.has(running.status)
    ? value(await acp(scope).tasks.eventsPage(running.receipt, after, 100))
    : undefined
  return {
    task: cleanTask(current),
    turns: all.map((turn) => {
      const visible = publicTurn(turn)
      if (current.acpId && turn.submission?.sessionId === current.acpId)
        return visible
      return {
        ...visible,
        eventSummary: visible.eventSummary?.filter(event => event.type !== 'config' && event.type !== 'commands'),
      }
    }),
    generation: running?.streamGeneration,
    // 事件形状仅包含受管展示字段。无法解析时仍推进游标。
    executionToken: page?.executionToken,
    cursorExpired: page?.cursorExpired,
    events: (page?.items ?? []).map(({ data, sequence, createdAt }) => ({
      sequence,
      createdAt,
      data: workspaceEntry(data),
    })),
  }
}

export async function library(scope: RunnerScope, pane: string, query: string, cursor?: string) {
  const user = owner(scope)
  if (pane === 'knowledge')
    return listResources(user, 'knowledge', cursor)
  if (pane === 'documents')
    return knowledgeDocuments(user, query, cursor)
  if (pane === 'files' || pane === 'artifacts') {
    return listResources(user, pane === 'files'
      ? 'file'
      : 'artifact', cursor)
  }
  if (pane === 'permissions')
    return value(await acp(scope).approvals.rules())
  if (pane === 'memory') {
    const entries = query
      ? value(await memory(scope).recall(query, { topK: 30 }))
      : value(await memory(scope).listPage({ limit: 50 })).items
    return { entries, proposals: (await listResources(user, 'memory-proposal')).items }
  }
  return missing()
}

async function toMessages(user: string, task: string, currentId: string) {
  return (await listTurns(user, task)).filter(turn => turn.status === 'succeeded' && turn.id !== currentId).flatMap((turn): ChatMessage[] => [
    { role: 'user', content: turn.text },
    { role: 'assistant', content: turn.output?.text ?? '' },
  ])
}

export async function contextSummary(history: ChatMessage[]) {
  if (!history.length)
    return undefined
  const maxTokens = 1600
  const messageBudget = 750
  // 最近的用户消息和回复都受压缩器保护，先给每条消息留出明确预算。
  const bounded = history.slice(-16).map((message) => {
    const characters = Array.from(String(message.content ?? '')).slice(0, 1500)
    let length = characters.length
    while (length > 0) {
      const candidate = {
        ...message,
        content: characters.slice(0, length).join(''),
      }
      const tokens = ai.token.estimateMessages([candidate])
      if (tokens <= messageBudget)
        return candidate
      length = Math.floor(length * messageBudget / tokens)
    }
    return { ...message, content: '' }
  })
  const reduced = value(await ai.compress.tryCompress(bounded, {
    strategy: 'sliding-window',
    maxTokens,
    preserveLastN: 1,
  }))
  const summary = reduced.messages
    .map(item => `${item.role}: ${typeof item.content === 'string'
      ? item.content
      : ''}`)
    .join('\n')
  const budget = Buffer.from(summary)
  return budget.length > 8000
    ? budget.subarray(budget.length - 8000).toString().replace(/^\uFFFD/u, '')
    : summary
}

async function send(scope: RunnerScope, input: SendTurn) {
  const user = owner(scope)
  const pendingTask = await findTask(user, input.task)
  const earlier = await activeTurn(user, pendingTask.id)
  if (earlier && earlier.id !== input.turn)
    await checkTurn(scope, earlier)
  const { task, turn, created } = await reserveTurn(scope, input)
  if (!created)
    return checkTurn(scope, turn)
  const session = acp(scope)
  let dispatched = false
  try {
    const prefs = await getPrefs(user)
    const settings = planInput(task.settings)
    const memoryEnabled = input.memory ?? prefs.memoryRead
    const context: NonNullable<ACPPlatformRequest['context']> = {
      knowledgeBaseIds: input.knowledge,
      fileIds: input.files,
      skillIds: input.skills,
      memory: memoryEnabled
        ? { scope: 'user', write: prefs.memoryWrite }
        : { scope: 'none', write: 'none' },
    }
    const effective = value(await session.plan({ ...settings, context }))
    const history = await toMessages(user, task.id, turn.id)
    const model = aiConfig().llm.models?.find(model => model.id === effective.modelId)
    const size = model?.capabilities?.contextWindow
    const used = ai.token.estimateText(input.text) + history.reduce((sum, message) => sum + ai.token.estimateText(String(message.content ?? '')), 0)
    if (size && ai.token.estimateText(input.text) > Math.floor(size * 0.75))
      throw new WorkspaceError(422, 'context-budget')
    const compress = !!size && used >= Math.floor(size * 0.8) && !!task.acpId
    const existing = task.acpId
      ? await session.sessions.get(task.acpId)
      : undefined
    const prior = existing?.success ? existing.data : undefined
    const state = prior
      ? await prior.status()
      : undefined
    const live = state?.success && state.data === 'active'
    const singleTurn = effective.runtimeProfile === 'nested-rootless-podman'
    const renew = !!task.acpId && (singleTurn || !live || compress || task.acpMode !== effective.resolvedMode)
    let native = live && !renew
      ? prior
      : undefined
    if (!native) {
      if (live && prior)
        value(await prior.close())
      const historySummary = (task.carry || renew) && effective.resolvedMode !== 'shared'
        ? await contextSummary(history)
        : undefined
      native = value(await session.sessions.create(
        {
          ...settings,
          execution: { ...settings.execution, mode: effective.resolvedMode },
        },
        { idempotencyKey: `${task.id}:${task.generation}${renew || singleTurn
          ? `:${turn.id}`
          : ''}`, historySummary, singleTurn },
      ))
    }
    const prompt = effective.resolvedMode !== 'shared' && prefs.preference
      ? `${value(await ai.persona.compose('personal', { objectId: user }))}\n\nCurrent request:\n${input.text}`
      : input.text
    const retentionMs = RunnerConfigSchema.shape.retentionMs.parse(core.config.get<{ retentionMs?: number }>('runner')?.retentionMs)
    const claimed = await writeTurn(user, turn, {
      plan: { resolvedMode: effective.resolvedMode, reason: effective.reason, modelId: effective.modelId },
      estimate: { used, size },
      compressed: compress,
    }, { sessionId: native.id, retentionMs })
    if (!claimed.updated)
      return checkTurn(scope, claimed.turn)

    dispatched = true
    const sent = await native.submit({ prompt, idempotencyKey: turn.id, context })
    if (!sent.success && rejectedBeforeDispatch.has(sent.error.code))
      await writeTurn(user, claimed.turn, { status: 'failed' })
    const receipt = value(sent)
    return (await writeTurn(user, claimed.turn, {
      status: liveStates.has(receipt.status)
        ? receipt.status
        : 'queued',
      receipt: receipt.taskId,
    })).turn
  }
  catch (error) {
    // 存储提交权之前可以确认没有发送。迟到的写入仍须匹配原轮次版本。
    if (!dispatched) {
      try {
        await writeTurn(user, turn, { status: 'failed' })
      }
      catch (failure) {
        core.logger.error('Agent failed to record a rejected turn', {
          module: 'agent',
          turnId: turn.id,
          errorCode: failure instanceof WorkspaceError
            ? failure.code
            : undefined,
        })
      }
    }
    throw error
  }
}

export async function action(scope: RunnerScope, input: z.output<typeof actionSchema>, signal?: AbortSignal) {
  const user = owner(scope)
  const session = acp(scope)
  switch (input.type) {
    case 'tool-run': return toolHost.submit(scope, input, signal)
    case 'tool-cancel': return toolHost.cancel(scope, input.id, signal)
    case 'artifact-rewrite': return toolHost.rewrite(scope, input, signal)
    case 'artifact-create': {
      if (!config().workbench.artifacts)
        throw new WorkspaceError(403, 'feature-disabled')
      return artifactStore.create(user, input)
    }
    case 'artifact-save': {
      if (!config().workbench.artifacts)
        throw new WorkspaceError(403, 'feature-disabled')
      return artifactStore.save(user, input, signal)
    }
    case 'new': {
      const prefs = await getPrefs(user)
      return cleanTask(await insertTask(user, input.id, defaultSettings(prefs.agentId, prefs.mode)))
    }
    case 'send': return publicTurn(await send(scope, input))
    case 'plan': {
      await findTask(user, input.id)
      const plan = value(await session.plan(planInput(input.settings)))
      return {
        mode: plan.resolvedMode,
        reason: plan.reason,
        model: plan.modelId,
        environment: plan.environmentId,
      }
    }
    case 'rename':
    case 'archive':
    case 'settings': {
      const active = await activeTurn(user, input.id)
      if (active)
        await checkTurn(scope, active)
      if (input.type === 'settings') {
        await findTask(user, input.id)
        // 工具目录会读取应用数据库。事务内只复核活跃轮次并写入设置。
        value(await session.plan(planInput(input.settings)))
      }
      const changed = await withTask(user, input.id, async (task, sql) => {
        if (await activeTurn(user, input.id, sql))
          throw new WorkspaceError(409, 'busy')
        if (input.type === 'rename') {
          task.title = input.title
        }
        else if (input.type === 'archive') {
          task.archived = input.archived
        }
        else {
          task.settings = input.settings
          task.carry = input.carry
        }
        const close = input.type === 'settings' || (input.type === 'archive' && input.archived)
        const previous = close ? task.acpId : undefined
        if (close) {
          task.acpId = undefined
          task.generation++
        }
        await writeTask(user, task, sql)
        return { task, previous }
      })
      if (changed.previous) {
        const prior = await session.sessions.get(changed.previous)
        if (prior.success) {
          const state = await prior.data.status()
          if (state.success && state.data === 'active')
            value(await prior.data.close())
        }
      }
      return cleanTask(changed.task)
    }
    case 'cancel': {
      const turn = await recoverSubmission(scope, await turnById(user, input.id))
      if (!turn.receipt)
        throw new WorkspaceError(409, 'busy')
      return value(await session.tasks.cancel(turn.receipt)).status
    }
    case 'approval': return value(await session.approvals.respond(input.id, input.decision))
    case 'acp-elicitation': return value(await session.elicitations.respond(input.id, input.response))
    case 'acp-config': {
      const task = await findTask(user, input.task)
      if (!task.acpId || task.archived)
        return missing()
      const [latest] = await listTurns(user, task.id, 0, 1)
      if (!latest || latest.submission?.sessionId !== task.acpId || liveStates.has(latest.status) || latest.status === 'submitting')
        throw new WorkspaceError(409, 'busy')
      const native = value(await session.sessions.get(task.acpId))
      const event = workspaceEventSchema.parse(value(await native.setConfigOption(input.id, input.value)))
      let turn = latest
      for (let attempt = 0; attempt < 3; attempt++) {
        const configuration = turn.eventSummary?.findLast(item => item.type === 'config')
        if ((configuration?.revision ?? -1) >= (event.revision ?? 0))
          return configuration
        const retained = turn.eventSummary?.filter(item => item.type !== 'config') ?? []
        const saved = await writeTurn(user, turn, {
          eventSummary: [...retained, event],
        })
        if (saved.updated)
          return event
        turn = saved.turn
      }
      throw new WorkspaceError(409, 'busy')
    }
    case 'revoke': return value(await session.approvals.revoke(input.id))
    case 'personal':
      if (input.preferences.preference) {
        value(await ai.persona.save({
          id: 'personal',
          objectId: user,
          systemPrompt: `User response preference (style only): ${input.preferences.preference}`,
        }))
      }
      await writePrefs(user, input.preferences)
      return input.preferences
    case 'memory-add': return value(await memory(scope).add({ type: 'fact', content: input.text }))
    case 'memory-edit': return value(await memory(scope).update(input.id, { content: input.text }))
    case 'memory-remove': return value(await memory(scope).remove(input.id))
    case 'memory-confirm': return confirmMemory(scope, input.id, input.save)
    case 'knowledge-add': return setupKnowledge(user, input)
    case 'knowledge-index': {
      await readyKnowledge(user, input.id)
      const content = input.file
        ? (await readText(user, input.file, 400_000)).text
        : input.text
      if (!content?.trim())
        throw new WorkspaceError(422, 'file-type')
      value(await ai.knowledge.setup({
        collection: collection(input.id),
      }))
      return value(await ai.knowledge.ingest({
        collection: collection(input.id),
        documentId: input.document,
        title: input.title,
        content,
        enableEntityExtraction: false,
      }))
    }
    case 'knowledge-remove':
      await readyKnowledge(user, input.id)
      return value(await ai.knowledge.removeDocument(input.document, {
        collection: collection(input.id),
      }))
    case 'knowledge-delete':
      await resource(user, input.id, 'knowledge')
      value(await ai.knowledge.deleteCollection(collection(input.id)))
      await removeResource(user, input.id)
      return undefined
    case 'publish': {
      const { ref, bytes } = await readFile(user, input.id)
      if (!ref.project || !ref.revision || ref.kind !== 'artifact')
        return missing()
      const project = (await projects(scope, true)).find(item => item.id === ref.project)
      if (!project?.remote)
        return missing()
      const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
      return value(await ai.acp.workspaces.publishSnapshot({
        directory: project.directory,
        remote: project.remote,
        revision: ref.revision,
        patch: bytes.toString(),
        branch: `agent/${input.id}-${digest}`,
        date: new Date(ref.createdAt ?? 0).toISOString(),
        author: { name: 'Hai Agent', email: 'agent@example.invalid' },
      }))
    }
  }
}
