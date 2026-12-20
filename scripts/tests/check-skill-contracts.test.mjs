import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkSkillContracts, checkTemplateEntrypoints } from '../check-skill-contracts.mjs'

const roots = []
const contract = `---
name: hai-sample
description: Exercise a local skill resource.
---

Open the requested local resource and report whether it exists.
`

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function createSkill() {
  const root = await mkdtemp(path.join(tmpdir(), 'hai-skill-contracts-'))
  roots.push(root)
  const skillsRoot = path.join(root, 'skills')
  const skillPath = path.join(skillsRoot, 'hai-sample')
  await mkdir(skillPath, { recursive: true })
  return { root, skillsRoot, skillPath }
}

describe('skill reference delivery contract', () => {
  it.each([
    [
      'invalid YAML',
      contract.replace('name: hai-sample', 'An instruction accidentally inserted here.\nname: hai-sample'),
    ],
    [
      'duplicate keys',
      contract.replace('name: hai-sample', 'name: hai-other\nname: hai-sample'),
    ],
    [
      'non-string description',
      contract.replace('description: Exercise a local skill resource.', 'description: [not, a, description]'),
    ],
    [
      'invalid name',
      contract.replace('name: hai-sample', 'name: HAI_SAMPLE'),
    ],
    [
      'malformed closing delimiter',
      contract.replace('\n---\n', '\n---and more text\n'),
    ],
    [
      'overlong description',
      contract.replace('Exercise a local skill resource.', '说明'.repeat(513)),
    ],
  ])('rejects %s frontmatter that skill loaders cannot consume', async (_, content) => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), content)
    expect((await checkSkillContracts(root, [skillsRoot])).failures.length).toBeGreaterThan(0)
  })

  it('accepts a folded multiline YAML description', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), contract.replace('description: Exercise a local skill resource.', 'description: >\n  Exercise a local\n  skill resource.'))
    expect((await checkSkillContracts(root, [skillsRoot])).failures).toEqual([])
  })

  it('requires guidance after the frontmatter', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), contract.replace('Open the requested local resource and report whether it exists.', ''))
    expect((await checkSkillContracts(root, [skillsRoot])).failures.join('\n')).toContain('缺少 skill 操作指引正文')
  })

  it('rejects a skill whose declared name differs from its discoverable directory', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), contract.replace('name: hai-sample', 'name: hai-other'))
    const result = await checkSkillContracts(root, [skillsRoot])
    expect(result.failures).toContain('skills\\hai-sample\\SKILL.md: skill name 与目录名不一致: hai-other / hai-sample'.replaceAll('\\', path.sep))
  })

  it('discovers shared repository skills and CLI templates without a Copilot skills directory', async () => {
    const { root } = await createSkill()
    for (const directory of ['.agents/skills', 'packages/cli/templates/skills']) {
      const skillPath = path.join(root, directory, 'hai-sample')
      await mkdir(skillPath, { recursive: true })
      await writeFile(path.join(skillPath, 'SKILL.md'), contract)
    }

    const result = await checkSkillContracts(root)
    expect(result.failures).toEqual([])
    expect(result.skillCount).toBe(2)
  })

  it('resolves local headings and explicit anchors while ignoring remote and code example links', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await mkdir(path.join(skillPath, 'references'))
    await writeFile(path.join(skillPath, 'SKILL.md'), `${contract}
## Usage
[Guide](references/guide.md#%E5%88%9D%E5%A7%8B%E5%8C%96)
[Details](references/guide.md#details)
[Remote](https://example.com/missing.md)
[Section](#usage)
\`\`\`markdown
[Example](missing-example.md)
\`\`\`
`)
    await writeFile(path.join(skillPath, 'references', 'guide.md'), '## 初始化\n<a id="details"></a>\n[Entry](../SKILL.md)\n')

    const result = await checkSkillContracts(root, [skillsRoot])
    expect(result.failures).toEqual([])
    expect(result.skillCount).toBe(1)
    expect(result.referenceCount).toBe(4)
  })

  it.each([
    ['hairesultt', true],
    ['hairesult', false],
    ['setup', true],
    ['setup-1', true],
    ['setup-2', false],
    ['snippet', false],
    ['comment', false],
    ['real', true],
    ['named', true],
    ['end#obsolete', false],
  ])('resolves the displayed Markdown heading or HTML anchor #%s', async (fragment, valid) => {
    const { root, skillsRoot, skillPath } = await createSkill()
    const headings = [
      '## `HaiResult<T>`',
      '## __Setup__',
      '## [Setup](#end)',
      '## End',
      '`<a id="snippet">` and `[example](missing.md)`',
      '<!-- <a id="comment"></a> -->',
      '<span id="real"></span> <a name="named"></a>',
    ].join('\n\n')
    await writeFile(path.join(skillPath, 'SKILL.md'), `${contract}\n[Local](#${fragment})\n[Remote](guide.md#${fragment})\n\n${headings}`)
    await writeFile(path.join(skillPath, 'guide.md'), headings)
    const { failures, referenceCount } = await checkSkillContracts(root, [skillsRoot])
    expect(failures).toHaveLength(valid ? 0 : 2)
    for (const failure of failures)
      expect(failure).toContain(`#${fragment}`)
    expect(referenceCount).toBe(4)
  })

  it.each([
    ['setup', 0, false],
    ['setup', 1, true],
    ['setup-1', 1, false],
    ['setup-1', 2, true],
  ])('excludes YAML metadata from local and cross-page anchors #%s with %i headings', async (fragment, count, valid) => {
    const { root, skillsRoot, skillPath } = await createSkill()
    const metadata = '---\nname: hai-sample\n# Setup\ndescription: Example\n---\n'
    const body = `[Local](#${fragment})\n\n${'## Setup\n\n'.repeat(count)}`
    await writeFile(path.join(skillPath, 'SKILL.md'), (metadata + body).replaceAll('\n', '\r\n'))
    await writeFile(path.join(skillPath, 'guide.md'), `[Cross](SKILL.md#${fragment})`)
    const result = await checkSkillContracts(root, [skillsRoot])
    expect(result.referenceCount).toBe(2)
    expect(result.failures.sort(), 'anchors must come from Markdown body').toEqual(valid
      ? []
      : [
          `${path.join('skills', 'hai-sample', 'SKILL.md')}: 本地参考章节不存在: #${fragment}`,
          `${path.join('skills', 'hai-sample', 'guide.md')}: 本地参考章节不存在: SKILL.md#${fragment}`,
        ].sort())
  })

  it('ignores metadata links and uses only the body of a separately loaded target', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    const metadata = contract.replace('description: Exercise a local skill resource.', 'description: "Read [metadata](absent.md)"')
    await writeFile(path.join(skillPath, 'SKILL.md'), `${metadata}\n[Go](../../other.md#setup-1)`)
    await writeFile(path.join(root, 'other.md'), '---\ntitle: Example\n# Setup\n---\n## Setup\n')
    const result = await checkSkillContracts(root, [skillsRoot])
    expect(result.referenceCount).toBe(1)
    expect(result.failures).toEqual([
      expect.stringContaining('本地参考章节不存在: ../../other.md#setup-1'),
    ])
  })

  it('checks links in ordinary Markdown between thematic breaks', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), contract)
    await writeFile(path.join(skillPath, 'guide.md'), '---\n## Contents\n\n[Missing](missing.md)\n\n---\n[Go](#contents)\n')
    const result = await checkSkillContracts(root, [skillsRoot])
    expect(result.failures).toEqual([
      expect.stringContaining('本地参考文件不存在: missing.md'),
    ])
  })

  it('rejects stale section links even when the destination file exists', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), `${contract}\n[Guide](guide.md#old)\n[Local](#removed)\n`)
    await writeFile(path.join(skillPath, 'guide.md'), '## New\n```md\n## Old\n```\n')
    const { failures } = await checkSkillContracts(root, [skillsRoot])
    expect(failures).toHaveLength(2)
    expect(failures.join('\n')).toContain('guide.md#old')
    expect(failures.join('\n')).toContain('#removed')
  })

  it('rejects missing references discovered only after loading a supporting guide', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), `${contract}\n[Guide](guide.md)\n`)
    await writeFile(path.join(skillPath, 'guide.md'), '[Required resource](missing.md)\n')

    const result = await checkSkillContracts(root, [skillsRoot])
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toContain('guide.md: 本地参考文件不存在: missing.md')
  })

  it('checks task navigation and tool bridges alongside skill references', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), contract)
    const agentsPath = path.join(root, 'AGENTS.md')
    const bridgePath = path.join(root, 'copilot-instructions.md')
    await writeFile(agentsPath, '[Workflow](.agents/instructions/workspace.md)\n')
    await writeFile(bridgePath, '[Shared rules](AGENTS.md)\n')

    const result = await checkSkillContracts(root, [skillsRoot], [agentsPath, bridgePath])
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toContain('AGENTS.md: 本地参考文件不存在: .agents/instructions/workspace.md')
    expect(result.referenceCount).toBe(2)
  })

  it('checks Claude imports, reference-style links and OpenCode instruction files', async () => {
    const { root, skillsRoot, skillPath } = await createSkill()
    await writeFile(path.join(skillPath, 'SKILL.md'), contract)
    const claude = path.join(root, 'CLAUDE.md')
    const agents = path.join(root, 'AGENTS.md')
    const opencode = path.join(root, 'opencode.json')
    await writeFile(claude, '@AGENTS.md\n')
    await writeFile(agents, '[Guide][shared]\n\n[shared]: missing-guide.md\n')
    await writeFile(opencode, JSON.stringify({
      instructions: ['AGENTS.md', 'missing-instructions.md'],
    }))
    const result = await checkSkillContracts(root, [skillsRoot], [claude, agents, opencode])
    expect(result.failures).toHaveLength(2)
    expect(result.failures.join('\n')).toContain('missing-guide.md')
    expect(result.failures.join('\n')).toContain('missing-instructions.md')
    expect(result.referenceCount).toBe(4)
  })

  it('resolves template entrypoints from their generated destinations and rejects repository-only paths', async () => {
    const { root } = await createSkill()
    const templates = path.join(root, 'packages/cli/templates/skills')
    await mkdir(path.join(templates, 'bridges/admin'), { recursive: true })
    await mkdir(path.join(templates, 'hai-app-create'), { recursive: true })
    await writeFile(path.join(templates, 'hai-app-create/project.md'), '# Shared rules\n')
    await writeFile(path.join(templates, 'AGENTS.md'), '[Shared](.agents/skills/hai-app-create/project.md)\n')
    await writeFile(path.join(templates, 'bridges/admin/AGENTS.md'), '[Private source](../../.agents/instructions/workspace.md)\n')
    await writeFile(path.join(templates, 'CLAUDE.md'), '@AGENTS.md\n')
    await writeFile(path.join(templates, 'copilot-instructions.md'), '[Rules](../AGENTS.md)\n')
    await writeFile(path.join(templates, 'opencode.json'), JSON.stringify({
      instructions: ['AGENTS.md'],
    }))
    const failed = await checkTemplateEntrypoints(root)
    expect(failed.failures).toHaveLength(1)
    expect(failed.failures[0]).toContain('workspace.md')
    await writeFile(path.join(templates, 'bridges/admin/AGENTS.md'), '[Shared](.agents/skills/hai-app-create/project.md)\n')
    expect((await checkTemplateEntrypoints(root)).failures).toEqual([])
  })
})

it('serv 的公开导入与包导出一致，内部过程范本能定位实际源码', async () => {
  const root = new URL('../../', import.meta.url)
  const read = file => readFile(new URL(file, root), 'utf8')
  const moduleGuide = await read('.agents/skills/hai-module-create/reference.md')
  const servGuide = await read('packages/cli/templates/skills/hai-serv/reference.md')
  const manifest = JSON.parse(await read('packages/serv/package.json'))
  const imports = [
    ...servGuide.matchAll(/`(@h-ai\/serv(?:\/[\w/-]+)?)`/gu),
  ].map(match => match[1])
  expect(imports).toContain(manifest.name)
  for (const specifier of new Set(imports))
    expect(Object.keys(manifest.exports)).toContain(specifier.replace(manifest.name, '.'))
  const testGuide = servGuide.split(/^## 测试\s*$/mu).at(-1)
  expect(testGuide).toContain(`\`${manifest.name}\``)
  const template = moduleGuide.match(/`(packages\/serv\/src\/features\/[^`]*\{module\}[^`]*)`/u)?.[1]
  expect(template).toBeDefined()
  for (const name of ['iam', 'storage', 'ai'])
    await access(new URL(template.replace('{module}', name), root))
})
