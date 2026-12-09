import type { ActivityMessage, AssistantMessage } from '@h-ai/ui/ag-ui'
import { ActivitySnapshotEventSchema } from '@h-ai/ui/ag-ui'
import { z } from 'zod'

export const chartTool = 'render_chart'
export const chartActivity = 'a2ui-surface'
export const chartCatalog = 'https://framework.hai-infra.com/catalogs/a2ui/1.0/hai-chart.json'

const chartProperties = z.strictObject({
  title: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(16).optional(),
  initialType: z.enum(['bar', 'line']).optional(),
  illustrative: z.boolean(),
  source: z.string().trim().min(1).max(160).optional(),
})

const points = z.array(z.strictObject({
  label: z.string().trim().min(1).max(48),
  value: z.number().min(-1e9).max(1e9),
})).min(2).max(24).refine(items => new Set(items.map(item => item.label)).size === items.length)

export const chartInputSchema = chartProperties.extend({
  turnRef: z.string().regex(/^[\w-]{22}$/u),
  points,
})

export const chartContentSchema = z.strictObject({
  a2ui_operations: z.tuple([
    z.strictObject({
      version: z.literal('1.0'),
      createSurface: z.strictObject({
        surfaceId: z.string().min(1).max(200),
        catalogId: z.literal(chartCatalog),
        components: z.tuple([
          chartProperties.extend({
            id: z.literal('root'),
            component: z.literal('Chart'),
            data: z.strictObject({
              '@path': z.literal('/series'),
            }),
          }),
        ]),
        dataModel: z.strictObject({ series: points }),
      }),
    }),
  ]),
})

export const chartSnapshotSchema = ActivitySnapshotEventSchema.extend({
  activityType: z.literal(chartActivity),
  replace: z.literal(true),
  content: chartContentSchema,
}).strict().refine(event => event.messageId === event.content.a2ui_operations[0].createSurface.surfaceId)

export type ChartContent = z.infer<typeof chartContentSchema>
type ChartSnapshot = z.infer<typeof chartSnapshotSchema>
export type ResponseMessage
  = (Pick<AssistantMessage, 'id' | 'role'> & { content: string })
    | (Pick<ActivityMessage, 'id' | 'role'> & { activityType: typeof chartActivity, content: ChartContent | Record<string, never> })

export function chartSnapshot(executionId: string, input: z.infer<typeof chartInputSchema>): ChartSnapshot {
  const { turnRef: _ref, points, ...properties } = input
  const messageId = `${executionId}:chart`
  return chartSnapshotSchema.parse({
    type: 'ACTIVITY_SNAPSHOT',
    messageId,
    activityType: chartActivity,
    replace: true,
    content: {
      a2ui_operations: [
        {
          version: '1.0',
          createSurface: {
            surfaceId: messageId,
            catalogId: chartCatalog,
            components: [
              {
                id: 'root',
                component: 'Chart',
                ...properties,
                data: { '@path': '/series' },
              },
            ],
            dataModel: { series: points },
          },
        },
      ],
    },
  })
}

/** 按持久化的正文字符偏移将图表放回原位置。 */
export function responseMessages(
  executionId: string,
  text: string,
  display?: { chart?: ChartSnapshot, textOffset?: number },
): ResponseMessage[] {
  const messages: ResponseMessage[] = []
  function addText(content: string, segment: number) {
    if (content)
      messages.push({ id: `${executionId}:text:${segment}`, role: 'assistant', content })
  }
  if (display) {
    const id = `${executionId}:chart`
    const offset = display.textOffset ?? text.length
    addText(text.slice(0, offset), 1)
    messages.push({
      id,
      role: 'activity',
      activityType: chartActivity,
      content: display.chart?.messageId === id
        ? display.chart.content
        : {},
    })
    addText(text.slice(offset), 2)
  }
  else {
    addText(text, 1)
  }
  return messages
}
