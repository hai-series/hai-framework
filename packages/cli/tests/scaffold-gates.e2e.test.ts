/**
 * 真实样板门禁 E2E。
 *
 * 默认跳过，避免常规单测安装依赖与启动浏览器过慢。
 * 显式运行：pnpm --filter @h-ai/cli test:scaffold-gates
 */

import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { access, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { core } from '@h-ai/core'
import ts from 'typescript'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'
import { checkSkillContracts } from '../../../scripts/check-skill-contracts.mjs'
import { createProject } from '../src/commands/cli-create.js'
import { buildTemplateContext, generateFromTemplates } from '../src/commands/cli-template-engine.js'
import { DeployTestCommandError, runDeployTestCommand, runPnpmTestCommand } from './helpers/deploy-test-command.js'
import { installScenarios } from './helpers/scaffold-scenarios.js'
import { runDefaultDev } from './helpers/startup-baseline.mjs'

const runScaffoldGates = process.env.HAI_CLI_RUN_SCAFFOLD_GATES === '1'
const cliBin = path.resolve(process.cwd(), 'dist/index.js')
const tempRoots = new Set<string>()
const localPackageSpecifiers = parseLocalPackageSpecifiers(process.env.HAI_CLI_PACKAGE_SPECIFIERS)
let notificationUrl = ''
let closeNotifications: (() => Promise<void>) | undefined
const harnessNodeEnv = process.env.NODE_ENV

interface ScaffoldGateCase {
  title: string
  projectName: string
  createArgs: string[]
  expectedFiles: string[]
}

interface GateEnvOptions {
  baseUrl?: string
  serviceBaseUrl?: string
  frontendUrls?: Record<string, string>
  expectedBuildCommit?: string
}

const scaffoldGateCases: readonly ScaffoldGateCase[] = [
  {
    title: 'api-feedback',
    projectName: 'sample-api-feedback',
    createArgs: [
      '--type',
      'api',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: [
      'apps/sample-api-feedback-serv/config/_feedback.yml',
      'apps/sample-api-feedback-serv/config/_iam.yml',
      'apps/sample-api-feedback-serv/config/_serv.yml',
      'e2e/api-serv.spec.ts',
    ],
  },
  {
    title: 'fullstack-feedback',
    projectName: 'sample-fullstack-feedback',
    createArgs: [
      '--type',
      'fullstack',
      '--frontends',
      'web',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: ['packages/sample-fullstack-feedback-shared/src/lib/pages/feedback.svelte', 'packages/sample-fullstack-feedback-serv/config/_feedback.yml'],
  },
  {
    title: 'admin',
    projectName: 'sample-admin',
    createArgs: [
      '--type',
      'admin',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: ['e2e/app.spec.ts', 'src/routes/api/auth/login/+server.ts'],
  },
  {
    title: 'website',
    projectName: 'sample-website',
    createArgs: [
      '--type',
      'website',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: ['e2e/app.spec.ts'],
  },
  {
    title: 'h5',
    projectName: 'sample-h5',
    createArgs: [
      '--type',
      'h5',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: ['e2e/app.spec.ts'],
  },
  {
    title: 'mobile-app',
    projectName: 'sample-mobile',
    createArgs: [
      '--type',
      'mobile-app',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: ['e2e/app.spec.ts', 'src/App.svelte'],
  },
  {
    title: 'fullstack',
    projectName: 'sample-fullstack',
    createArgs: [
      '--type',
      'fullstack',
      '--frontends',
      'web,app,miniapp,desktop',
      '--defaults',
      '--no-install',
      '--no-git',
      '--package-manager',
      'pnpm',
    ],
    expectedFiles: ['e2e/fullstack.spec.ts', 'packages/sample-fullstack-serv/package.json'],
  },
] as const

beforeAll(async () => {
  if (!runScaffoldGates)
    return
  // 默认 dev 继承真实环境，不能携带 Vitest 自动设置的 NODE_ENV=test。
  delete process.env.NODE_ENV
  const notificationPort = await getFreePort()
  notificationUrl = `http://127.0.0.1:${notificationPort}`
  const fixture = spawn(process.execPath, [
    path.resolve(process.cwd(), '../../apps/admin-console/e2e/notification-fixture.mjs'),
  ], {
    env: {
      ...process.env,
      IAM_NOTIFICATION_PORT: String(notificationPort),
    },
    windowsHide: true,
    stdio: 'ignore',
  })
  closeNotifications = async () => {
    if (fixture.exitCode !== null)
      return
    await new Promise<void>((resolve) => {
      fixture.once('exit', () => resolve())
      fixture.kill()
    })
  }
  for (let attempt = 0; attempt < 120; attempt++) {
    if (fixture.exitCode !== null)
      throw new Error('Notification fixture exited before ready')
    if ((await fetch(notificationUrl).catch(() => null))?.ok)
      return
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('Notification fixture did not become ready')
}, 60_000)

afterAll(async () => {
  await closeNotifications?.()
  // 只收尾未完成场景；Windows 不同时递归删除多个大型 node_modules，避免磁盘争用。
  for (const root of tempRoots)
    await removeTempRoot(root)
  if (harnessNodeEnv !== undefined)
    process.env.NODE_ENV = harnessNodeEnv
}, 300_000)

describe.skipIf(!runScaffoldGates)('generated scaffold quality gates', () => {
  it.each(['api', 'fullstack', 'h5'] as const)('%s optional AI and IAM template gates compile the host bindings', async (appType) => {
    const root = await createTempRoot()
    const name = `sample-${appType}-ai-bindings`
    const projectPath = path.join(root, name)
    await generateFromTemplates(projectPath, buildTemplateContext({
      name,
      appType,
      features: ['ai', 'iam'],
      frontends: ['web'],
      packageManager: 'pnpm',
      deploy: false,
    }))
    await replaceHaiPackageSpecifiers(projectPath)
    await addLocalHaiOverrides(projectPath)
    await removeReplacedHaiCatalogEntries(projectPath)
    await runPnpm(projectPath, ['install', '--prefer-offline'])
    await runPnpm(projectPath, ['typecheck'])
    await runPnpm(projectPath, ['lint'])
  })

  it('static website gates pass local package install, quality checks and Pages browser flow', async () => {
    expect(Object.keys(localPackageSpecifiers).length, 'Static acceptance must use the current local tarballs').toBeGreaterThan(0)
    const root = await createTempRoot()
    const projectPath = path.join(root, 'sample-static-website')
    const basePath = '/scaffold-static'
    const baseUrl = `${await allocateBaseUrl()}${basePath}/`
    // 实际 create 默认只安装网站所需依赖，完整注释配置不能妨碍静态发布。
    await createProject({
      name: 'sample-static-website',
      appType: 'website',
      defaults: true,
      install: false,
      git: false,
      packageManager: 'pnpm',
      cwd: root,
    })
    await runNode([
      cliBin,
      'generate',
      'page',
      'pricing',
      '--cwd',
      projectPath,
    ])
    // 模块接入参考必须随实际生成工程交付，且不经过模板插值改写。
    for (const file of [
      'hai-ui/charts.md',
      'hai-ui/reference.md',
      'hai-ui/tool-workspaces.md',
      'hai-ai/acp.md',
      'hai-tools/server-guide.md',
      'hai-scheduler/reference.md',
    ]) {
      expect(await readFile(path.join(projectPath, '.agents/skills', file), 'utf8'))
        .toBe(await readFile(path.resolve(process.cwd(), 'templates/skills', file), 'utf8'))
    }
    await replaceHaiPackageSpecifiers(projectPath)
    await addLocalHaiOverrides(projectPath)
    await removeReplacedHaiCatalogEntries(projectPath)
    const manifest = JSON.parse(await readFile(path.join(projectPath, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
    for (const name of ['reldb', 'cache', 'iam', 'feedback'])
      expect(manifest.dependencies).not.toHaveProperty(`@h-ai/${name}`)
    expect(manifest.dependencies).toHaveProperty('@h-ai/core')
    expect(manifest.dependencies).toHaveProperty('@h-ai/ui')
    // 使用真实生成工程、真实安装和完整配置检查，不以模板字符串断言替代。
    await runPnpm(projectPath, ['install', '--prefer-offline'])
    await runPnpm(projectPath, ['typecheck'])
    await runPnpm(projectPath, ['lint'])
    await runDefaultDev(projectPath, {
      evidence: path.join(projectPath, 'test-results/default-dev'),
    })
    const sentinel = 'static-private-env-must-not-be-published-1793205000'
    appendFileSync(path.join(projectPath, '.env.local'), `\nPUBLIC_BUILD_ISOLATION_PROBE='${sentinel}'\nHAI_PRIVATE_TOKEN='${sentinel}'\n`)
    await writeFile(path.join(projectPath, 'static/public-probe.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><title>Public static asset</title></svg>\n')
    await runPnpmTestCommand(['build'], {
      cwd: projectPath,
      env: {
        ...buildChildEnv(),
        HAI_BUILD_STATIC: '1',
        PUBLIC_BASE_PATH: basePath,
      },
      timeoutMs: 900_000,
    })
    const output = path.join(projectPath, 'build')
    for (const file of [
      'index.html',
      'about/index.html',
      'services/index.html',
      'pricing/index.html',
      'contact/index.html',
      '.nojekyll',
      'favicon.png',
      'public-probe.svg',
    ])
      expect(await fileExists(path.join(output, file)), `Static output missing ${file}`).toBe(true)
    for (const file of ['api', 'index.js', 'handler.js'])
      expect(await fileExists(path.join(output, file)), `Static output contains a dynamic entry: ${file}`).toBe(false)
    let checked = 0
    for (const file of readdirSync(output, { recursive: true })) {
      if (/\.(?:js|json|html|css|map)$/.test(String(file))) {
        checked++
        expect(readFileSync(path.join(output, String(file)), 'utf8'), `Static output leaked .env.local: ${String(file)}`).not.toContain(sentinel)
      }
    }
    expect(checked).toBeGreaterThan(0)
    // 本场景验收静态托管产物及 404/深链规则；真实默认 dev 由共享启动基线独立验收。
    // 隔离副本不携带源工程 build，托管前须用公开 build 命令重新生成本轮静态产物。
    await writeFile(path.join(projectPath, 'scripts/static-gate-server.mjs'), `import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'

const root = path.resolve('build')
const base = ${jsStringLiteral(basePath)}
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
}
const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
  if (!pathname.startsWith(\`\${base}/\`))
    return response.writeHead(404).end()
  let file = path.resolve(root, \`.\${pathname.slice(base.length)}\`)
  if (file !== root && !file.startsWith(root + path.sep))
    return response.writeHead(403).end()
  try {
    if ((await stat(file)).isDirectory())
      file = path.join(file, 'index.html')
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(await readFile(file))
  }
  catch { response.writeHead(404).end() }
})
server.listen(${Number(new URL(baseUrl).port)}, '127.0.0.1')
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
`)
    await writeFile(path.join(projectPath, 'playwright.static.config.ts'), `import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: 'static-website.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 45000,
  use: {
    baseURL: ${jsStringLiteral(baseUrl)},
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // 静态托管夹具验证部署文件；它不替代工程的默认开发或 Node 启动入口。
  webServer: {
    command: 'node scripts/static-gate-server.mjs',
    url: ${jsStringLiteral(baseUrl)},
    reuseExistingServer: false,
    timeout: 180000,
  },
})
`)
    const titles = await Promise.all(['zh-CN', 'en-US', 'ja-JP'].map(async (locale) => {
      const messages = JSON.parse(await readFile(path.join(projectPath, 'messages', `${locale}.json`), 'utf8'))
      expect(messages.app_title).toEqual(expect.any(String))
      return messages.app_title
    }))
    await writeFile(path.join(projectPath, 'e2e/static-website.spec.ts'), `import { expect, test } from '@playwright/test'

test('static hosting artifacts: Pages deep links, assets and honest contact feedback', async ({ page, request }, testInfo) => {
  const errors: string[] = []
  const failed: string[] = []
  const posts: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400)
      failed.push(response.url())
  })
  page.on('request', (request) => {
    if (request.method() === 'POST')
      posts.push(request.url())
  })
  for (const route of ['', 'about/', 'services/', 'pricing/', 'contact/']) {
    const response = await page.goto(\`${jsTemplateFragment(baseUrl)}\${route}\`)
    expect(response?.status()).toBe(200)
    await expect(page.locator('header')).toBeVisible()
    await expect(page.locator('main')).toBeVisible()
    await expect(page.locator('footer')).toBeVisible()
    expect((await page.reload())?.status()).toBe(200)
    await expect(page).toHaveURL(\`${jsTemplateFragment(baseUrl)}\${route}\`)
    if (route === 'pricing/') {
      const heading = page.locator('[data-page="Pricing"]').getByRole('heading', { level: 1 })
      await expect(heading).toBeVisible()
      expect(${JSON.stringify(titles)}).toContain(await heading.innerText())
    }
  }
  const home = await (await request.get(${jsStringLiteral(baseUrl)})).text()
  const assets = [
    ...home.matchAll(/["']([^"']+\\.(?:js|css|png))["']/g),
  ].map(match => match[1])
  expect(assets.some(value => value.endsWith('.js'))).toBe(true)
  expect(assets.some(value => value.endsWith('.css'))).toBe(true)
  for (const asset of assets) {
    const resolved = new URL(asset, ${jsStringLiteral(baseUrl)})
    expect(resolved.origin).toBe(new URL(${jsStringLiteral(baseUrl)}).origin)
    expect(resolved.pathname.startsWith(${jsStringLiteral(`${basePath}/`)})).toBe(true)
    expect((await request.get(resolved.href)).status(), asset).toBe(200)
  }
  expect(await (await request.get(${jsStringLiteral(`${baseUrl}public-probe.svg`)})).text()).toContain('Public static asset')
  for (const route of ['api/health', 'api/not-present', 'not-a-page/'])
    expect((await request.get(\`${jsTemplateFragment(baseUrl)}\${route}\`)).status()).toBe(404)
  await expect(page.getByTestId('contact-unavailable')).toBeVisible()
  await expect(page.locator('form')).toHaveCount(0)
  await page.goto(${jsStringLiteral(baseUrl)})
  await page.getByTestId('contact-cta').click()
  await expect(page.getByTestId('contact-unavailable')).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('static-website-contact-warning.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({
    path: testInfo.outputPath('static-website-mobile.png'),
    fullPage: true,
  })
  expect(posts).toEqual([])
  expect(errors).toEqual([])
  expect(failed).toEqual([])
})
`)
    await runPnpm(projectPath, ['test:e2e', '--config', 'playwright.static.config.ts'], { baseUrl })
    await removeTempRoot(root)
  }, 1_800_000)

  for (const scenario of scaffoldGateCases) {
    it(`${scenario.title} scaffold passes install, typecheck, lint, build, unit and e2e`, async () => {
      const root = await createTempRoot()
      const projectPath = path.join(root, scenario.projectName)
      const baseUrl = await allocateBaseUrl()
      const envOptions: GateEnvOptions = { baseUrl }

      if (scenario.title.startsWith('fullstack')) {
        envOptions.serviceBaseUrl = 'http://127.0.0.1:3000'
        envOptions.frontendUrls = { app: await allocateBaseUrl(), desktop: await allocateBaseUrl() }
      }

      await runNode([
        cliBin,
        '--cwd',
        root,
        'create',
        scenario.projectName,
        ...scenario.createArgs,
      ])
      // 从交付目录解析引用，防止链接只在未裁剪的模板树中有效。
      const guidance = [
        'README.md',
        'AGENTS.md',
        'CLAUDE.md',
        '.github/copilot-instructions.md',
        'opencode.json',
      ].map(file => path.join(projectPath, file))
      const { failures } = await checkSkillContracts(projectPath, [
        path.join(projectPath, '.agents/skills'),
      ], guidance)
      expect(failures).toEqual([])
      if (scenario.title === 'website') {
        await runNode([
          cliBin,
          '--cwd',
          projectPath,
          'add',
          'payment',
          '--no-install',
        ])
        const manifest = JSON.parse(await readFile(path.join(projectPath, 'package.json'), 'utf8'))
        const workspace = parse(await readFile(path.join(projectPath, 'pnpm-workspace.yaml'), 'utf8'))
        for (const name of ['@h-ai/payment', '@h-ai/reldb']) {
          expect(manifest.dependencies[name]).toBe('catalog:')
          expect(workspace.catalog[name]).toBeTruthy()
        }
      }
      if (scenario.title === 'mobile-app' || scenario.title === 'fullstack') {
        const appRoot = scenario.title === 'mobile-app'
          ? projectPath
          : path.join(projectPath, `apps/${scenario.projectName}-app`)
        const manifest = JSON.parse(await readFile(path.join(appRoot, 'package.json'), 'utf8'))
        expect(manifest.scripts.clean).not.toMatch(/(?:^|\s)(android|ios)(?:\s|$)/)
        const ignored = (await readFile(path.join(projectPath, '.gitignore'), 'utf8')).split('\n')
        expect(ignored).not.toContain('android')
        expect(ignored).not.toContain('ios')
      }
      await replaceHaiPackageSpecifiers(projectPath)
      await addLocalHaiOverrides(projectPath)
      await removeReplacedHaiCatalogEntries(projectPath)
      let closeService: (() => Promise<void>) | undefined
      try {
        if (scenario.title === 'mobile-app')
          closeService = await startNativeApiService(root, 'http://127.0.0.1:3000')
        await runQualityGates(projectPath, scenario)
        await installScenarios(projectPath, scenario)
        if (scenario.title.startsWith('fullstack') || scenario.title === 'mobile-app') {
          const pageRoot = scenario.title.startsWith('fullstack')
            ? `packages/${scenario.projectName}-shared/src/lib/pages`
            : 'src/lib/pages'
          // 生成后只新增页面文件，禁止修改路由器或菜单，验证页面目录自动发现。
          await writeFile(path.join(projectPath, pageRoot, 'auto-discovered.svelte'), '<section data-testid=\'route-probe\'>Scaffold discovered page</section>\n')
          const discovery = await readFile(path.resolve(process.cwd(), 'tests/fixtures/hash-discovery.ts'), 'utf8')
          await writeFile(path.join(projectPath, 'e2e/hash-discovery.spec.ts'), discovery.replaceAll('SCAFFOLD_HASH_APP_TYPE', scenario.title.startsWith('fullstack')
            ? 'fullstack'
            : scenario.title))
        }
        if (scenario.title === 'admin' || scenario.title.startsWith('fullstack')) {
        // 验证实际安装的 tarball 公共类型与运行行为，不能只靠框架源码别名。
          if (scenario.title === 'admin') {
          // 通用能力夹具自己声明额外测试依赖，不能要求模板预装其未使用的业务模块。
            const manifestPath = path.join(projectPath, 'package.json')
            const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { devDependencies: Record<string, string> }
            for (const name of ['audit', 'storage']) {
              const specifier = localPackageSpecifiers[`@h-ai/${name}`]
              if (!specifier)
                throw new Error(`Missing local fixture dependency: @h-ai/${name}`)
              manifest.devDependencies[`@h-ai/${name}`] = specifier
            }
            await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
          }
          const moduleRoot = scenario.title.startsWith('fullstack')
            ? `packages/${scenario.projectName}-serv`
            : '.'
          const testsRoot = path.join(projectPath, moduleRoot, 'tests')
          const fixtures = path.resolve(process.cwd(), 'tests/fixtures')
          await writeFile(path.join(testsRoot, 'public-capabilities.test.ts'), await readFile(path.join(fixtures, 'public-capabilities.ts')))
          const include = [`${moduleRoot}/tests/public-capabilities.test.ts`]
          if (scenario.title.startsWith('fullstack')) {
            await writeFile(path.join(testsRoot, 'public-client-ip.test.ts'), await readFile(path.join(fixtures, 'public-client-ip.ts')))
            include.push(`${moduleRoot}/tests/public-client-ip.test.ts`)
          }
          await writeFile(path.join(projectPath, 'tsconfig.capabilities.json'), `${JSON.stringify({
            extends: `./${moduleRoot}/tsconfig.json`,
            compilerOptions: {
              types: ['node'],
              noEmit: true,
            },
            include,
            exclude: ['node_modules'],
          }, null, 2)}\n`)
        }
        if (scenario.title === 'admin') {
        // 用生成应用的真实 SvelteKit Handle 验证独立策略生效；规则只限制专用夹具路径。
          const policies = {
            rules: [
              {
                id: 'scaffold-private-probe',
                paths: ['/api/public/request-denied', '/yyy/api/public/request-denied'],
                denyIps: ['0.0.0.0/0', '::/0'],
                encryption: 'disabled',
              },
              {
                id: 'scaffold-plain',
                paths: [
                  '/api/public/request-open',
                  '/yyy/api/public/request-open',
                  '/api/prefix-probe',
                  '/yyy/api/prefix-probe',
                ],
                encryption: 'disabled',
              },
              {
                id: 'scaffold-encrypted',
                paths: ['/api/public/request-required', '/yyy/api/public/request-required'],
                encryption: 'required',
              },
            ],
          }
          await mkdir(path.join(projectPath, 'config/security'), { recursive: true })
          await writeFile(path.join(projectPath, 'config/security/request-access.yml'), stringify(policies))
          const kitConfig = path.join(projectPath, 'config/_kit.yml')
          const settings = parse(await readFile(kitConfig, 'utf8'))
          await writeFile(kitConfig, stringify({
            ...settings,
            http: {
              ...settings.http,
              access: { file: './config/security/request-access.yml' },
            },
            transport: {
              excludePaths: ['/api/public/request-open', '/api/public/request-denied', '/api/prefix-probe'],
            },
          }))
          // 场景显式启用策略和传输；公共 dotenv 的 false 同样必须按正常优先级同步，不能只改 YAML。
          await setPublicSceneConfig(projectPath, {
            HAI_KIT_HTTP_ACCESS: { file: './config/security/request-access.yml' },
            HAI_KIT_TRANSPORT: {
              excludePaths: ['/api/public/request-open', '/api/public/request-denied', '/api/prefix-probe'],
            },
          })
          // 本夹具额外启用传输加密，须等待浏览器安装协议再发唯一业务请求；默认模板可能关闭该能力。
          const authSmokeFile = path.join(projectPath, 'e2e/app.spec.ts')
          const authSmoke = await readFile(authSmokeFile, 'utf8')
          const meAssertion = '  expect(await page.evaluate(async url => (await fetch(url)).status, new URL(\'./api/auth/me\', test.info().project.use.baseURL).href)).toBe(200)'
          if (!authSmoke.includes(meAssertion))
            throw new Error('Encrypted fixture could not locate the authentication reload check')
          await writeFile(authSmokeFile, authSmoke.replace(meAssertion, `  await page.waitForFunction(() => Reflect.get(globalThis, '__haiKitTransportFetchInstalled') === true)\n${meAssertion}`))
          for (const name of ['request-open', 'request-denied', 'request-required']) {
            const route = path.join(projectPath, 'src/routes/api/public', name)
            await mkdir(route, { recursive: true })
            await writeFile(path.join(route, '+server.ts'), `import type { RequestHandler } from './$types'

export const GET: RequestHandler = ({ getClientAddress }) => Response.json({
  ip: getClientAddress(),
})
`)
          }
          await writeFile(path.join(projectPath, 'e2e/request-policy.spec.ts'), `import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'

test('generated SvelteKit applies file policies, trusted socket identity and path encryption', async ({ page, request }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL
  if (!baseURL)
    throw new Error('The generated-project policy gate requires baseURL')
  const open = await request.get('./api/public/request-open', {
    headers: { 'x-forwarded-for': '203.0.113.9' },
  })
  expect(open.status()).toBe(200)
  expect(await open.json()).toMatchObject({
    ip: expect.stringMatching(/^(127\\.0\\.0\\.1|::1)$/),
  })
  const denied = await request.get('./api/public/request-denied', {
    headers: { 'x-request-id': 'scaffold-policy-probe' },
  })
  expect(denied.status()).toBe(403)
  expect(denied.headers()['x-request-id']).toBe('scaffold-policy-probe')
  expect(denied.headers()['x-trace-id']).toMatch(/^[a-f0-9]{32}$/)
  expect(await denied.json()).toMatchObject({
    success: false,
    error: { code: 'hai:common:104', traceId: denied.headers()['x-trace-id'] },
  })
  const requiredWithoutProtocol = await request.get('./api/public/request-required')
  expect(requiredWithoutProtocol.status()).toBe(400)
  const modeMismatch = await request.get('./api/public/request-open', {
    headers: { 'x-encrypted': 'true' },
  })
  expect(modeMismatch.status()).toBe(400)
  let encrypted = false
  const exchangePath = new URL('api/v1/_hai/key-exchange', baseURL).pathname
  const handshake = page.waitForResponse(response => new URL(response.url()).pathname === exchangePath
    && response.request().method() === 'POST' && response.status() === 200)
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith('/api/public/request-required'))
      encrypted = response.headers()['x-encrypted'] === 'true'
  })
  await page.goto('./auth/login')
  // AuthPanel 在挂载后才启用表单；等待真实交互就绪，父布局已同步安装浏览器传输。
  await expect(page.locator('form.login-form button[type=submit]')).toBeEnabled()
  const protectedReply = await page.evaluate(async (endpoint) => {
    const response = await fetch(endpoint)
    return { status: response.status, body: await response.json() }
  }, new URL('api/public/request-required', baseURL).href)
  expect((await handshake).status()).toBe(200)
  expect(protectedReply.status).toBe(200)
  expect(protectedReply.body).toMatchObject({
    ip: expect.stringMatching(/^(127\\.0\\.0\\.1|::1)$/),
  })
  expect(encrypted).toBe(true)
  const directory = process.env.HAI_AUTH_EVIDENCE_DIR || testInfo.outputDir
  await mkdir(directory, { recursive: true })
  const receiptName = new URL(baseURL).pathname === '/yyy/'
    ? 'request-encryption-kit-prefix.json'
    : 'request-encryption-kit.json'
  await writeFile(path.join(directory, receiptName), JSON.stringify({
    checkedAt: new Date().toISOString(),
    host: 'generated SvelteKit / Admin',
    baseURL,
    plain: {
      status: open.status(),
      body: await open.json(),
      encrypted: false,
    },
    denied: {
      status: denied.status(),
      body: await denied.json(),
    },
    requiredWithoutProtocol: {
      status: requiredWithoutProtocol.status(),
    },
    encryptedEnvelopeOnPlainEndpoint: {
      status: modeMismatch.status(),
      body: await modeMismatch.json(),
    },
    requiredWithProtocol: { ...protectedReply, encrypted },
  }, null, 2))
})
`)
          // 不只验证 create：增量生成的文件必须进入实际项目的编译、lint 与运行测试。
          for (const [type, name, output] of [
            ['page', 'review-page', 'src/routes'],
            ['component', 'ReviewCard', 'src/lib/components'],
            ['api', 'review-api', 'src/routes/api'],
            ['model', 'review-model', 'src/lib/models'],
            ['migration', 'review-records', 'src/lib/server/migrations'],
          ]) {
            await runNode([
              cliBin,
              '--cwd',
              projectPath,
              'generate',
              type,
              name,
              '--output',
              output,
            ])
          }
          const migrationDir = path.join(projectPath, 'src/lib/server/migrations')
          const migration = (await readdir(migrationDir)).find(name => name.endsWith('_review_records.ts'))!
          await writeFile(path.join(projectPath, 'tests/generated-migration.test.ts'), `import { reldb } from '@h-ai/reldb'
import { expect, it } from 'vitest'
import { down, up } from '../src/lib/server/migrations/${migration.replace(/\.ts$/, '')}'

it('generated migration executes up and down with HaiResult', async () => {
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  try {
    expect((await up()).success).toBe(true)
    expect((await reldb.sql.query('SELECT * FROM hai_app_review_records')).success).toBe(true)
    expect((await down()).success).toBe(true)
    expect((await reldb.sql.query('SELECT * FROM hai_app_review_records')).success).toBe(false)
  }
  finally {
    await reldb.close()
  }
})
`)
        }
        if (scenario.title === 'fullstack-feedback') {
          const servDirectory = path.join(projectPath, 'packages', `${scenario.projectName}-serv`)
          const policyFile = path.join(servDirectory, 'config/security/request-access.yml')
          await mkdir(path.dirname(policyFile), { recursive: true })
          await writeFile(policyFile, stringify({
            rules: [
              {
                id: 'external-plain',
                paths: ['/api/v1/policy-plain'],
                allowIps: ['127.0.0.1', '::1'],
                encryption: 'disabled',
              },
              {
                id: 'external-denied',
                paths: ['/api/v1/policy-denied'],
                denyIps: ['0.0.0.0/0', '::/0'],
                encryption: 'disabled',
              },
              {
                id: 'internal-encrypted',
                paths: ['/api/v1/policy-required'],
                encryption: 'required',
              },
            ],
          }))
          const configFile = path.join(servDirectory, 'config/_serv.yml')
          const settings = parse(await readFile(configFile, 'utf8'))
          await writeFile(configFile, stringify({
            ...settings,
            http: {
              ...settings.http,
              access: { file: './config/security/request-access.yml' },
            },
          }))
          await setPublicSceneConfig(projectPath, {
            HAI_SERV_HTTP_ACCESS: { file: './config/security/request-access.yml' },
          })
          const appFile = path.join(servDirectory, 'src/app-server.ts')
          const source = await readFile(appFile, 'utf8')
          await writeFile(appFile, injectRequestPolicyEndpoints(source))
          await writeFile(path.join(projectPath, 'e2e/request-policy.spec.ts'), await readFile(path.resolve(process.cwd(), 'tests/fixtures/request-encryption.ts'), 'utf8'))
          // 前后端与 core 展示版本故意不同；提交仅属于本轮临时生成工程。
          for (const [target, version] of [
            ['apps/sample-fullstack-feedback-web', '2.4.6-frontend'],
            ['packages/sample-fullstack-feedback-serv', '7.8.9-serv'],
          ]) {
            const manifestPath = path.join(projectPath, target, 'package.json')
            const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
            await writeFile(manifestPath, `${JSON.stringify({ ...manifest, version }, null, 2)}\n`)
          }
          await runDeployTestCommand('git', ['init', '--quiet'], { cwd: projectPath })
          await runDeployTestCommand('git', ['add', '--all'], { cwd: projectPath })
          await runDeployTestCommand('git', [
            '-c',
            'core.hooksPath=.git/empty-hooks',
            '-c',
            'user.name=Scaffold metadata',
            '-c',
            'user.email=scaffold@example.invalid',
            'commit',
            '--quiet',
            '-m',
            'metadata acceptance fixture',
          ], { cwd: projectPath })
          const committed = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: projectPath, encoding: 'utf8', windowsHide: true })
          if (committed.status !== 0 || !/^[a-f\d]{40,64}$/i.test(committed.stdout.trim()))
            throw new Error('The metadata fixture must have its own exact Git commit')
          envOptions.expectedBuildCommit = committed.stdout.trim()
        }
        await runScenarioGates(projectPath, envOptions, scenario)

        if (scenario.title === 'admin' || scenario.title === 'fullstack-feedback') {
          await runPrefixBrowserGates(projectPath, scenario.title === 'admin'
            ? 'sveltekit'
            : 'vite', envOptions)
        }

        if (scenario.title === 'mobile-app' || scenario.title === 'fullstack') {
          const appRoot = scenario.title === 'mobile-app'
            ? projectPath
            : path.join(projectPath, `apps/${scenario.projectName}-app`)
          for (const platform of ['android', 'ios']) {
            await mkdir(path.join(appRoot, platform), { recursive: true })
            await writeFile(path.join(appRoot, platform, 'native-source.txt'), 'Keep native project sources\n')
          }
          await runPnpm(appRoot, ['clean'], envOptions)
          for (const platform of ['android', 'ios'])
            expect(await readFile(path.join(appRoot, platform, 'native-source.txt'), 'utf8')).toBe('Keep native project sources\n')
        }

        if (scenario.title === 'fullstack' && process.env.HAI_CLI_NATIVE_BUILD === '1') {
          if (process.platform !== 'win32')
            throw new Error('This installer acceptance case requires a Windows runner')
          // 根版本故意不同于桌面子包，验证 CLI 与 Tauri 产物确实跟随应用根版本。
          const applicationManifest = path.join(projectPath, 'package.json')
          const metadata = JSON.parse(await readFile(applicationManifest, 'utf8'))
          await writeFile(applicationManifest, `${JSON.stringify({ ...metadata, version: '2.4.6' }, null, 2)}\n`)
          await runPnpm(projectPath, [
            'build',
            '--target',
            'desktop',
            '--platform',
            'windows',
            '--arch',
            'x64',
          ])
          const output = path.join(projectPath, '.hai/build/desktop/windows/release')
          const batch = path.join(output, (await readFile(path.join(output, 'latest'), 'utf8')).trim())
          const manifest = JSON.parse(await readFile(path.join(batch, 'manifest.json'), 'utf8')) as { files: Array<{ file: string }> }
          const installer = manifest.files.find(({ file }) => file.includes('_2.4.6_') && file.endsWith('-setup.exe'))
          expect(installer && await fileExists(path.join(batch, installer.file))).toBe(true)
        }

        for (const relativePath of scenario.expectedFiles) {
          expect(await fileExists(path.join(projectPath, relativePath))).toBe(true)
        }
        const loggingGuide = 'hai-app-create/logging.md'
        expect(await readFile(path.join(projectPath, '.agents/skills', loggingGuide), 'utf8'))
          .toBe(await readFile(path.resolve(process.cwd(), 'templates/skills', loggingGuide), 'utf8'))
        for (const resource of [
          'SKILL.md',
          'workflow.md',
          'templates.md',
          'changes.md',
          'handoff.md',
          'evaluation.md',
        ]) {
        // 从实际 CLI 构建生成，工作流入口及其按需范本必须完整且未被模板渲染改写。
          expect(await readFile(path.join(projectPath, '.agents/skills/hai-spec-implement', resource), 'utf8'))
            .toBe(await readFile(path.resolve(process.cwd(), 'templates/skills/hai-spec-implement', resource), 'utf8'))
        }
        if (scenario.title.startsWith('fullstack')) {
          for (const [skill, resource] of [
            ['hai-ui-design', 'patterns.md'],
            ['hai-ui-review', 'checklist.md'],
          ]) {
            expect(await readFile(path.join(projectPath, '.agents/skills', skill, resource), 'utf8'))
              .toBe(await readFile(path.resolve(process.cwd(), 'templates/skills', skill, resource), 'utf8'))
          }
        }
        if (scenario.title === 'api-feedback') {
        // API 样板验收实际接入的认证、通知、上传、反馈和加密，保留未接入模块的配置参考。
          const servicePath = path.join(projectPath, 'apps/sample-api-feedback-serv')
          const manifest: { dependencies?: Record<string, string> } = JSON.parse(await readFile(path.join(servicePath, 'package.json'), 'utf8'))
          for (const name of [
            'iam',
            'reach',
            'feedback',
            'crypto',
            'storage',
          ])
            expect(manifest.dependencies).toHaveProperty(`@h-ai/${name}`)
          for (const name of ['ai', 'vecdb', 'payment', 'datapipe'])
            expect(manifest.dependencies).not.toHaveProperty(`@h-ai/${name}`)
          expect(await fileExists(path.join(servicePath, 'config/_reach.yml'))).toBe(true)
        }
      // 每个成功场景立即释放磁盘资源，清理计入该场景的整体超时预算。
      }
      finally {
        try {
          await closeService?.()
        }
        finally {
          if (tempRoots.has(root))
            await removeTempRoot(root)
        }
      }
    }, 1_800_000)
  }
})

async function createTempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'hai-cli-scaffold-gates-'))
  tempRoots.add(root)
  return root
}

/** 仅删除本次门禁创建的临时根目录，禁止误删其他路径。 */
async function removeTempRoot(root: string): Promise<void> {
  const target = path.resolve(root)
  if (path.dirname(target) !== path.resolve(tmpdir()) || !path.basename(target).startsWith('hai-cli-scaffold-gates-'))
    throw new Error('Unexpected scaffold cleanup directory')
  await rm(target, {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 100,
  })
  tempRoots.delete(root)
}

/** 独立移动模板通过真实 API 示例服务验证；进程和数据只属于本次样板门禁。 */
async function startNativeApiService(root: string, baseUrl: string): Promise<() => Promise<void>> {
  await getFreePort(Number(new URL(baseUrl).port))
  const repo = path.resolve(process.cwd(), '../..')
  const source = path.join(repo, 'apps/api-service')
  await runPnpm(source, ['build'])
  const fixture = path.join(root, 'native-api')
  const service = path.join(fixture, 'apps/api-service')
  const launcher = 'packages/cli/templates/shared/run-node.mjs'
  await mkdir(service, { recursive: true })
  await mkdir(path.dirname(path.join(fixture, launcher)), { recursive: true })
  await cp(path.join(repo, launcher), path.join(fixture, launcher))
  for (const name of [
    'package.json',
    'config',
    'dist',
    '.env',
    '.env.test',
    '.env.local',
    '.env.test.local',
  ]) {
    const entry = path.join(source, name)
    if (name.endsWith('.local') && !existsSync(entry))
      continue
    await cp(entry, path.join(service, name), { recursive: true, dereference: true })
  }
  await symlink(path.join(source, 'node_modules'), path.join(service, 'node_modules'), 'junction')
  await validateNativeApiDataPaths(service)
  const controller = new AbortController()
  let serviceFailure: unknown
  const completion = runPnpmTestCommand(['start:test'], {
    cwd: service,
    signal: controller.signal,
  }).then(() => {
    serviceFailure = new Error('Native API fixture exited before cleanup')
  }, (error: unknown) => {
    serviceFailure = error
  })
  const close = async () => {
    controller.abort()
    await completion
    if (serviceFailure instanceof DeployTestCommandError && serviceFailure.localTermination === 'unknown') {
      tempRoots.delete(root)
      throw new Error(`Native API fixture termination unconfirmed; retained ${root}`, { cause: serviceFailure })
    }
    if (!(serviceFailure instanceof DeployTestCommandError && serviceFailure.localTermination === 'confirmed'))
      throw serviceFailure
  }
  try {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (serviceFailure)
        throw serviceFailure
      const response = await fetch(`${baseUrl}/health`).catch(() => null)
      if (response?.ok)
        return close
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    throw new Error('Native API fixture did not become ready')
  }
  catch (error) {
    await close()
    throw error
  }
}

/** 使用启动器的真实环境优先级，防止私有配置或进程覆盖把测试写入其他数据源。 */
async function validateNativeApiDataPaths(service: string): Promise<void> {
  const environment = core.config.loadEnvFiles({ mode: 'test', envDir: service })
  if (!environment.success)
    throw new Error('Native API fixture could not load its test environment')
  for (const [name, type, location] of [
    ['db', 'sqlite', 'database'],
    ['vecdb', 'lancedb', 'path'],
    ['storage', 'local', 'root'],
    ['cache', 'memory', undefined],
  ] as const) {
    const config = core.config.resolve({
      name,
      value: parse(await readFile(path.join(service, `config/_${name}.yml`), 'utf8')),
      environment: environment.data,
    })
    if (!config.success || typeof config.data !== 'object' || config.data === null || !('type' in config.data) || config.data.type !== type) {
      throw new Error(`Native API fixture requires the isolated ${type} ${name} provider`)
    }
    if (!location)
      continue
    const value: unknown = Reflect.get(config.data, location)
    if (name === 'db' && value === ':memory:')
      continue
    if (typeof value !== 'string' || path.isAbsolute(value) || /^[a-z][\w+.-]*:/i.test(value))
      throw new Error(`Native API fixture requires a relative ${name}.${location} path`)
    const relative = path.relative(service, path.resolve(service, value))
    const [parent] = relative.split(path.sep)
    if (!relative || path.isAbsolute(relative) || value.split(/[\\/]/u).includes('..') || parent?.toLowerCase() === 'node_modules')
      throw new Error(`Native API fixture requires ${name}.${location} to stay in its working directory`)
  }
}

async function allocateBaseUrl(): Promise<string> {
  const port = await getFreePort()
  return `http://127.0.0.1:${port}`
}

async function getFreePort(selectedPort = 0): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.once('error', reject)
    server.listen(selectedPort, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to resolve free port')))
        return
      }

      server.close((error) => {
        if (error) {
          reject(error)
          return
        }
        resolve(address.port)
      })
    })
  })
}

/** 场景只覆盖公共文件中已声明的 JSON 配置，不新增重复键或通过私有文件改变本轮功能。 */
async function setPublicSceneConfig(projectPath: string, values: Record<string, Record<string, unknown>>): Promise<void> {
  const file = path.join(projectPath, '.env')
  const source = await readFile(file, 'utf8')
  const lines = source.split(/\r?\n/)
  for (const [name, value] of Object.entries(values)) {
    const matches = lines.flatMap((line, index) => line.startsWith(`${name}=`)
      ? [index]
      : [])
    const encoded = JSON.stringify(value)
    if (matches.length !== 1 || !encoded || encoded.includes('\''))
      throw new Error(`The public scene must declare ${name} once and use a valid JSON object`)
    lines[matches[0]!] = `${name}='${encoded}'`
  }
  await writeFile(file, lines.join(source.includes('\r\n')
    ? '\r\n'
    : '\n'))
}

/** 动态地址作为 JS 字符串编码；单引号输出与生成工程的 lint 规则一致。 */
function jsStringLiteral(value: string): string {
  return `'${JSON.stringify(value).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, '\\\'')}'`
}

/** 地址嵌入模板字符串的文本段时，保留内容并阻止反引号或插值被当成代码。 */
function jsTemplateFragment(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r/g, '\\r').replace(/\n/g, '\\n')
}

/** 只在真实 App 的唯一中间件数组插入夹具，避免依赖源码单行/多行格式。 */
function injectRequestPolicyEndpoints(source: string): string {
  const file = ts.createSourceFile('app-server.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const arrays: ts.ArrayLiteralExpression[] = []
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'serv'
      && node.expression.name.text === 'createApp') {
      const options = node.arguments[0]
      if (options && ts.isObjectLiteralExpression(options)) {
        for (const property of options.properties) {
          if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
            && property.name.text === 'middlewares' && ts.isArrayLiteralExpression(property.initializer)) {
            arrays.push(property.initializer)
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  const [middlewareArray] = arrays
  if (arrays.length !== 1 || !middlewareArray)
    throw new Error('The actual Fullstack App must have exactly one middleware array for the external-endpoint fixture')
  const opening = middlewareArray.getStart(file)
  if (source[opening] !== '[')
    throw new Error('The actual Fullstack middleware array opening is invalid')
  const endpoints = `
      {
        path: '/api/v1/policy-plain',
        middleware: async c => c.json({ kind: 'plain-external' }),
      },
      {
        path: '/api/v1/policy-denied',
        middleware: async c => c.json({ kind: 'must-not-run' }),
      },
      {
        path: '/api/v1/policy-required',
        middleware: async c => c.json({ kind: 'encrypted-internal' }),
      },`
  return source.slice(0, opening + 1) + endpoints + source.slice(opening + 1)
}

/** 复用本轮安装与构建，额外验收真实生成工程的目录挂载和认证边界。 */
async function runPrefixBrowserGates(projectPath: string, kind: 'sveltekit' | 'vite', envOptions: GateEnvOptions): Promise<void> {
  const fixtures = path.resolve(process.cwd(), 'tests/fixtures')
  const spec = (await readFile(path.join(fixtures, 'prefix-browser.ts'), 'utf8')).replace('SCAFFOLD_KIND', kind)
  await writeFile(path.join(projectPath, 'e2e/prefix-browser.spec.ts'), spec)
  const proxyUrl = kind === 'vite'
    ? await allocateBaseUrl()
    : undefined
  const rootUrl = envOptions.baseUrl!
  const prefixUrl = `${proxyUrl ?? rootUrl}/yyy/`
  if (kind === 'sveltekit') {
    const vite = path.join(projectPath, 'vite.config.ts')
    const source = await readFile(vite, 'utf8')
    if (!source.includes('resolvePublicBasePath()'))
      throw new Error('The SvelteKit configuration must declare its actual base path')
    await writeFile(vite, source.replaceAll('resolvePublicBasePath()', 'resolvePublicBasePath(\'/yyy\')'))
    const route = path.join(projectPath, 'src/routes/api/prefix-probe')
    await mkdir(route, { recursive: true })
    await writeFile(path.join(route, '+server.ts'), `/** 专用于验证全局认证守卫，处理器自身不重复实现认证。 */
export function GET() {
  return Response.json({
    success: true,
    data: { private: true },
  })
}
`)
  }
  else {
    await writeFile(path.join(projectPath, 'scripts/prefix-proxy.mjs'), await readFile(path.join(fixtures, 'prefix-proxy.mjs')))
    const testFile = path.join(projectPath, 'e2e/fullstack.spec.ts')
    const source = await readFile(testFile, 'utf8')
    const scoped = source.replace('const apiPrefix = \'/api/v1\'', 'const apiPrefix = \'/yyy/api/v1\'')
    if (source === scoped)
      throw new Error('Expected the Fullstack API prefix fixture')
    await writeFile(testFile, scoped)
  }
  const config = `import { defineConfig } from '@playwright/test'
import original from './playwright.scenarios.config'
import { testServer } from './scripts/test-server'

const servers = Array.isArray(original.webServer) ? original.webServer : [original.webServer!]
export default defineConfig({
  ...original,
  workers: 1,
  fullyParallel: false,
  testMatch: ${JSON.stringify(kind === 'vite'
    ? ['fullstack.spec.ts', 'prefix-browser.spec.ts']
    : ['prefix-browser.spec.ts', 'request-policy.spec.ts'])},
  use: { ...original.use, baseURL: ${JSON.stringify(prefixUrl)} },
  webServer: ${kind === 'sveltekit'
    ? `servers.map(server => {
      const readiness = new URL(server.url || ${JSON.stringify(rootUrl)})
      readiness.pathname = '/yyy/'
      return testServer({
        PUBLIC_BASE_PATH: '/yyy',
        HAI_KIT_TRANSPORT_KEYEXCHANGEPATH: '/yyy/api/v1/_hai/key-exchange',
      }, { ...server, url: readiness.href })
    })`
    : `[...servers.map(server => {
      if (server.name?.endsWith('-web')) return {
        ...server,
        command: ${JSON.stringify(`pnpm --filter ${path.basename(projectPath)}-web preview --mode test --host 127.0.0.1 --port ${new URL(rootUrl).port} --strictPort`)},
        url: ${JSON.stringify(rootUrl)},
      }
      if (server.name?.endsWith('-serv')) {
        return testServer({
          HAI_SERV_HTTP_APIPREFIX: '/yyy/api/v1',
          HAI_SERV_TRANSPORT_KEYEXCHANGEPATH: '/yyy/auth/key-exchange',
        }, server)
      }
      return server
    }), {
      command: 'node scripts/prefix-proxy.mjs',
      env: { PREFIX_WEB_URL: ${JSON.stringify(rootUrl)}, PREFIX_SERVICE_URL: ${JSON.stringify(envOptions.serviceBaseUrl)}, PREFIX_PROXY_URL: ${JSON.stringify(proxyUrl)} },
      url: ${JSON.stringify(`${proxyUrl}/yyy/health`)},
      reuseExistingServer: false,
    }]`},
})
`
  await writeFile(path.join(projectPath, 'playwright.prefix.config.ts'), config)
  // 测试夹具使用JSON编码安全嵌入地址；统一为项目风格后，再执行完整lint。
  await runPnpm(projectPath, [
    'exec',
    'eslint',
    'playwright.prefix.config.ts',
    '--fix',
  ], envOptions)
  await runPnpm(projectPath, ['lint'], envOptions)
  await runPnpm(projectPath, [
    'exec',
    'node',
    'scripts/run-e2e.mjs',
    '--config',
    'playwright.prefix.config.ts',
  ], {
    ...envOptions,
    baseUrl: prefixUrl,
    ...(kind === 'vite'
      ? {
          frontendUrls: { ...envOptions.frontendUrls, web: prefixUrl },
        }
      : {}),
  })
}

async function checkProjectTypes(projectPath: string): Promise<void> {
  await runPnpm(projectPath, ['typecheck'])
  if (existsSync(path.join(projectPath, 'tsconfig.capabilities.json'))) {
    await runPnpm(projectPath, [
      'exec',
      'tsc',
      '--noEmit',
      '-p',
      'tsconfig.capabilities.json',
    ])
  }
}

async function runQualityGates(projectPath: string, scenario: ScaffoldGateCase): Promise<void> {
  await runPnpm(projectPath, ['install', '--prefer-offline'])
  await checkProjectTypes(projectPath)
  await runPnpm(projectPath, ['lint'])
  // 独立构建隔离场景：私有 sentinel 属于本轮临时工程，实际 build 必须忽略该文件。
  const sentinel = 'hai-build-must-ignore-local-1792584600'
  const checksBuildIsolation = existsSync(path.join(projectPath, 'vite.config.ts'))
  if (checksBuildIsolation) {
    appendFileSync(path.join(projectPath, '.env.local'), `\nPUBLIC_BUILD_ISOLATION_PROBE='${sentinel}'\n`)
  }
  // 多端工程的 Vite 配置在子包中，根目录同样必须能执行用户拿到的构建命令。
  await runPnpm(projectPath, ['build'])
  if (checksBuildIsolation) {
    let checkedFiles = 0
    for (const output of ['build', 'dist', '.svelte-kit/output']) {
      const directory = path.join(projectPath, output)
      if (!existsSync(directory))
        continue
      for (const file of readdirSync(directory, { recursive: true })) {
        if (/\.(?:js|json|html|css|map)$/.test(String(file))) {
          checkedFiles++
          expect(readFileSync(path.join(directory, String(file)), 'utf8'), `Build leaked .env.local into ${output}/${String(file)}`).not.toContain(sentinel)
        }
      }
    }
    expect(checkedFiles, 'Build isolation requires actual generated output files').toBeGreaterThan(0)
  }
  await runPnpm(projectPath, ['test'])
  // 首先验证原样生成工程：实际 dev 和用户拿到的原生 Playwright 入口均不接收应用环境覆盖。
  const evidence = path.resolve(process.env.HAI_AUTH_EVIDENCE_DIR || '../../tmp/validation/module-review/scaffold-browser', scenario.title)
  await runDefaultDev(projectPath, {
    evidence: path.join(evidence, 'default-dev'),
  })
  await runPnpm(projectPath, ['test:e2e'])
}

async function runScenarioGates(projectPath: string, envOptions: GateEnvOptions, scenario: ScaffoldGateCase): Promise<void> {
  if (scenario.title === 'admin')
    await runPnpm(projectPath, ['install', '--no-frozen-lockfile', '--prefer-offline'])
  await checkProjectTypes(projectPath)
  // 深入功能场景仅安装到本次临时工程；不增加用户模板和 package scripts 的内容。
  await runPnpm(projectPath, [
    'exec',
    'eslint',
    'playwright.scenarios.config.ts',
    'e2e',
    'scripts/test-server.ts',
    '--fix',
  ])
  await runPnpm(projectPath, ['lint'])
  // 安装专项用例后只构建一次，两个 Playwright 分组分别启动同一份新产物。
  if (scenario.title.startsWith('fullstack'))
    await runPnpm(projectPath, ['build'])
  await runPnpm(projectPath, ['test'])
  await runPnpm(projectPath, [
    'exec',
    'node',
    'scripts/run-e2e.mjs',
    '--config',
    'playwright.scenarios.config.ts',
    ...(scenario.title.startsWith('fullstack')
      ? [
          '--next',
          '--e2e-group=session-close',
          '--config',
          'playwright.scenarios.config.ts',
        ]
      : []),
  ], envOptions)
}

async function runNode(args: string[]): Promise<void> {
  process.stdout.write(await runDeployTestCommand(process.execPath, args, {
    cwd: process.cwd(),
    env: buildChildEnv(),
  }))
}

/**
 * 运行生成工程的 pnpm 命令；浏览器证据写到工程外，临时工程仍由上层回收。
 * @param cwd - 本轮生成工程的绝对路径。
 * @param args - pnpm 子命令及独立参数。
 * @param envOptions - 本轮 loopback 服务与前端地址。
 * @returns 命令和隔离计数进程均完成后返回。
 * @throws 子命令执行或证据目录创建失败时抛错。
 * @example
 * ```ts
 * await runPnpm(projectPath, ['test:e2e'])
 * ```
 */
async function runPnpm(cwd: string, args: string[], envOptions: GateEnvOptions = {}): Promise<void> {
  const isBrowser = args[0] === 'test:e2e' || (args[0] === 'exec' && args[1] === 'node' && args[2] === 'scripts/run-e2e.mjs')
  const env = buildChildEnv(envOptions)
  if (isBrowser) {
    const parent = path.resolve(process.env.HAI_AUTH_EVIDENCE_DIR || path.join(process.cwd(), '../../tmp/validation/module-review/scaffold-browser'))
    mkdirSync(parent, { recursive: true })
    env.HAI_AUTH_EVIDENCE_DIR = mkdtempSync(path.join(parent, `${path.basename(cwd)}-`))
  }
  process.stdout.write(await runPnpmTestCommand(args, { cwd, env, timeoutMs: 900_000 }))
}

/** 只传测试客户端地址和报告位置，不提供 HAI_* 应用配置、PUBLIC_API_BASE 或替代密钥。 */
function buildChildEnv(envOptions: GateEnvOptions = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...(envOptions.baseUrl
      ? { BASE_URL: envOptions.baseUrl }
      : {}),
    ...(envOptions.serviceBaseUrl
      ? { SERVICE_BASE_URL: envOptions.serviceBaseUrl }
      : {}),
    ...Object.fromEntries(Object.entries(envOptions.frontendUrls ?? {}).map(([target, url]) => [`HAI_E2E_${target.toUpperCase()}_URL`, url])),
    ...(envOptions.expectedBuildCommit
      ? { E2E_BUILD_COMMIT: envOptions.expectedBuildCommit }
      : {}),
    ...(notificationUrl
      ? { IAM_NOTIFICATION_URL: notificationUrl }
      : {}),
    CI: '1',
  }
  // Vitest 自身的 NODE_ENV=test 不属于被验收应用的启动环境。
  delete env.NODE_ENV
  return env
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  }
  catch {
    return false
  }
}

/**
 * 将生成项目中的 Hai 依赖切换到当前工作区 tarball，确保门禁验证的是本地实现。
 */
async function replaceHaiPackageSpecifiers(directory: string): Promise<void> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await replaceHaiPackageSpecifiers(entryPath)
      continue
    }
    if (entry.name !== 'package.json')
      continue

    const manifest = JSON.parse(await readFile(entryPath, 'utf8')) as Record<string, unknown>
    let changed = false
    for (const sectionName of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      const section = manifest[sectionName]
      if (!section || typeof section !== 'object' || Array.isArray(section))
        continue

      const dependencies = section as Record<string, unknown>
      for (const [packageName, specifier] of Object.entries(localPackageSpecifiers)) {
        if (!(packageName in dependencies))
          continue
        dependencies[packageName] = specifier
        changed = true
      }
    }

    if (changed)
      await writeFile(entryPath, `${JSON.stringify(manifest, null, 2)}\n`)
  }
}

/** 强制传递依赖也使用本次工作区 tarball，避免混入 registry 中的旧版 @h-ai 包。 */
async function addLocalHaiOverrides(projectPath: string): Promise<void> {
  // pnpm 12 不再读取 package.json.pnpm，且必须保留模板已有的安全版本覆盖。
  const workspacePath = path.join(projectPath, 'pnpm-workspace.yaml')
  const workspace = parse(await readFile(workspacePath, 'utf8')) as Record<string, unknown>
  const overrides = JSON.parse(process.env.HAI_CLI_PACKAGE_OVERRIDES ?? '{}') as Record<string, string>
  workspace.overrides = {
    ...(workspace.overrides as Record<string, unknown> | undefined),
    ...overrides,
  }
  await writeFile(workspacePath, stringify(workspace))
}

/**
 * 本地依赖已改用 file: 后删除测试副本中对应 catalog 项，避免 unused-catalog lint 误报。
 */
async function removeReplacedHaiCatalogEntries(projectPath: string): Promise<void> {
  const workspacePath = path.join(projectPath, 'pnpm-workspace.yaml')
  const workspace: unknown = parse(await readFile(workspacePath, 'utf8'))
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace))
    throw new TypeError('Generated pnpm-workspace.yaml must contain an object')

  const catalog = (workspace as Record<string, unknown>).catalog
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog))
    return

  for (const packageName of Object.keys(localPackageSpecifiers))
    delete (catalog as Record<string, unknown>)[packageName]

  await writeFile(workspacePath, stringify(workspace))
}

function parseLocalPackageSpecifiers(raw: string | undefined): Readonly<Record<string, string>> {
  if (!raw)
    return {}

  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new TypeError('HAI_CLI_PACKAGE_SPECIFIERS must be a package-to-specifier object')

  const entries = Object.entries(parsed)
  if (entries.some(([packageName, specifier]) => !packageName.startsWith('@h-ai/') || typeof specifier !== 'string' || specifier.length === 0))
    throw new TypeError('HAI_CLI_PACKAGE_SPECIFIERS contains an invalid package specifier')

  return Object.fromEntries(entries) as Record<string, string>
}
