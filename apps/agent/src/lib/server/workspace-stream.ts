import type { RunnerScope } from '@h-ai/runner'
import { setTimeout as delay } from 'node:timers/promises'
import { view } from './workspace.js'

interface Cursor {
  receipt?: string
  sequence: number
}

export function workspaceCursor(after: number, receipt: string | undefined, resume: string | null): Cursor {
  const match = /^([a-f0-9]{64}):(0|[1-9]\d{0,5})$/u.exec(resume ?? '')
  return match && Number(match[2]) <= 100_000
    ? {
        receipt: match[1],
        sequence: Number(match[2]),
      }
    : { receipt, sequence: after }
}

export async function workspaceStream(scope: RunnerScope, task: string, checkpoint: Cursor, requestSignal: AbortSignal) {
  let { receipt, sequence } = checkpoint
  const controller = new AbortController()
  const signal = AbortSignal.any([
    requestSignal,
    controller.signal,
    AbortSignal.timeout(55_000),
  ])
  async function read() {
    let current = await view(scope, task, sequence, 0, true)
    if (!current.events || !current.turns)
      throw new Error('A workspace task stream requires a task')
    if (current.turns.at(-1)?.receipt !== receipt && sequence) {
      sequence = 0
      current = await view(scope, task, 0, 0, true)
    }
    return current
  }

  let next: Awaited<ReturnType<typeof read>> | undefined = await read()
  const encoder = new TextEncoder()
  const live = new Set([
    'submitting',
    'queued',
    'running',
    'cancelling',
  ])
  let last = ''
  let heartbeat = Date.now()
  const body = new ReadableStream<Uint8Array>({
    async pull(output) {
      try {
        while (!signal.aborted) {
          const current = next ?? await read()
          next = undefined
          const turn = current.turns?.at(-1)
          const events = current.events ?? []
          receipt = turn?.receipt
          sequence = events.at(-1)?.sequence ?? sequence
          const keepOpen = !!turn && live.has(turn.status)
          const signature = `${turn?.id}:${receipt}:${turn?.status}:${sequence}`
          if (!keepOpen || signature !== last) {
            last = signature
            const resume = receipt
              ? `id: ${receipt}:${sequence}\n`
              : ''
            output.enqueue(encoder.encode(`retry: 1000\n${resume}event: workspace\ndata: ${JSON.stringify(current)}\n\n`))
            if (!keepOpen)
              output.close()
            return
          }
          if (Date.now() - heartbeat >= 10_000) {
            heartbeat = Date.now()
            output.enqueue(encoder.encode(': heartbeat\n\n'))
            return
          }
          await delay(700, undefined, { signal })
        }
        if (!controller.signal.aborted)
          output.close()
      }
      catch (error) {
        if (controller.signal.aborted)
          return
        if (signal.aborted)
          output.close()
        else
          output.error(error)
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
