import process from 'node:process'
import { createInterface } from 'node:readline'

let count = 0
const sessions = new Map()
const approvals = new Map()
const forms = new Map()
const input = createInterface({ input: process.stdin })
function options(value) {
  return [
    {
      id: 'speed',
      name: 'Speed',
      category: 'speed',
      type: 'boolean',
      currentValue: value,
    },
  ]
}
function update(sessionId, value) {
  send({
    method: 'session/update',
    params: { sessionId, update: value },
  })
}
function send(message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
}
input.on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  const reply = result => send({ id, result })
  if (!method && approvals.has(id)) {
    const waiting = approvals.get(id)
    approvals.delete(id)
    waiting(params ?? JSON.parse(line).result)
    return
  }
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: 1,
        agentCapabilities: {
          mcpCapabilities: { http: true },
          sessionCapabilities: { close: {} },
        },
        authMethods: [],
      })
    case 'session/new': {
      const sessionId = `native-${++count}`
      sessions.set(sessionId, false)
      update(sessionId, {
        sessionUpdate: 'available_commands_update',
        availableCommands: [
          {
            name: 'test',
            description: 'Run tests',
            input: { hint: 'pattern' },
          },
        ],
      })
      return reply({
        sessionId,
        configOptions: options(false),
      })
    }
    case 'session/close':
      sessions.delete(params.sessionId)
      return reply({})
    case 'session/cancel':
      if (forms.has(params.sessionId))
        forms.set(params.sessionId, true)
      return undefined
    case 'session/set_config_option':
      sessions.set(params.sessionId, params.value)
      return reply({
        configOptions: options(params.value),
      })
    case 'session/prompt': {
      if (!sessions.has(params.sessionId)) {
        return send({
          id,
          error: { code: -32602, message: 'Unknown session' },
        })
      }
      if ([
        'approval',
        'approval-metadata',
        'approval-missing',
        'approval-conflict',
      ].includes(params.prompt[0].text)) {
        const operation = params.prompt[0].text
        const requestId = `permission-${params.sessionId}-${id}`
        const toolCall = {
          toolCallId: 'fixture-tool',
          title: 'Read project',
          kind: 'read',
          rawInput: { id: 'project' },
        }
        approvals.set(requestId, (decision) => {
          send({
            method: 'session/update',
            params: {
              sessionId: params.sessionId,
              update: {
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'text', text: decision?.outcome?.optionId ?? 'denied' },
              },
            },
          })
          reply({ stopReason: 'end_turn' })
        })
        if (operation === 'approval-metadata' || operation === 'approval-conflict') {
          send({
            method: 'session/update',
            params: {
              sessionId: params.sessionId,
              update: { sessionUpdate: 'tool_call', ...toolCall },
            },
          })
        }
        send({
          id: requestId,
          method: 'session/request_permission',
          params: {
            sessionId: params.sessionId,
            toolCall: operation === 'approval'
              ? toolCall
              : operation === 'approval-conflict'
                ? {
                    ...toolCall,
                    rawInput: { id: 'another-project' },
                  }
                : { toolCallId: toolCall.toolCallId },
            options: [
              { optionId: 'once', name: 'Allow once', kind: 'allow_once' },
            ],
          },
        })
        return undefined
      }
      const text = params.prompt.at(-1).text
      if (text === 'elicitation' || text === 'elicitation-pattern' || text === 'private-form') {
        const requestId = `elicitation-${params.sessionId}-${id}`
        forms.set(params.sessionId, false)
        approvals.set(requestId, (decision) => {
          const cancelled = forms.get(params.sessionId)
          forms.delete(params.sessionId)
          update(params.sessionId, {
            sessionUpdate: 'agent_message_chunk',
            content: {
              type: 'text',
              text: text === 'private-form'
                ? (decision?.content?.choice === 'synthetic-input'
                    ? 'received'
                    : 'rejected')
                : decision?.content?.choice ?? decision?.action ?? 'unknown',
            },
          })
          reply({
            stopReason: cancelled ? 'cancelled' : 'end_turn',
          })
        })
        send({
          id: requestId,
          method: 'elicitation/create',
          params: {
            sessionId: params.sessionId,
            mode: 'form',
            message: 'Choose a strategy',
            requestedSchema: {
              type: 'object',
              properties: {
                choice: {
                  type: 'string',
                  ...(text === 'private-form'
                    ? { writeOnly: true, minLength: 5, default: 'private-default' }
                    : {
                        enum: ['small', 'large'],
                      }),
                  ...(text === 'elicitation-pattern' && { pattern: '^small$' }),
                },
              },
              required: ['choice'],
            },
          },
        })
        return undefined
      }
      if (text === 'elicitation-url') {
        const requestId = `elicitation-${params.sessionId}-${id}`
        approvals.set(requestId, (decision) => {
          send({
            method: 'elicitation/complete',
            params: { elicitationId: requestId },
          })
          update(params.sessionId, {
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text: decision?.action ?? 'unknown' },
          })
          reply({ stopReason: 'end_turn' })
        })
        send({
          id: requestId,
          method: 'elicitation/create',
          params: {
            sessionId: params.sessionId,
            mode: 'url',
            message: 'Continue on external site',
            url: 'https://example.test/authorize',
            elicitationId: requestId,
          },
        })
        return undefined
      }
      if (text === 'timeline') {
        for (const update of [
          {
            sessionUpdate: 'agent_thought_chunk',
            content: { type: 'text', text: 'Checking notes' },
            messageId: 'thought-1',
          },
          {
            sessionUpdate: 'plan',
            entries: [
              { content: 'Read notes', status: 'in_progress', priority: 'high' },
            ],
          },
          {
            sessionUpdate: 'tool_call',
            toolCallId: 'timeline-tool',
            title: 'Lookup',
            status: 'in_progress',
            rawInput: { apiKey: 'fixture-secret', query: 'notes' },
          },
          {
            sessionUpdate: 'tool_call_update',
            toolCallId: 'timeline-tool',
            status: 'completed',
            rawOutput: { text: 'result visible', authToken: 'fixture-secret' },
            content: [
              {
                type: 'diff',
                path: '/workspace/notes.txt',
                oldText: null,
                newText: 'Updated notes',
              },
              {
                type: 'terminal',
                terminalId: 'terminal-1',
              },
            ],
          },
          { sessionUpdate: 'usage_update', used: 42, size: 1000 },
        ]) {
          send({
            method: 'session/update',
            params: { sessionId: params.sessionId, update },
          })
        }
      }
      setTimeout(() => {
        const content = params.prompt.at(-1).text === 'inspect-history'
          ? {
              type: 'text',
              text: JSON.stringify(params.prompt.map(item => item.text)),
            }
          : params.prompt[0]
        send({
          method: 'session/update',
          params: {
            sessionId: params.sessionId,
            update: { sessionUpdate: 'agent_message_chunk', content },
          },
        })
        reply({ stopReason: 'end_turn' })
      }, 5)
      return undefined
    }
    default:
      if (id !== undefined) {
        send({
          id,
          error: { code: -32601, message: 'Unknown method' },
        })
      }
  }
})
