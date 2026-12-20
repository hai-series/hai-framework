/** 实际 CLI 交付目录的引用闭包，不以模板源目录可达代替生成后可达。 */
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { marked } from 'marked'
import { afterEach, expect, it } from 'vitest'
import { generateProjectAiSupport, generateSkillFiles, resolveSkillNamesForPackages } from '../../packages/cli/src/commands/cli-skill-templates.ts'
import { checkSkillContracts } from '../check-skill-contracts.mjs'

const roots = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function createProject() {
  const root = await mkdtemp(path.join(tmpdir(), 'hai-skill-closure-'))
  roots.push(root)
  return root
}

async function expectClosedReferences(root) {
  const result = await checkSkillContracts(root, [
    path.join(root, '.agents/skills'),
  ], [
    'AGENTS.md',
    'CLAUDE.md',
    'opencode.json',
    '.github/copilot-instructions.md',
  ].map(file => path.join(root, file)))
  expect(result.skillCount).toBeGreaterThan(0)
  expect(result.failures).toEqual([])
}

it.each([
  'admin',
  'website',
  'h5',
  'api',
  'mobile-app',
  'fullstack',
])('%s 实际交付全部 skill 与工具入口的本地引用闭合', async (profile) => {
  const root = await createProject()
  await generateSkillFiles(root, [], profile, 'fixture')
  await expectClosedReferences(root)
}, 30_000)

const workflowSkills = resolveSkillNamesForPackages([])
// 从实际模块与已有指南交集推导预期，遗漏的映射也必须进入测试。
const templates = await readdir(new URL('../../packages/cli/templates/skills/', import.meta.url))
const packageCases = (await readdir(new URL('../../packages/', import.meta.url), { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(({ name }) => ({
    packageName: `@h-ai/${name}`,
    guide: name === 'tools-runner'
      ? 'hai-tools'
      : `hai-${name}`,
  }))
  .filter(({ guide }) => templates.includes(guide))

it.each([
  { packageName: '无模块' },
  ...packageCases,
])('通用项目按 $packageName 补齐 skill 后引用闭合', async ({ packageName, guide }) => {
  const root = await createProject()
  const skills = guide
    ? resolveSkillNamesForPackages([packageName])
    : workflowSkills
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'generic-fixture', private: true }))
  await generateProjectAiSupport(root, skills, { overwriteSkills: false, overwriteBridgeFiles: false })
  if (guide)
    expect(await readdir(path.join(root, '.agents/skills'))).toContain(guide)
  await expectClosedReferences(root)
}, 30_000)

it('生成后的初始化、TDD、角色凭据和 AI 存储导航指向相应工作流章节', async () => {
  const root = await createProject()
  await generateSkillFiles(root, [], 'fullstack', 'fixture')
  const skills = path.join(root, '.agents/skills')
  async function expectRoute(source, intent, target) {
    const file = path.join(skills, source)
    const links = []
    marked.walkTokens(marked.lexer(await readFile(file, 'utf8')), (token) => {
      if (token.type === 'link' && intent.test(token.text)) {
        const [page, fragment = ''] = token.href.split('#')
        const destination = page
          ? path.resolve(path.dirname(file), page)
          : file
        links.push(`${path.relative(skills, destination).replaceAll('\\', '/')}#${decodeURIComponent(fragment)}`)
      }
    })
    expect(links, source).toContain(target)
  }
  for (const name of [
    'cache',
    'core',
    'iam',
    'reldb',
    'storage',
    'app-create',
  ])
    await expectRoute(`hai-${name}/reference.md`, /初始化顺序/u, 'hai-app-create/reference.md#初始化顺序')
  await expectRoute('hai-app-create/SKILL.md', /初始化顺序/u, 'hai-app-create/reference.md#初始化顺序')
  for (const name of ['app-create', 'app-tests'])
    await expectRoute(`hai-${name}/reference.md`, /TDD/iu, 'hai-app-tests/reference.md#行为验证与-tdd-工作流')
  await expectRoute('hai-app-tests/validation.md', /角色凭据/u, 'hai-app-tests/validation.md#fullstack-角色凭据检查')
  await expectRoute('hai-app-create/development.md', /AI 存储/u, 'hai-app-create/development.md#ai-存储与启动示例')
})
