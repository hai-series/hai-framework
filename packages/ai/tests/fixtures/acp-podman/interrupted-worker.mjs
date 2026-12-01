import assert from 'node:assert/strict'
import process from 'node:process'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'

async function main() {
  const options = JSON.parse(process.argv[2])
  assert.equal((await reldb.init({ type: 'sqlite', database: process.argv[3] })).success, true)
  assert.equal((await runner.init(options)).success, true)
  assert.equal(runner.register('pip-interrupt', async (_input, context) => {
    const launched = await context.start({
      command: '/bin/sh',
      args: ['-ec', 'podman --remote network create owned; printf started; exec sleep 120'],
    })
    assert.equal(launched.success, true)
    launched.data.stderr.resume()
    launched.data.stdout.once('data', () => {
      launched.data.stdout.resume()
      process.send?.('started')
    })
    await launched.data.completion
    return null
  }).success, true)
  process.on('disconnect', () => {
    void runner.close().then(() => reldb.close())
  })
  process.send?.('registered')
}

void main()
