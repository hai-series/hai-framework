import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('validates schema annotations after one or more horizontal whitespace characters', () => {
  const parent = fileURLToPath(new URL('../../tmp/', import.meta.url))
  mkdirSync(parent, { recursive: true })
  const root = mkdtempSync(join(parent, 'hai-usage-examples-'))
  try {
    const script = join(root, 'check-usage-examples.mjs')
    copyFileSync(new URL('../check-usage-examples.mjs', import.meta.url), script)
    const modulePath = join(root, 'node_modules/@h-ai/example')
    mkdirSync(modulePath, { recursive: true })
    writeFileSync(join(modulePath, 'package.json'), JSON.stringify({ name: '@h-ai/example', exports: './index.mjs' }))
    writeFileSync(join(modulePath, 'index.mjs'), 'import { z } from "zod"; export const ExampleSchema = z.object({ name: z.string() })')
    const usage = join(root, 'docs/usage')
    mkdirSync(usage, { recursive: true })
    writeFileSync(join(usage, 'README.md'), [
      '```yaml schema=@h-ai/example:ExampleSchema',
      'name: yaml',
      '```',
      '',
      '```json  \t schema=@h-ai/example:ExampleSchema',
      '{"name":"json"}',
      '```',
      '',
      '```yaml   schema=@h-ai/example:MissingSchema',
      'name: invalid',
      '```',
      '',
    ].join('\n'))

    const checked = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8', windowsHide: true })
    expect(checked.status).toBe(1)
    expect(JSON.parse(checked.stdout)).toEqual({
      examples: 3,
      passed: 2,
      results: [
        { location: 'README.md example 1', schema: 'ExampleSchema', status: 'passed' },
        { location: 'README.md example 2', schema: 'ExampleSchema', status: 'passed' },
        {
          location: 'README.md example 3',
          schema: 'MissingSchema',
          status: 'failed',
          reason: expect.any(String),
        },
      ],
    })
  }
  finally {
    rmSync(root, { recursive: true, force: true })
  }
})
