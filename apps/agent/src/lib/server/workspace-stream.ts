import type { RunnerScope } from '@h-ai/runner'
import type { ResponseFragments, WorkspaceCheckpoint } from '#lib/workspace.js'
import { setTimeout as delay } from 'node:timers/promises'
import { checkpointId } from '#lib/workspace.js'
import { owner } from './data.js'
import { readResponseFragments } from './response-replay.js'
import { view } from './workspace.js'

const stateInterval = 1200
const fragmentInterval = 250
const live = new Set([
  'submitting',
  'queued',
  'running',
  'cancelling',
])

interface SharedState {
  subscribers: number
  snapshot?: { after: number, until: number, data: ReturnType<typeof view> }
}

const states = new Map<string, SharedState>()

export function workspaceCursor(requested: string | undefined, resume: string | null): WorkspaceCheckpoint {
  for (const value of [resume, requested]) {
    const match = /^([a-f0-9]{64}):(-|[a-f0-9-]{36}):(?:([a-f0-9]{32}):)?(0|[1-9]\d{0,5}):(0|[1-9]\d{0,5})$/u.exec(value ?? '')
    if (match && Number(match[4]) <= 100_000 && Number(match[5]) <= 100_000) {
      return {
        receipt: match[1],
        generation: match[2] === '-'
          ? undefined
          : match[2],
        executionToken: match[3],
        sequence: Number(match[4]),
        fragment: Number(match[5]),
      }
    }
  }
  return { sequence: 0, fragment: 0 }
}

export async function workspaceStream(scope: RunnerScope, task: string, checkpoint: WorkspaceCheckpoint, requestSignal: AbortSignal) {
  // 已经取消的信号不会再向新监听器派发 abort，必须在订阅计数增加前退出。
  requestSignal.throwIfAborted()
  let { receipt, generation, executionToken, sequence, fragment } = checkpoint
  const key = `${owner(scope)}:${task}`
  const shared = states.get(key) ?? { subscribers: 0 }
  shared.subscribers++
  states.set(key, shared)
  const controller = new AbortController()
  const signal = AbortSignal.any([
    requestSignal,
    controller.signal,
    AbortSignal.timeout(55_000),
  ])
  function release() {
    if (--shared.subscribers === 0)
      states.delete(key)
  }
  signal.addEventListener('abort', release, { once: true })
  async function read(after: number) {
    const snapshot = shared.snapshot
    if (snapshot?.after === after && Date.now() < snapshot.until)
      return snapshot.data
    const data = view(scope, task, after, 0, true)
    shared.snapshot = { after, until: Date.now() + stateInterval, data }
    return data
  }

  async function refresh() {
    let current = await read(sequence)
    if (!current.events || !current.turns)
      throw new Error('A workspace task stream requires a task')
    if (sequence && (current.turns.at(-1)?.receipt !== receipt || (current.executionToken && current.executionToken !== executionToken) || current.cursorExpired)) {
      const first = await read(0)
      if (!first.events)
        throw new Error('A workspace task stream requires a task')
      current = { ...first, cursorExpired: true }
    }
    return current
  }

  let next: Awaited<ReturnType<typeof refresh>> | undefined
  try {
    next = await refresh()
  }
  catch (error) {
    controller.abort()
    throw error
  }

  const encoder = new TextEncoder()
  let last = ''
  let checkAt = 0
  let fragmentAt = 0
  let heartbeat = Date.now()
  let lost = false
  const body = new ReadableStream<Uint8Array>({
    async pull(output) {
      function send(event: 'workspace' | 'fragments', data: unknown) {
        const id = checkpointId({
          receipt,
          generation,
          executionToken,
          sequence,
          fragment,
        })
        const resume = id
          ? `id: ${id}\n`
          : ''
        output.enqueue(encoder.encode(`retry: 1000\n${resume}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }
      try {
        while (!signal.aborted) {
          const now = Date.now()
          if (now >= checkAt) {
            const current = next ?? await refresh()
            next = undefined
            const turn = current.turns?.at(-1)
            const events = current.events ?? []
            const keepOpen = !!turn && live.has(turn.status)
            const reset = receipt !== turn?.receipt || current.executionToken !== executionToken || current.cursorExpired
            if (reset)
              sequence = 0
            if (reset || generation !== current.generation) {
              fragment = 0
              lost = false
            }
            receipt = turn?.receipt
            executionToken = current.executionToken
            generation = current.generation
            sequence = events.at(-1)?.sequence ?? sequence
            checkAt = events.length === 100
              ? now
              : now + stateInterval
            const signature = `${turn?.id}:${receipt}:${turn?.status}:${generation}:${executionToken}:${sequence}`
            if (!keepOpen || signature !== last) {
              last = signature
              send('workspace', current)
              if (!keepOpen) {
                output.close()
                controller.abort()
              }
              return
            }
          }
          if (receipt && generation && !lost && now >= fragmentAt) {
            fragmentAt = now + fragmentInterval
            // 单次读取失败时保留现有前缀。只有 Redis 明确找不到连续历史时才重置。
            const items = await readResponseFragments(receipt, generation, fragment)?.catch(() => undefined)
            if (items === null) {
              const reset: ResponseFragments = {
                receipt,
                generation,
                reset: true,
                items: [],
              }
              lost = true
              fragment = 0
              send('fragments', reset)
              return
            }
            if (items?.length) {
              fragment = items[items.length - 1].sequence
              const page: ResponseFragments = { receipt, generation, items }
              send('fragments', page)
              return
            }
          }
          if (now - heartbeat >= 10_000) {
            heartbeat = now
            output.enqueue(encoder.encode(': heartbeat\n\n'))
            return
          }
          await delay(fragmentInterval, undefined, { signal })
        }
        output.close()
      }
      catch (error) {
        if (signal.aborted) {
          if (!controller.signal.aborted)
            output.close()
        }
        else {
          output.error(error)
          controller.abort()
        }
      }
    },
    cancel() { controller.abort() },
  })
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
