import { on } from 'node:events'
import process from 'node:process'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'

async function main() {
  const { database, nodeId } = JSON.parse(process.env.HAI_TEST_RUNNER_SCHEMA)
  const node = runner.create()
  const connected = await reldb.init(database)
  if (!connected.success)
    throw new Error(connected.error.message)
  try {
    const messages = on(process, 'message', {
      close: ['disconnect'],
    })
    process.send({ ready: true })
    for await (const [message] of messages) {
      if (message === 'close')
        break
      const result = await node.init({ nodeId, executor: false })
      if (result.success && database.schema) {
        const accepted = await node.submit({
          scope: { tenantId: 'review', userId: 'sample' },
          kind: 'schema',
          input: nodeId,
          idempotencyKey: 'same-key',
        })
        process.send({ success: accepted.success })
      }
      else {
        process.send({ success: result.success })
      }
    }
  }
  finally {
    await node.close()
    await reldb.close()
    if (process.connected)
      process.disconnect()
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
  if (process.connected)
    process.disconnect()
})
