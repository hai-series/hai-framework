import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const catalog = JSON.parse(await readFile(path.join(root, 'packages/cli/src/commands/cli-config-catalog.json'), 'utf8'))
const byName = new Map(catalog.map(entry => [entry.name, entry]))

async function yamlFiles(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if ([
      'node_modules',
      '.svelte-kit',
      'dist',
      'build',
      'target',
    ].includes(entry.name)) {
      continue
    }
    const file = path.join(directory, entry.name)
    if (entry.isDirectory())
      files.push(...await yamlFiles(file))
    else if (/\.ya?ml(?:\.hbs)?$/.test(entry.name))
      files.push(file)
  }
  return files
}

describe('environment catalog', () => {
  it('根示例优先列细项，每项都有用途和约束且不含冗余父对象', async () => {
    const example = await readFile(path.join(root, '.env.example'), 'utf8')
    const names = [
      ...example.matchAll(/^# ([A-Z][A-Z0-9_]*)=/gm),
    ].map(match => match[1])
    expect(new Set(names).size).toBe(names.length)
    expect(names.every(name => byName.has(name))).toBe(true)
    expect(names).not.toContain('HAI_AI')
    expect(names).not.toContain('HAI_AI_LLM')
    expect(names).not.toContain('HAI_AI_LLM_MODELS_0')
    expect(names).toContain('HAI_AI_LLM_MODELS_0_PROTOCOL')
    expect(byName.has('VITE_HAI_E2E_KIT_TRANSPORT_MODE')).toBe(false)
    for (const entry of catalog) {
      expect(entry.description).toBeTruthy()
      expect(entry.constraint).toBeTruthy()
    }
    for (const [name, values] of [
      [
        'HAI_DB_TYPE',
        ['sqlite', 'postgresql', 'mysql'],
      ],
      [
        'HAI_CACHE_TYPE',
        ['memory', 'redis'],
      ],
      [
        'HAI_CORE_ENV',
        [
          'development',
          'production',
          'test',
          'staging',
        ],
      ],
      [
        'HAI_AI_LLM_PROTOCOL',
        ['chat', 'responses', 'anthropic'],
      ],
    ]) {
      for (const value of values)
        expect(byName.get(name)?.constraint).toContain(value)
    }
    expect(byName.get('HAI_CRYPTO_TRANSPORT')?.constraint).toContain('不接受 true')
    expect(byName.get('HAI_KIT_TRANSPORT_EXCLUDEPATHS_0')?.constraint).toContain('以 / 开头')
    expect(byName.get('HAI_SERV_HTTP_HEALTH_PATH')?.constraint).toContain('以 / 开头')
  })

  it('所有 apps 配置及 CLI 模板的显式 HAI 引用均能在总表定位', async () => {
    const files = [
      ...await yamlFiles(path.join(root, 'apps')),
      ...await yamlFiles(path.join(root, 'packages/cli/templates/apps')),
    ]
    const missing = []
    for (const file of files) {
      const content = await readFile(file, 'utf8')
      for (const match of content.matchAll(/\$\{(HAI_[A-Z0-9_]+)(?::[^}]*)?\}/g)) {
        const name = match[1].replace(/_\d+(?=_|$)/g, '_0')
        if (!byName.has(match[1]) && !byName.has(name))
          missing.push(`${path.relative(root, file)}: ${match[1]}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('本地模型服务的 Python 环境入口也有说明及约束', () => {
    for (const name of [
      'HAI_MODEL_API_KEY',
      'HAI_MODEL_REVISION',
      'HAI_MODELSCOPE_REVISION',
      'MODEL_PATH',
      'DEVICE',
      'COMPUTE_TYPE',
      'VLLM_USE_MODELSCOPE',
    ]) {
      expect(byName.get(name)?.description, name).toBeTruthy()
      expect(byName.get(name)?.constraint, name).toBeTruthy()
    }
    expect(byName.get('DEVICE')?.constraint).toContain('cuda')
    expect(byName.get('HAI_MODEL_API_KEY')?.value).toBe('')
  })

  it('可运行示例统一提供类型检查与自动修复入口', async () => {
    for (const app of await readdir(path.join(root, 'apps'))) {
      const manifest = JSON.parse(await readFile(path.join(root, 'apps', app, 'package.json'), 'utf8'))
      expect(manifest.scripts, app).toMatchObject({ check: 'pnpm typecheck' })
      for (const key of [
        'typecheck',
        'lint',
        'lint:fix',
        'build',
        'test',
        'test:watch',
      ])
        expect(manifest.scripts[key], `${app}: ${key}`).toBeTruthy()
      if (manifest.scripts['dev:test']) {
        for (const key of ['dev:test', 'dev:prod', 'compile'])
          expect(manifest.scripts[key], `${app}: ${key}`).toBeTruthy()
        expect(manifest.scripts.build).toBe('hai build')
        expect(manifest.scripts['build:prod']).toBeUndefined()
      }
    }
  })

  describe('configuration consumption', () => {
    it('does not generate settings rejected by the strict Core schema', () => {
      const names = catalog.filter(entry => entry.module === 'core').map(entry => entry.name)
      expect(names).toContain('HAI_CORE_LOGGING_LEVEL')
      expect(names.some(name => /^HAI_CORE_(?:DEBUG|ID(?:_|$)|FEATURES(?:_|$)|SUPPORTEDLOCALES(?:_|$))/.test(name))).toBe(false)
    })

    it('preserves the actual reldb operationLog comment through schema object spreads', () => {
      const description = byName.get('HAI_DB_OPERATIONLOG_MAXLENGTH')?.description
      expect(description).toContain('安全数量摘要')
      expect(description).toContain('0 表示省略摘要')
      expect(description).toContain('永不记录 SQL 原文或参数值')
    })

    it('documents independent host bootstrap secrets without adding them to module configuration', async () => {
      const adminExample = await readFile(path.join(root, 'apps/admin-console/.env.example'), 'utf8')
      const h5Example = await readFile(path.join(root, 'apps/h5-app/.env.example'), 'utf8')
      for (const name of ['HAI_AUDIT_ADMIN_PASSWORD', 'HAI_CONFIG_ADMIN_PASSWORD', 'HAI_BUSINESS_OPERATOR_PASSWORD']) {
        expect(byName.get(name)).toMatchObject({ module: 'runtime', value: '' })
        expect(adminExample).toContain(`${name}=''`)
        expect(h5Example).not.toContain(name)
      }
    })

    it('documents image arguments as Dockerfile inputs and preserves proxy mode boundaries', () => {
      for (const name of ['HAI_NODE_IMAGE', 'HAI_NGINX_IMAGE']) {
        const entry = byName.get(name)
        expect(entry?.module).toBe('runtime')
        expect(entry?.description).toContain('Dockerfile')
        expect(entry?.description).toContain('--image-source')
        expect(entry?.constraint).toContain('不是应用 .env 配置项')
      }
      expect(byName.get('HTTP_PROXY')?.constraint).toContain('镜像拉取仍取决于引擎代理')
      expect(byName.get('NO_PROXY')?.constraint).toContain('none 模式清空')
      expect(byName.get('ALL_PROXY')?.description).toContain('仅 inherit 模式原样传递')
    })
  })

  describe('mysql environment contract', () => {
    it('does not advertise unused timezone and preserves provider-specific acquisition bounds', () => {
      expect(byName.has('HAI_DB_MYSQL_TIMEZONE')).toBe(false)
      expect(byName.get('HAI_DB_POOL_ACQUIRETIMEOUT')?.constraint).toContain('PostgreSQL >=0')
      expect(byName.get('HAI_DB_POOL_ACQUIRETIMEOUT')?.constraint).toContain('MySQL 1–2147483647')
      expect(byName.get('HAI_DB_POOL_QUEUELIMIT')?.value).toBe('1000')
      expect(byName.get('HAI_DB_POOL_MIN')?.description).toContain('PostgreSQL')
      expect(byName.get('HAI_DB_POOL_IDLETIMEOUT')?.description).toContain('PostgreSQL')
    })

    it('documents strict TLS defaults and forbids hidden URL options', () => {
      expect(byName.get('HAI_DB_SSL_VERIFYIDENTITY')?.value).toBe('true')
      expect(byName.get('HAI_DB_SSL_REJECTUNAUTHORIZED')?.value).toBe('true')
      expect(byName.get('HAI_DB_SSL_KEY')?.description).toContain('PEM')
      expect(byName.get('HAI_DB_URL')?.description).toContain('query/fragment')
    })
  })
})
