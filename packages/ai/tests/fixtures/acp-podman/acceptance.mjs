import assert from 'node:assert/strict'
import { execFile, fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { ai } from '@h-ai/ai'
import { reldb } from '@h-ai/reldb'
import { runner as frameworkRunner } from '@h-ai/runner'

const execute = promisify(execFile)
const scope = { tenantId: 'acceptance', userId: 'operator' }
const slots = process.env.HAI_ACP_NESTED_PODMAN_SLOTS?.split(':') ?? []
const output = process.env.HAI_ACP_NESTED_PODMAN_RESULTS
const image = process.env.HAI_ACP_NESTED_PODMAN_IMAGE
const resources = {
  cpu: 1,
  memoryMiB: 2048,
  pids: 320,
  scratchMiB: 11000,
}
const podman = async (...args) => (await execute('podman', args, { timeout: 60000, maxBuffer: 256 * 1024 })).stdout.trim()

function unpack(result) {
  assert.equal(result.success, true, result.success
    ? undefined
    : JSON.stringify(result.error))
  return result.data
}

function settingsFor(imageId, settings = {}) {
  return {
    nodeId: `pip-acceptance-${randomUUID()}`,
    engine: 'podman',
    podmanStorageSlots: slots,
    capacity: {
      cpu: 2,
      memoryMiB: 4096,
      pids: 640,
      scratchMiB: 22000,
    },
    environments: [
      {
        id: 'container-tests',
        image: imageId,
        resources,
        runtimeProfile: 'nested-rootless-podman',
        ...settings,
      },
    ],
  }
}

async function startRunner(runner, imageId, settings) {
  unpack(await reldb.init({ type: 'sqlite', database: ':memory:' }))
  unpack(await runner.init(settingsFor(imageId, settings)))
}

async function waitFor(check) {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (await check())
      return
    await delay(200)
  }
  assert.fail('Rootless Podman task did not reach the required state')
}

async function podmanImage() {
  assert.ok(image && output && slots.length, 'Set the required acceptance image, slots and results directory')
  assert.equal(await podman('info', '--format', '{{.Host.Security.Rootless}}'), 'true')
  return (await podman('image', 'inspect', '--format', '{{.Id}}', image)).replace(/^(?:sha256:)?/u, 'sha256:')
}

test('reclaims two concurrent Rootless Podman tasks after cancellation', { timeout: 180000 }, async () => {
  const digest = await podmanImage()
  assert.ok(slots.length >= 2, 'Two independent mounts are required for concurrency acceptance')
  const runner = frameworkRunner.create()
  const started = new Map()
  try {
    await startRunner(runner, digest)
    unpack(runner.register('pip-isolation', async (owner, context) => {
      const handle = unpack(await context.start({
        command: '/bin/sh',
        args: [
          '-ec',
          'test ! -e /workspace/owner; printf "%s" "$1" >/workspace/owner; test "$(podman --remote network create proof)" = proof; printf "%s" "$1"; exec sleep 120',
          'isolation',
          owner,
        ],
      }))
      await new Promise((resolve) => {
        handle.stdout.once('data', (chunk) => {
          started.set(context.id, String(chunk))
          handle.stdout.resume()
          resolve()
        })
        void handle.completion.then(resolve)
      })
      handle.stderr.resume()
      return (await handle.completion).code
    }))
    const [first, second] = await Promise.all(
      ['first', 'second'].map(async owner => unpack(await runner.submit({
        scope,
        environmentId: 'container-tests',
        kind: 'pip-isolation',
        input: owner,
      }))),
    )
    await waitFor(() => started.size === 2)
    assert.equal(started.get(first.id), 'first')
    assert.equal(started.get(second.id), 'second')
    assert.equal((await Promise.all(slots.map(async slot => (await readdir(slot)).includes('.hai-runner-lock')))).filter(Boolean).length, 2)
    await Promise.all([first, second].map(async job => unpack(await runner.cancel(scope, job.id))))
    await waitFor(async () => (await Promise.all([first, second].map(async job => unpack(await runner.get(scope, job.id)))))
      .every(job => job.status === 'cancelled'))
    for (const slot of slots)
      assert.deepEqual((await readdir(slot)).filter(entry => entry !== 'lost+found' && entry !== '.hai-runner-guard'), [])
  }
  finally {
    try {
      unpack(await runner.close())
    }
    finally {
      await reldb.close()
    }
  }
})

test('holds the disk after losing a worker and releases it after original-node reconciliation', { timeout: 180000 }, async () => {
  const digest = await podmanImage()
  const directory = await mkdtemp(join(tmpdir(), 'hai-pip-restart-'))
  const database = join(directory, 'runner.sqlite')
  const settings = {
    ...settingsFor(digest),
    podmanStorageSlots: slots.slice(0, 1),
    leaseMs: 2000,
    pollMs: 25,
  }
  const api = frameworkRunner.create()
  const restored = frameworkRunner.create()
  let job
  let worker
  async function receipt() {
    if (!job)
      return undefined
    const row = unpack(await reldb.sql.get('SELECT container_json FROM hai_runner_executions WHERE id = ?', [job.id]))
    const stored = typeof row?.container_json === 'string'
      ? JSON.parse(row.container_json)
      : row?.container_json
    return stored?.id
  }
  try {
    unpack(await reldb.init({ type: 'sqlite', database }))
    unpack(await api.init({
      ...settings,
      nodeId: `api-${randomUUID()}`,
      executor: false,
      podmanStorageSlots: [],
    }))
    worker = fork(new URL('./interrupted-worker.mjs', import.meta.url), [
      JSON.stringify(settings),
      database,
    ], { execArgv: [] })
    const [registered] = await once(worker, 'message', {
      signal: AbortSignal.timeout(90000),
    })
    assert.equal(registered, 'registered')
    const started = once(worker, 'message', {
      signal: AbortSignal.timeout(30000),
    })
    job = unpack(await api.submit({
      scope,
      kind: 'pip-interrupt',
      environmentId: 'container-tests',
      input: null,
    }))
    const [startedMessage] = await started
    assert.equal(startedMessage, 'started')
    const stopped = once(worker, 'exit')
    worker.kill('SIGKILL')
    await stopped
    unpack(await restored.init(settings))
    await waitFor(async () => unpack(await restored.get(scope, job.id)).status === 'unknown')
    const current = await receipt()
    assert.match(current, /^[a-f0-9]{64}$/u)
    assert.ok((await readdir(slots[0])).includes('.hai-runner-lock'))
    const review = { operatorId: 'fixture', reason: 'Reconciled on the original node' }
    assert.equal((await restored.reconcileUnknown(scope, job.id, review)).success, false)
    await podman('rm', '--force', '--time=1', current)
    unpack(await restored.reconcileUnknown(scope, job.id, review))
    assert.deepEqual((await readdir(slots[0])).filter(entry => entry !== 'lost+found' && entry !== '.hai-runner-guard'), [])
  }
  finally {
    if (worker?.exitCode === null && worker.signalCode === null) {
      const stopped = once(worker, 'exit')
      worker.kill('SIGKILL')
      await stopped
    }
    try {
      const current = await receipt()
      if (current)
        await podman('rm', '--ignore', '--force', current)
      await restored.close()
      await api.close()
    }
    finally {
      await reldb.close()
      await rm(directory, { recursive: true, force: true })
    }
  }
})

test('real Codex over ACP creates and tests a PostgreSQL and Redis application', { timeout: 600000 }, async () => {
  const digest = await podmanImage()
  await mkdir(output, { recursive: true })
  const network = `hai-pip-${randomUUID()}`
  const model = await readFile(new URL('./model.mjs', import.meta.url), 'utf8')
  const runner = frameworkRunner.create()
  let gateway
  let receipt
  const toolEvents = []
  await podman('network', 'create', '--internal', network)
  try {
    gateway = await podman('run', '--detach', '--pull=never', '--network', network, '--entrypoint', 'node', digest, '--input-type=module', '-e', model)
    const address = await podman('inspect', '--format', `{{ (index .NetworkSettings.Networks "${network}").IPAddress }}`, gateway)
    assert.match(address, /^\d+\.\d+\.\d+\.\d+$/u)
    await waitFor(async () => {
      try {
        return await podman('exec', gateway, 'node', '-e', 'fetch("http://127.0.0.1:19877/ready").then(r=>r.text()).then(t=>process.stdout.write(t))') === 'ready'
      }
      catch {
        return false
      }
    })
    await startRunner(runner, digest, { networkPolicy: 'internal', network })
    unpack(await ai.init({
      llm: {
        models: [
          {
            id: 'fixture',
            model: 'hai-podman-fixture',
            protocol: 'responses',
            apiKey: randomUUID(),
            baseUrl: `http://${address}:19877/v1`,
            capabilities: {
              contextWindow: 32768,
              maxOutputTokens: 1024,
              inputModalities: ['text'],
              toolCalling: true,
            },
          },
        ],
      },
      acp: {
        promptTimeout: 480000,
        agents: [
          {
            id: 'codex',
            name: 'Codex',
            mode: 'embedded',
            adapter: 'codex',
            modelIds: ['fixture'],
            environmentIds: ['container-tests'],
          },
        ],
      },
    }, {
      runner,
      acpPolicy: {
        allowNestedPodman: (subject, target) => subject.tenantId === scope.tenantId && subject.userId === scope.userId
          && target.environmentId === 'container-tests' && target.agentId === 'codex' && target.workspaceId === 'acceptance-repo',
        allowWorkspace: (_subject, id) => id === 'acceptance-repo',
        resolveProject: async () => ({
          revision: '1'.repeat(40),
          files: {},
        }),
        async publishProject({ changes }) {
          assert.ok(changes.paths.includes('pip-acceptance/package.json'))
          assert.ok(changes.paths.includes('pip-acceptance/apps/pip-acceptance-serv/tests/service.test.ts'))
          const match = /\+\+\+ after\/acceptance\.json\n@@[^\n]*\n((?:\+[^\n]*\n)+)/u.exec(changes.patch)
          assert.ok(match, 'The returned project patch is missing the independently checked application receipt')
          receipt = JSON.parse(match[1].split('\n').filter(Boolean).map(line => line.slice(1)).join('\n'))
          return { id: 'acceptance-patch', name: 'acceptance.patch' }
        },
      },
    }))
    const result = unpack(await ai.acp.scoped(scope).run({
      agentId: 'codex',
      workspaceId: 'acceptance-repo',
      prompt: 'Use hai create to create and test a service connected to PostgreSQL and Redis.',
      execution: { mode: 'task', environmentId: 'container-tests' },
      permissions: { profile: 'workspace', approval: 'never' },
      limits: { queueTimeoutMs: 15000, runTimeoutMs: 450000 },
    }, {
      onEvent(event) {
        if (event?.type === 'tool')
          toolEvents.push(event)
      },
    }))
    assert.match(result.output.text, /HAI_PODMAN_APPLICATION_VERIFIED/u)
    assert.ok(toolEvents.some(event => JSON.stringify(event).includes('hai --cwd /workspace create')))
    assert.ok(toolEvents.some(event => event.status === 'completed'))
    assert.equal(receipt?.integrationExitCode, 0)
    assert.equal(receipt?.postgres, 'write/read passed')
    assert.equal(receipt?.redis, 'write/read passed')
    await writeFile(join(output, 'application.json'), `${JSON.stringify({ ...receipt, workerImage: digest, taskId: result.taskId }, null, 2)}\n`)
  }
  finally {
    try {
      await writeFile(join(output, 'acp-tool-events.json'), `${JSON.stringify(toolEvents, null, 2)}\n`)
      if (gateway)
        await writeFile(join(output, 'model-steps.log'), `${await podman('logs', gateway)}\n`)
      await ai.close()
      unpack(await runner.close())
    }
    finally {
      await reldb.close()
      if (gateway)
        await podman('rm', '--force', gateway)
      await podman('network', 'rm', network)
    }
  }
})
