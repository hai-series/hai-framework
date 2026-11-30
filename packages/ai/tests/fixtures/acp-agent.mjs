import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline'

function send(value) {
  return process.stdout.write(
    `${JSON.stringify({ jsonrpc: '2.0', ...value })}\n`,
  )
}
const state = process.env.HOME
const sessions = new Map()
const resumable = !process.argv.includes('--no-resume')
const traceFlag = process.argv.indexOf('--recovery-trace')
const recoveryTrace = traceFlag < 0
  ? undefined
  : process.argv[traceFlag + 1]
const historyPath = join(state, 'session.json')
const tracedMethods = new Set([
  'session/new',
  'session/resume',
  'session/load',
  'session/prompt',
])
let mcpServers = []
let pending
let cancellations = 0
const line = createInterface({ input: process.stdin })
line.on('line', async (text) => {
  const message = JSON.parse(text)
  const { id, method, params } = message
  if (recoveryTrace && tracedMethods.has(method))
    await appendFile(recoveryTrace, `${method}\n`)
  const reply = result => send({ id, result })
  const event = (sessionId, text) =>
    send({
      method: 'session/update',
      params: {
        sessionId,
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text },
        },
      },
    })
  if (method === 'initialize') {
    return reply({
      protocolVersion: process.argv.includes('--incompatible-version')
        ? 999
        : 1,
      agentInfo: { name: 'fixture', version: '1' },
      agentCapabilities: {
        loadSession: resumable,
        sessionCapabilities: {
          ...(resumable
            ? { resume: {} }
            : {}),
          close: {},
          list: {},
        },
        promptCapabilities: {},
      },
      authMethods: [],
    })
  }
  if (method === 'session/new') {
    mcpServers = params.mcpServers
    const sessionId = recoveryTrace
      ? randomUUID()
      : 'native-fixture'
    sessions.set(sessionId, params.cwd)
    if (!recoveryTrace) {
      await mkdir(state, { recursive: true })
      await writeFile(historyPath, JSON.stringify({ cwd: params.cwd }))
    }
    event(sessionId, 'created')
    return reply({ sessionId })
  }
  if (method === 'session/resume' || method === 'session/load') {
    const history = await readFile(historyPath, 'utf8').catch((error) => {
      if (recoveryTrace && error.code === 'ENOENT')
        return undefined
      throw error
    })
    if (history === undefined) {
      return send({
        id,
        error: { code: -32602, message: 'Native history has not been written' },
      })
    }
    const saved = JSON.parse(history)
    sessions.set(params.sessionId, saved.cwd)
    return reply({})
  }
  if (method === 'session/close')
    return reply({})
  if (method === 'session/list')
    return reply({ sessions: [] })
  if (method === 'session/set_mode' || method === 'session/set_config_option')
    return reply({ configOptions: [] })
  if (method === 'session/cancel') {
    cancellations++
    if (pending) {
      send({
        id: pending,
        result: { stopReason: 'cancelled' },
      })
      pending = undefined
    }
    return
  }
  if (method === 'session/prompt') {
    const content = params.prompt[0].text
    if (recoveryTrace) {
      await writeFile(historyPath, JSON.stringify({
        cwd: sessions.get(params.sessionId),
      }))
    }
    if (content === 'exit')
      process.exit(1)
    if (content === 'inspect-repo') {
      const cwd = sessions.get(params.sessionId)
      const instructions = await readFile(join(cwd, 'AGENTS.md'), 'utf8')
      const skill = await readFile(join(cwd, '.agents', 'skills', 'sample', 'SKILL.md'), 'utf8')
      event(params.sessionId, JSON.stringify({
        cwd,
        processCwd: process.cwd(),
        instructions,
        skill,
      }))
      return reply({ stopReason: 'end_turn' })
    }
    if (content === 'credential-boundary') {
      event(params.sessionId, JSON.stringify({
        agent: process.env.ACP_TEST_AGENT_VALUE === 'agent-only-fixture',
        git: Object.hasOwn(process.env, 'GIT_CONFIG_VALUE_0'),
      }))
      return reply({ stopReason: 'end_turn' })
    }
    if (content === 'proxy') {
      event(params.sessionId, process.env.HTTP_PROXY ?? '')
      return reply({ stopReason: 'end_turn' })
    }
    if (content === 'pid') {
      event(params.sessionId, String(process.pid))
      return reply({ stopReason: 'end_turn' })
    }
    if (content === 'cancel-count') {
      event(params.sessionId, String(cancellations))
      return reply({ stopReason: 'end_turn' })
    }
    if (content === 'mcp') {
      event(
        params.sessionId,
        mcpServers.map(server => server.name).join(','),
      )
      return reply({ stopReason: 'end_turn' })
    }
    if (content === 'wait') {
      pending = id
      event(params.sessionId, 'waiting')
      return
    }
    if (content === 'hang') {
      event(params.sessionId, 'hanging')
      return
    }
    if (content === 'write') {
      await writeFile(
        join(sessions.get(params.sessionId), 'files', 'agent.txt'),
        'agent output',
      )
    }
    if (content === 'overflow') {
      for (let i = 0; i < 20; i++) event(params.sessionId, 'x'.repeat(500))
      return reply({ stopReason: 'end_turn' })
    }
    event(
      params.sessionId,
      content === 'json'
        ? '{"answer":42}'
        : content === 'bad-json'
          ? 'prefix {"answer":42}'
          : content,
    )
    return reply({
      stopReason: content === 'max-tokens'
        ? 'max_tokens'
        : 'end_turn',
    })
  }
  if (id !== undefined) {
    send({
      id,
      error: { code: -32601, message: 'Unsupported fixture method' },
    })
  }
})
