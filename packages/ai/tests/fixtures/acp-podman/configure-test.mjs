import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

async function main() {
  const testFile = join(process.argv[2], 'apps/pip-acceptance-serv/tests/service.test.ts')
  const original = await readFile(testFile, 'utf8')
  const database = 'await reldb.init({ type: \'sqlite\', database: \':memory:\' })'
  const cache = 'await cache.init({ type: \'memory\' })'
  assert.ok(original.includes(database) && original.includes(cache), 'Generated test setup changed')
  const configured = original.replace(database, `await reldb.init({
    type: 'postgresql',
    host: process.env.HAI_DB_HOST ?? '127.0.0.1',
    port: Number(process.env.HAI_DB_PORT ?? 15432),
    user: 'postgres',
    database: 'hai_acceptance',
    password: process.env.HAI_DB_PASSWORD!,
  })`).replace(cache, `await cache.init({ type: 'redis', host: process.env.HAI_CACHE_HOST ?? '127.0.0.1', port: Number(process.env.HAI_CACHE_PORT ?? 16379) })`)
  await writeFile(testFile, `${configured}
it('writes and reads through PostgreSQL and Redis', async () => {
  expect(reldb.config?.type).toBe('postgresql')
  expect(cache.config?.type).toBe('redis')
  expect((await reldb.sql.execute('CREATE TABLE acceptance (sample TEXT NOT NULL)')).success).toBe(true)
  expect((await reldb.sql.execute('INSERT INTO acceptance (sample) VALUES (?)', ['podman-verified'])).success).toBe(true)
  expect(await reldb.sql.get('SELECT sample FROM acceptance')).toMatchObject({
    success: true,
    data: { sample: 'podman-verified' },
  })
  expect((await cache.kv.set('acceptance', 'podman-verified')).success).toBe(true)
  expect(await cache.kv.get('acceptance')).toMatchObject({ success: true, data: 'podman-verified' })
})
`)
}

void main()
