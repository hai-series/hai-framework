import type { ACPPlatformPolicy } from '@h-ai/ai'
import type { ToolServiceContext, ToolSubmitRequest } from '@h-ai/tools/server'
import { randomBytes } from 'node:crypto'
import { core } from '@h-ai/core'
import { z } from 'zod'
import { chartInputSchema, chartSnapshot, chartTool } from '#lib/genui.js'
import { config } from './config.js'

type ActiveDisplay = Parameters<NonNullable<ACPPlatformPolicy['openToolDisplay']>>[0]

interface ChartTurn {
  display: ActiveDisplay
  ref: string
  delivery?: { key: string, input: string, write: Promise<void> }
}

const active = new Map<string, ChartTurn>()
const logger = core.logger.child({ module: 'agent', scope: 'genui' })

const { $schema: _schema, ...inputSchema } = z.toJSONSchema(chartInputSchema, { io: 'input' })

export const chartDefinition = {
  name: chartTool,
  description: 'Display an inline native chart for one ordered numeric series. Use the turnRef supplied in the current prompt. Provide only grounded values.',
  inputSchema,
}

export function chartEnabled() {
  const { toolUrl, workbench } = config()
  return Boolean(toolUrl && workbench.tools && workbench.selection.tools?.includes(chartTool)
    && !workbench.selection.exclude?.includes(chartTool))
}

export const openChartTurn: NonNullable<ACPPlatformPolicy['openToolDisplay']> = (display) => {
  if (!display.toolIds.includes(chartTool) || !chartEnabled())
    return
  const ref = randomBytes(16).toString('base64url')
  const turn = { display, ref }
  active.set(display.sessionId, turn)
  return {
    prompt: [
      'This reply can include a native chart. To show one, write a short Markdown introduction, call the registered render_chart tool, then continue with a short interpretation or recommendation.',
      'Use values supplied by the user or retrieved from an authorized source. Set the unit field separately. For external data, put the source name and retrieval time in the source field. Indicate illustrative data. Never use a script, image or embedded chart markup in place of this tool.',
      `Copy this turnRef into the render_chart arguments only: ${ref}. Do not show it in your reply.`,
    ].join('\n'),
    redact: text => text.replaceAll(ref, '[redacted]'),
    close() {
      if (active.get(display.sessionId) === turn)
        active.delete(display.sessionId)
    },
  }
}

function denied() {
  return core.err({ code: 'chart-forbidden', message: 'The chart tool requires its active authorized turn.', httpStatus: 403 })
}

export async function invokeChart(request: ToolSubmitRequest, context: ToolServiceContext, authorize: () => Promise<boolean>) {
  const input = chartInputSchema.safeParse(request.input)
  if (!input.success)
    return core.err({ code: 'chart-invalid', message: 'Give the chart two to 24 distinct labels with finite numeric values.', httpStatus: 400 })
  const sessionId = context.sessionId
  const turn = sessionId && active.get(sessionId)
  const key = request.idempotencyKey
  if (!sessionId || !turn || !key || turn.ref !== input.data.turnRef
    || turn.display.scope.tenantId !== context.scope.tenantId || turn.display.scope.userId !== context.scope.userId
    || turn.display.signal.aborted || context.signal?.aborted || !chartEnabled() || !await authorize()
    || active.get(sessionId) !== turn || turn.display.signal.aborted || context.signal?.aborted) {
    return denied()
  }
  const activity = chartSnapshot(turn.display.executionId, input.data)
  const serialized = JSON.stringify(activity)
  if (turn.delivery && (turn.delivery.key !== key || turn.delivery.input !== serialized))
    return core.err({ code: 'chart-conflict', message: 'Only one chart can be shown per reply.', httpStatus: 409 })

  const write = turn.delivery?.write ?? turn.display.publish(chartTool, activity)
  turn.delivery ??= { key, input: serialized, write }
  try {
    await write
    return core.ok('Chart displayed in the current reply.')
  }
  catch {
    if (turn.display.signal.aborted || context.signal?.aborted || active.get(sessionId) !== turn)
      return denied()
    const result = core.err({ code: 'chart-unavailable', message: 'The chart could not be displayed.', httpStatus: 503 })
    if (!result.success)
      logger.warn('Chart delivery failed', { executionId: turn.display.executionId, code: result.error.code, traceId: result.error.traceId })
    return result
  }
}
