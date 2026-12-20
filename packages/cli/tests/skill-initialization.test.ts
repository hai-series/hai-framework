import { readFileSync } from 'node:fs'
import process from 'node:process'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { typecheckVirtualFiles } from '../../../scripts/check-module-jsdoc.mjs'
import { skillExample } from './skill-example.js'

it('使用实际包的公开类型编译初始化、业务及宿主示例', () => {
  // 模拟应用提供的上下文。文档内定义的输入输出、依赖与调用保留原样。
  const examples = new Map<string, string>()
  examples.set('skill-reldb.ts', skillExample('reldb', 'core.config.validate(\'db\''))
  for (const name of [
    'cache',
    'storage',
    'vecdb',
    'reach',
    'iam',
    'scheduler',
  ]) {
    examples.set(`skill-${name}.ts`, skillExample(name, `${name}.init(`))
  }
  examples.set('skill-payment.ts', `import type { SessionData } from '@h-ai/kit'
declare global { namespace App { interface Locals { session?: SessionData | null; requestId: string } } }
${skillExample('payment', 'export function createPaymentHandler(')}`)
  examples.set('skill-articles.ts', [
    skillExample('app-create', 'interface CreateArticleInput'),
    skillExample('app-create', 'const BUSINESS_SCHEMA'),
    skillExample('app-create', 'function createArticle('),
  ].join('\n'))
  examples.set('skill-users.ts', skillExample('reldb', 'class UserRepository'))
  examples.set('skill-config.ts', skillExample('app-create', 'core.config.resolve('))
  examples.set('skill-paths.ts', `import type { HandleConfig, TransportEncryptionOptions } from '@h-ai/kit'
declare const settings: HandleConfig, transport: TransportEncryptionOptions, basePath: string
${skillExample('build', 'kit.createHandle(', 'paths')}`)
  examples.set('skill-speech.ts', `import { ai } from '@h-ai/ai'
declare const micChunks: AsyncIterable<Uint8Array>
declare function updateTranscript(text: string, final: boolean): void
${skillExample('ai', 'ai.audio.transcribeStream(', 'guide')}`)
  examples.set('skill-serv.ts', `declare function closeApp(): Promise<void>
${skillExample('serv', 'serv.listen(app,')}`)
  examples.set('skill-cors.ts', `import { apiContract } from '@h-ai/api-contract'
import { core } from '@h-ai/core'
import { iam } from '@h-ai/iam'
import { serv, ServConfigSchema } from '@h-ai/serv'
const contract = apiContract.create({ iam: apiContract.iam })
const procedures = { iam: serv.createIamProcedures({ iam }) }
declare const validation: { success: true, data: ReturnType<typeof ServConfigSchema.parse> }
${skillExample('serv', 'nativeTokenTransport:')}`)
  examples.set('skill-mobile.ts', skillExample('capacitor', 'function initApi('))
  examples.set('skill-push.ts', skillExample('capacitor', 'function setupPush('))
  examples.set('skill-assertions.ts', `declare const input: string, invalidInput: string
declare const service: { create(input: string): Promise<import('@h-ai/core').HaiResult<{ id: string }>> }
${skillExample('app-tests', 'service.create(invalidInput)')}`)
  examples.set('skill-vector-search.ts', `declare const embedding: number[], embedding2: number[], queryVector: number[], newEmbedding: number[]
${skillExample('vecdb', 'vecdb.vector.search(\'docs\'')}`)
  examples.set('skill-accounts.ts', skillExample('app-tests', 'function checkLoginAccounts(', 'validation'))
  examples.set('skill-store.ts', `declare const dbStep: { name: string, start(): Promise<void>, close(): Promise<void> }
declare const vectorStep: typeof dbStep
${skillExample('app-create', 'function createAiRuntime(', 'development')}`)
  const vectorGuide = readFileSync(new URL('../templates/skills/hai-vecdb/reference.md', import.meta.url), 'utf8')
  const item = vectorGuide.match(/^\|\s*`search`\s*\|.*?HaiResult<(\w+)\[\]>/m)?.[1]
  expect(item).toBeDefined()
  examples.set('skill-vector-signature.ts', `import { type ${item}, vecdb } from '@h-ai/vecdb'
import type { HaiResult } from '@h-ai/core'
declare const actual: Awaited<ReturnType<typeof vecdb.vector.search>>
const documented: HaiResult<${item}[]> = actual
const reverse: typeof actual = documented`)
  examples.set('vitest.config.ts', skillExample('module-create', 'from \'../vitest.base'))

  const errors = typecheckVirtualFiles(examples, { allowImportingTsExtensions: true })
  expect(ts.formatDiagnosticsWithColorAndContext(errors, {
    getCanonicalFileName: name => name,
    getCurrentDirectory: () => process.cwd(),
    getNewLine: () => '\n',
  })).toBe('')
}, 30000)
