import type { BuiltinToolBroker } from '@h-ai/ai'
import type { IamConfigSettingsInput } from '@h-ai/iam'
import type { Server } from 'node:http'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname } from 'node:path'
import process from 'node:process'
import { ai, AIConfigSchema } from '@h-ai/ai'
import { cache, CacheConfigSchema } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { crypto } from '@h-ai/crypto'
import { iam, IamConfigSchema } from '@h-ai/iam'
import { KitConfigSchema } from '@h-ai/kit'
import { reldb, ReldbConfigSchema } from '@h-ai/reldb'
import { runner, RunnerConfigSchema } from '@h-ai/runner'
import { storage, StorageConfigSchema } from '@h-ai/storage'
import { vecdb, VecdbConfigSchema } from '@h-ai/vecdb'
import { artifactStore } from './artifacts.js'
import { agentConfigSchema, config, production } from './config.js'
import { initWorkspace, value } from './data.js'
import { bootstrapIamCache } from './iam-bootstrap.js'
import { createPolicy, jobFiles } from './resources.js'
import { responsePublisher, startResponseReplay, stopResponseReplay } from './response-replay.js'
import { toolHost } from './tool-host.js'
import { startTurnFinalizer } from './workspace.js'

let broker: BuiltinToolBroker | undefined
let server: Server | undefined
let stopFinalizer: (() => Promise<void>) | undefined
const webOnly = () => config().runnerApi?.role === 'web'

async function bootstrapRunnerAdministrator() {
  if (config().runnerApi?.role !== 'api' || !process.env.HAI_ADMIN_DEFAULT_PASSWORD)
    return
  const users = value(await iam.user.listUsers({ page: 1, pageSize: 1 }))
  if (users.total)
    return
  const role = value(await iam.authz.getRoleByCode('admin'))
  if (!role)
    throw new Error('IAM administrator role is unavailable')
  value(await iam.user.createUser({ username: 'admin', password: process.env.HAI_ADMIN_DEFAULT_PASSWORD }, {
    roleIds: [role.id],
  }))
}

export const runtime = core.module.createRuntime([
  {
    name: 'configuration',
    start() {
      core.init({
        configDir: './config',
        configSchemas: {
          agent: agentConfigSchema,
          ai: AIConfigSchema,
          cache: CacheConfigSchema,
          db: ReldbConfigSchema,
          iam: IamConfigSchema,
          kit: KitConfigSchema,
          runner: RunnerConfigSchema,
          storage: StorageConfigSchema,
          vecdb: VecdbConfigSchema,
        },
      })
      core.i18n.setGlobalLocale(core.config.get<{ defaultLocale: string }>('core')?.defaultLocale ?? 'zh-CN')
      const api = config().runnerApi
      if (api && RunnerConfigSchema.parse(core.config.get('runner')).executor !== (api.role === 'worker'))
        throw new Error('Runner executor must be enabled only on the Worker role')
      if (production()) {
        const db = ReldbConfigSchema.parse(core.config.get('db'))
        const kv = CacheConfigSchema.parse(core.config.get('cache'))
        const vectors = VecdbConfigSchema.parse(core.config.get('vecdb'))
        const files = StorageConfigSchema.parse(core.config.get('storage'))
        if (db.type === 'sqlite' || kv.type !== 'redis' || vectors.type !== 'qdrant' || files.type !== 's3')
          throw new Error('Agent deployment requires PostgreSQL or MySQL, Redis, Qdrant and S3')
      }
    },
    close() {},
  },
  {
    name: 'reldb',
    async start() {
      const db = ReldbConfigSchema.parse(core.config.get('db'))
      if (db.type === 'sqlite' && db.database !== ':memory:')
        await mkdir(dirname(db.database), { recursive: true })
      return reldb.init(db)
    },
    close: () => reldb.close(),
  },
  {
    name: 'cache',
    start: () => cache.init(CacheConfigSchema.parse(core.config.get('cache'))),
    close: () => cache.close(),
  },
  {
    name: 'response-replay',
    start() {
      if (!webOnly())
        startResponseReplay(CacheConfigSchema.parse(core.config.get('cache')))
    },
    close: stopResponseReplay,
  },
  {
    name: 'crypto',
    start: () => crypto.init(),
    close: () => crypto.close(),
  },
  {
    name: 'storage',
    start: () => storage.init(StorageConfigSchema.parse(core.config.get('storage'))),
    close: () => storage.close(),
  },
  {
    name: 'vecdb',
    start: () => vecdb.init(VecdbConfigSchema.parse(core.config.get('vecdb'))),
    close: () => vecdb.close(),
  },
  {
    name: 'iam-cache-bootstrap',
    start: bootstrapIamCache,
    close() {},
  },
  {
    name: 'iam',
    // 保留 Core 已校验的外部认证配置引用，以便 IAM 订阅热更新。
    start: () => iam.init(core.config.getOrThrow<IamConfigSettingsInput>('iam')),
    close: () => iam.close(),
  },
  {
    name: 'workspace',
    start: () => webOnly()
      ? undefined
      : initWorkspace(),
    close() {},
  },
  {
    name: 'runner-administrator',
    start: bootstrapRunnerAdministrator,
    close() {},
  },
  {
    name: 'artifacts',
    start: () => webOnly()
      ? undefined
      : artifactStore.prepare(),
    close() {},
  },
  {
    name: 'runner',
    start: () => webOnly()
      ? undefined
      : runner.init(RunnerConfigSchema.parse(core.config.get('runner'))),
    close: () => runner.close(),
  },
  {
    name: 'ai',
    start: () => ai.init(AIConfigSchema.parse(core.config.get('ai')), webOnly()
      ? undefined
      : {
          runner,
          acpPolicy: {
            ...createPolicy(() => broker),
            publishText: responsePublisher(),
          },
          mcpJobFiles: jobFiles,
        }),
    close: () => ai.close(),
  },
  {
    name: 'tools',
    start: () => webOnly()
      ? undefined
      : toolHost.start(),
    close: () => toolHost.close(),
  },
  {
    name: 'mcp-broker',
    async start() {
      const { toolUrl, toolPort } = config()
      if (!toolUrl || !toolPort || !runner.isExecutor || !config().workbench.tools)
        return
      broker = value(ai.tools.createBroker({
        service: toolHost.brokerService(),
        url: toolUrl,
      }))
      const active = broker
      server = createServer((request, response) => {
        void active.handleRequest(request, response).catch(() => response.destroy())
      })
      server.listen(toolPort)
      await once(server, 'listening')
    },
    async close() {
      broker?.close()
      broker = undefined
      if (!server)
        return
      const active = server
      server = undefined
      if (active.listening) {
        active.close()
        active.closeAllConnections()
        await once(active, 'close')
      }
    },
  },
  {
    name: 'turn-finalizer',
    start() {
      if (!webOnly() && config().runnerApi?.role !== 'worker')
        stopFinalizer = startTurnFinalizer()
    },
    async close() {
      await stopFinalizer?.()
      stopFinalizer = undefined
    },
  },
])
