import process from 'node:process'
import { core } from '@h-ai/core'

function value(result) {
  if (!result.success)
    throw new Error(result.error.code)
  return result.data
}

async function main() {
  core.init({
    logging: { level: 'fatal' },
  })
  const { reldb } = await import('@h-ai/reldb')
  const { HAI_DB_TYPE: type, HAI_DB_HOST: host, HAI_DB_PORT: port, HAI_DB_DATABASE: database, HAI_DB_USER: user, HAI_DB_PASSWORD: password } = process.env
  value(await reldb.init({
    type,
    host,
    port: Number(port || 5432),
    database,
    user,
    password,
  }))
  try {
    const [mode, key] = process.argv.slice(2)
    if (mode === 'receipts') {
      const rows = value(await reldb.sql.query('SELECT id, kind, state, owner_node AS owner, parent_id AS parent, reason FROM hai_runner_executions'))
      process.stdout.write(JSON.stringify(rows))
    }
    else if (mode === 'turn') {
      const row = value(await reldb.sql.get('SELECT data FROM hai_agent_turns WHERE id = ?', [key]))
      process.stdout.write(row
        ? typeof row.data === 'string'
          ? row.data
          : JSON.stringify(row.data)
        : 'null')
    }
    else if (mode === 'events') {
      const rows = value(await reldb.sql.query('SELECT event_json FROM hai_runner_events WHERE execution_id = ?', [key]))
      const types = rows.map(row => (typeof row.event_json === 'string'
        ? JSON.parse(row.event_json)
        : row.event_json).value.type)
      process.stdout.write(JSON.stringify(types))
    }
    else {
      throw new Error('Unknown acceptance query')
    }
  }
  finally {
    await reldb.close()
  }
}

void main().catch((error) => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
