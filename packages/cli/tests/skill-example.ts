import { readFileSync } from 'node:fs'

/** 通过真实调用选取完整代码块，正文增删行或移动章节不影响验证。 */
export function skillExample(skill: string, call: string, page = 'reference'): string {
  const directory = skill === 'module-create'
    ? '../../../.agents/skills'
    : '../templates/skills'
  const file = new URL(`${directory}/hai-${skill}/${page}.md`, import.meta.url)
  const source = readFileSync(file, 'utf8')
  const block = [
    ...source.matchAll(/^```(?:typescript|ts)\r?\n([\s\S]*?)\r?\n```/gm),
  ]
    .find(match => match[1].includes(call))
  if (!block)
    throw new Error(`Missing example for ${call} in ${file.pathname}`)
  return block[1]
}
