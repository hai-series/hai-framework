import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner, RunnerConfigSchema } from '@h-ai/runner'
import { json } from '@sveltejs/kit'
import { config } from '#lib/server/config.js'

// 探针仅暴露原有角色信息；同一副本只允许一组依赖检查在途。
let checking: Promise<boolean> | undefined
export async function GET() {
  checking ??= Promise.all([
    cache.ping(),
    reldb.sql.get('SELECT 1 AS ready'),
  ])
    .then(([redis, db]) => redis.success && db.success)
    .catch(() => false)
    .finally(() => { checking = undefined })
  let timeout: ReturnType<typeof setTimeout> | undefined
  const ready = await Promise.race([
    checking,
    new Promise<boolean>((resolve) => {
      timeout = setTimeout(resolve, 1000, false)
    }),
  ]).finally(() => clearTimeout(timeout))
  if (!ready) {
    return new Response(null, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
  return json({
    role: config().runnerApi?.role ?? 'standalone',
    nodeId: RunnerConfigSchema.parse(core.config.get('runner')).nodeId,
    executor: runner.isExecutor,
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
