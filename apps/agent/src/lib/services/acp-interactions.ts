import type { AcpConfigOption, AcpElicitationField, AcpElicitationRequest } from '@h-ai/ui/acp'
import type { AgentTurn, WorkspaceEntry } from '#lib/workspace.js'
import { z } from 'zod'
import { canAdjustAcpOption } from '#lib/workspace.js'

const fieldBase = {
  title: z.string().nullish(),
  description: z.string().nullish(),
}
const titledChoice = z.object({
  const: z.string(),
  title: z.string(),
})
const bound = z.number().int().nonnegative().nullish()
const numeric = {
  ...fieldBase,
  default: z.number().nullish(),
  minimum: z.number().nullish(),
  maximum: z.number().nullish(),
}
const fieldSchema = z.discriminatedUnion('type', [
  z.object({
    ...fieldBase,
    type: z.literal('string'),
    writeOnly: z.boolean().optional(),
    default: z.string().nullish(),
    enum: z.array(z.string()).nullish(),
    oneOf: z.array(titledChoice).nullish(),
    minLength: bound,
    maxLength: bound,
    format: z.enum(['email', 'uri', 'date', 'date-time']).nullish(),
    pattern: z.null().optional(),
  }),
  z.object({
    ...numeric,
    type: z.literal('number'),
  }),
  z.object({
    ...numeric,
    type: z.literal('integer'),
  }),
  z.object({
    ...fieldBase,
    type: z.literal('boolean'),
    default: z.boolean().nullish(),
  }),
  z.object({
    ...fieldBase,
    type: z.literal('array'),
    default: z.array(z.string()).nullish(),
    minItems: bound,
    maxItems: bound,
    items: z.union([
      z.object({
        enum: z.array(z.string()),
      }),
      z.object({
        anyOf: z.array(titledChoice),
      }),
    ]),
  }),
])

function namedChoice(choice: z.infer<typeof titledChoice>) {
  return { value: choice.const, label: choice.title }
}

function plainChoice(value: string) {
  return { value, label: value }
}

function elicitationField(name: string, input: unknown, required: boolean): AcpElicitationField | undefined {
  const field = fieldSchema.safeParse(input)
  if (!field.success)
    return undefined
  const value = field.data
  const metadata = {
    name,
    label: value.title ?? name,
    description: value.description ?? undefined,
    required,
  }
  switch (value.type) {
    case 'string': {
      const choices = value.oneOf?.map(namedChoice) ?? value.enum?.map(plainChoice)
      return choices && !value.writeOnly
        ? {
            ...metadata,
            type: 'select',
            default: value.default ?? undefined,
            choices,
          }
        : {
            ...metadata,
            type: 'string',
            writeOnly: value.writeOnly,
            default: value.writeOnly
              ? undefined
              : value.default ?? undefined,
            minLength: value.minLength ?? undefined,
            maxLength: value.maxLength ?? undefined,
            format: value.format ?? undefined,
          }
    }
    case 'number':
    case 'integer':
      return {
        ...metadata,
        type: value.type,
        default: value.default ?? undefined,
        min: value.minimum ?? undefined,
        max: value.maximum ?? undefined,
      }
    case 'boolean':
      return { ...metadata, type: 'boolean', default: value.default ?? undefined }
    case 'array':
      return {
        ...metadata,
        type: 'multi-select',
        default: value.default ?? undefined,
        choices: 'anyOf' in value.items
          ? value.items.anyOf.map(namedChoice)
          : value.items.enum.map(plainChoice),
        minItems: value.minItems ?? undefined,
        maxItems: value.maxItems ?? undefined,
      }
  }
}

export function toAcpElicitation(event: WorkspaceEntry): AcpElicitationRequest | undefined {
  if (!event.id || !event.message)
    return undefined
  const base = { id: event.id, message: event.message }
  if (event.mode === 'url' && event.url)
    return { ...base, mode: 'url', url: event.url }
  if (event.mode !== 'form' || !event.schema)
    return undefined
  const { properties, required = [] } = event.schema
  const fields: AcpElicitationField[] = []
  for (const [name, input] of Object.entries(properties)) {
    const field = elicitationField(name, input, required.includes(name))
    if (!field)
      return undefined
    fields.push(field)
  }
  return { ...base, mode: 'form', fields }
}

export function toAcpConfig(event: WorkspaceEntry | undefined): AcpConfigOption[] {
  return (event?.options ?? []).map((option) => {
    const base = {
      id: option.id,
      label: option.name,
      description: option.description,
      disabled: event?.editable !== true || option.editable === false || !canAdjustAcpOption(option.category),
    }
    return option.type === 'boolean'
      ? { ...base, type: 'boolean', value: option.currentValue }
      : {
          ...base,
          type: 'select',
          value: option.currentValue,
          options: option.options.map(item => ({ value: item.value, label: item.name, group: item.group })),
        }
  })
}

export function acpActivity(turn: AgentTurn, live: readonly WorkspaceEntry[]) {
  const tools = new Map<string, WorkspaceEntry>()
  const terminals = new Map<string, WorkspaceEntry>()
  const thoughts = new Map<string, string>()
  const plans = new Map<string, WorkspaceEntry>()
  const decisions = new Map<string, { summary?: string, status?: 'approved' | 'denied' | 'expired' | 'cancelled' }>()
  for (const event of [
    ...turn.eventSummary ?? [],
    ...live,
  ]) {
    if (event.type === 'approval' && event.approvalId) {
      decisions.set(event.approvalId, { summary: event.summary })
    }
    else if (event.type === 'approval-resolved' && event.approvalId) {
      const status = event.status
      if (status === 'approved' || status === 'denied' || status === 'expired' || status === 'cancelled') {
        decisions.set(event.approvalId, {
          ...decisions.get(event.approvalId),
          status,
        })
      }
    }
    else if (event.type === 'tool' && event.id) {
      tools.set(event.id, {
        ...tools.get(event.id),
        ...event,
      })
    }
    else if (event.type === 'terminal' && event.terminalId) {
      terminals.set(event.terminalId, event)
    }
    else if (event.type === 'thought' && event.text) {
      const id = event.messageId ?? ''
      thoughts.set(id, `${thoughts.get(id) ?? ''}${event.text}`)
    }
    else if (event.type === 'plan') {
      plans.set(event.planId ?? '', event)
    }
    else if (event.type === 'plan-removed') {
      plans.delete(event.planId ?? '')
    }
  }
  return {
    tools: [...tools].map(([id, tool]) => ({
      ...tool,
      key: JSON.stringify([turn.id, id]),
      status: toolStatus(tool.status, turn.status === 'cancelled' || turn.status === 'cancelling'),
      content: (tool.content ?? []).map(item => item.type === 'terminal'
        ? {
            ...item,
            snapshot: terminals.get(item.terminalId),
          }
        : item),
    })),
    thoughts: [...thoughts],
    plans: [...plans],
    decisions: [...decisions].flatMap(([id, decision]) => {
      const status = decision.status ?? (turn.status === 'cancelled'
        ? 'cancelled'
        : undefined)
      return status
        ? [
            { id, status, summary: decision.summary },
          ]
        : []
    }),
  }
}

function toolStatus(status: string | undefined, turnCancelled: boolean) {
  switch (status) {
    case 'pending':
    case 'in_progress':
      return turnCancelled ? 'cancelled' : status
    case 'completed':
    case 'failed':
    case 'cancelled':
      return status
    default:
      return undefined
  }
}
