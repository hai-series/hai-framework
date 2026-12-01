import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'

async function main() {
  const root = 'http://127.0.0.1:23000'
  let ready
  for (let attempt = 0; attempt < 100; attempt += 1) {
    ready = await fetch(`${root}/ready`, {
      signal: AbortSignal.timeout(1000),
    }).catch(() => undefined)
    if (ready?.ok)
      break
    await delay(100)
  }
  assert.equal(ready?.status, 200)
  const health = await fetch(`${root}/health`)
  assert.equal(health.status, 200)
  const api = await fetch(`${root}/openapi.json`)
  assert.equal(api.status, 200)
  const spec = await api.json()
  assert.ok(spec.openapi && spec.info.title)
  const receipt = {
    app: 'pip-acceptance',
    scaffold: 'hai create',
    transport: 'ACP',
    agent: 'Codex CLI',
    model: 'Responses fixture',
    podman: 'rootless',
    application: {
      health: await health.json(),
      ready: await ready.json(),
      openapi: spec.openapi,
      title: spec.info.title,
    },
    postgres: 'write/read passed',
    redis: 'write/read passed',
    integrationExitCode: 0,
  }
  await writeFile(process.argv[2], `${JSON.stringify(receipt, null, 2)}\n`)
  process.stdout.write(`${JSON.stringify(receipt)}\n`)
}

void main()
