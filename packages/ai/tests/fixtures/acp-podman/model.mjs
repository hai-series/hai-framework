import { createServer } from 'node:http'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'

const compose = process.env.HAI_ACP_COMPOSE_FIXTURE === '1'
const commands = [
  'hai --cwd /workspace create pip-acceptance --type api --defaults --no-install --no-git --no-deploy && test -f /workspace/pip-acceptance/package.json && printf "HAI_SCAFFOLD_VERIFIED\\n"',
  compose ? 'bash /opt/hai-acceptance/compose-acceptance.sh' : 'bash /opt/hai-acceptance/application.sh',
]
const markers = [
  'HAI_SCAFFOLD_VERIFIED',
  compose ? 'HAI_COMPOSE_APPLICATION_VERIFIED' : 'HAI_PODMAN_APPLICATION_VERIFIED',
]
const sessions = new Map()
const calls = new Map()
let sequence = 0

createServer(async (request, response) => {
  if (request.url === '/ready') {
    response.end('ready')
    return
  }
  if (request.method !== 'POST' || request.url !== '/v1/responses') {
    response.writeHead(404).end()
    return
  }
  let body = ''
  for await (const chunk of request)
    body += String(chunk)
  const input = JSON.parse(body)
  const toolResult = (input.input ?? []).findLast(item => item.type === 'function_call_output')
  const output = JSON.stringify(toolResult?.output ?? '')
  const tag = compose
    ? calls.get(toolResult?.call_id) ?? /HAI_COMPOSE_E2E_([12])/u.exec(JSON.stringify(input.input ?? []))?.[1]
    : '1'
  if (!tag) {
    response.writeHead(422).end()
    return
  }
  let { phase, pending, sawMarker } = sessions.get(tag) ?? { phase: 0, pending: false, sawMarker: false }
  if (pending && toolResult) {
    sawMarker ||= output.includes(markers[phase])
    if (sawMarker && output.includes('Process exited with code 0')) {
      phase += 1
      pending = false
      sawMarker = false
    }
  }
  const id = ++sequence
  const sessionId = /(?:session ID|session id)\s*(?:[:=]\s*)?(\d+)/u.exec(output)?.[1]
  const tools = (input.tools ?? []).flatMap(tool => tool.type === 'namespace'
    ? (tool.tools ?? []).map(entry => entry.name)
    : [tool.name])
  process.stdout.write(`sequence=${id} turn=${tag} phase=${phase} tools=${tools.filter(Boolean).join(',')} result=${toolResult
    ? output.slice(compose
        ? -12000
        : 0, compose ? undefined : 800)
    : '-'}\n`)
  const call = phase >= commands.length
    ? undefined
    : !pending
        ? {
            name: 'exec_command',
            arguments: {
              cmd: commands[phase],
              workdir: '/workspace',
              yield_time_ms: 1000,
              max_output_tokens: 3000,
            },
          }
        : sessionId && {
          name: 'write_stdin',
          arguments: {
            session_id: Number(sessionId),
            chars: '',
            yield_time_ms: 1000,
            max_output_tokens: 3000,
          },
        }
  if (call) {
    pending = true
    calls.set(`call_hai_podman_${id}`, tag)
  }
  sessions.set(tag, { phase, pending, sawMarker })
  const parts = phase === commands.length && compose
    ? [`HAI_SSE_PREFIX_${tag}\n\n`, `HAI_SSE_RESUMED_${tag}\n\n`, markers[1]]
    : [
        phase === commands.length
          ? markers[1]
          : 'The Codex tool did not complete the acceptance command.',
      ]
  const text = parts.join('')
  const item = call
    ? {
        id: `fc_hai_podman_${id}`,
        call_id: `call_hai_podman_${id}`,
        type: 'function_call',
        status: 'completed',
        name: call.name,
        arguments: JSON.stringify(call.arguments),
      }
    : {
        id: `msg_hai_podman_${id}`,
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [
          { type: 'output_text', text, annotations: [] },
        ],
      }
  const result = {
    id: `resp_hai_podman_${id}`,
    object: 'response',
    created_at: 1,
    model: input.model,
    status: 'completed',
    output: [item],
    usage: {
      input_tokens: 4,
      output_tokens: 3,
      total_tokens: 7,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens_details: { reasoning_tokens: 0 },
    },
  }
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  let eventSequence = 0
  const send = (type, data) => response.write(`data: ${JSON.stringify({ type, sequence_number: eventSequence++, ...data })}\n\n`)
  send('response.created', {
    response: { ...result, status: 'in_progress', output: [] },
  })
  send('response.output_item.added', {
    output_index: 0,
    item: call
      ? { ...item, status: 'in_progress', arguments: '' }
      : { ...item, status: 'in_progress', content: [] },
  })
  if (call) {
    send('response.function_call_arguments.delta', { item_id: item.id, output_index: 0, delta: item.arguments })
    send('response.function_call_arguments.done', { item_id: item.id, output_index: 0, arguments: item.arguments })
  }
  else {
    const part = { type: 'output_text', text: '', annotations: [] }
    send('response.content_part.added', {
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      part,
    })
    for (const [index, delta] of parts.entries()) {
      if (index) {
        await delay(index === 1
          ? 6000
          : 8000)
      }
      send('response.output_text.delta', {
        item_id: item.id,
        output_index: 0,
        content_index: 0,
        delta,
      })
    }
    send('response.output_text.done', {
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      text,
    })
    send('response.content_part.done', {
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      part: { ...part, text },
    })
  }
  send('response.output_item.done', { output_index: 0, item })
  send('response.completed', { response: result })
  response.end()
}).listen(19877, '0.0.0.0')
