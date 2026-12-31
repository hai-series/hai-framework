import process from 'node:process'
import { ai } from '@h-ai/ai'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { vecdb } from '@h-ai/vecdb'

function value(result) {
  if (!result.success)
    throw new Error(result.error.message, { cause: result.error })
  return result.data
}

async function run() {
  try {
    value(await reldb.init(JSON.parse(process.env.HAI_TEST_SCHEMA_DB)))
    if (process.argv[2] === 'prepare') {
      value(await runner.init({ nodeId: 'schema-owner', executor: false }))
      process.stdout.write('RESULT:{"success":true}\n')
    }
    else {
      const privileges = value(await reldb.sql.get('SELECT has_schema_privilege(current_schema(), \'CREATE\') AS ddl'))
      if (privileges.ddl)
        throw new Error('Unexpected schema privileges')
      value(await vecdb.init({ type: 'qdrant', url: process.env.HAI_TEST_SCHEMA_VECTOR }))
      value(await runner.init({ nodeId: 'schema-reader', executor: false }))
      const ready = await ai.init({
        llm: {},
        acp: { agents: [] },
      }, { runner, acpPolicy: {}, schemaMode: 'validate' })
      if (ready.success) {
        value(await ai.knowledge.setup({ collection: 'schema_test' }))
        value(await ai.knowledge.listDocuments({ collection: 'schema_test' }))
        const models = ai.llm.models
        if (process.argv[2] === 'write')
          value(await models.register({ id: 'schema-test', model: 'offline' }))
        if (value(await models.get('schema-test'))?.value.model !== 'offline')
          throw new Error('Missing persisted model')
      }
      process.stdout.write(`RESULT:${JSON.stringify(ready.success
        ? { success: true }
        : {
            success: false,
            code: ready.error.code,
            message: ready.error.message,
            active: ai.isInitialized,
          })}\n`)
    }
  }
  finally {
    await ai.close()
    await runner.close()
    await vecdb.close()
    await reldb.close()
  }
}

void run()
