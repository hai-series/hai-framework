import { core } from '@h-ai/core'
import { runner, RunnerConfigSchema } from '@h-ai/runner'
import { json } from '@sveltejs/kit'
import { config } from '#lib/server/config.js'

export function GET() {
  return json({
    role: config().runnerApi?.role ?? 'standalone',
    nodeId: RunnerConfigSchema.parse(core.config.get('runner')).nodeId,
    executor: runner.isExecutor,
  })
}
