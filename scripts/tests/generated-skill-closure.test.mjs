/** 实际 CLI 交付目录的引用闭包，不以模板源目录可达代替生成后可达。 */
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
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
const packageCases = (await readdir(new URL('../../packages/', import.meta.url), { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(({ name }) => {
    const nameInManifest = `@h-ai/${name}`
    return {
      packageName: nameInManifest,
      skills: resolveSkillNamesForPackages([nameInManifest]),
    }
  })
  .filter(({ skills }) => skills.length > workflowSkills.length)

it.each([
  { packageName: '无模块', skills: workflowSkills },
  ...packageCases,
])('通用项目按 $packageName 补齐 skill 后引用闭合', async ({ skills }) => {
  const root = await createProject()
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'generic-fixture', private: true }))
  await generateProjectAiSupport(root, skills, { overwriteSkills: false, overwriteBridgeFiles: false })
  await expectClosedReferences(root)
}, 30_000)
