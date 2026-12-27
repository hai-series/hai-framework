/** 三种真实数据库执行同一对象 Merge Patch，禁止把 PostgreSQL 浅拼接视为 RFC 7396。 */
import type { HaiResult } from '@h-ai/core'
import { expect, it, vi } from 'vitest'
import { reldb } from '../src/index.js'
import { defineDbSuite, mysqlEnv, postgresEnv, sqliteMemoryEnv } from './helpers/reldb-test-suite.js'

function unwrap<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

const cases: Array<{ name: string, target: unknown, patch: Record<string, unknown>, expected: unknown }> = [
  {
    name: 'deletes explicit null while preserving unpatched null',
    target: { remove: 'x', keep: null },
    patch: { remove: null },
    expected: { keep: null },
  },
  {
    name: 'recursively merges siblings',
    target: {
      profile: {
        name: 'A',
        flags: { a: 1, b: 2 },
      },
    },
    patch: {
      profile: {
        flags: { b: null, c: 3 },
      },
    },
    expected: {
      profile: {
        name: 'A',
        flags: { a: 1, c: 3 },
      },
    },
  },
  {
    name: 'converts scalar root to object',
    target: 1,
    patch: { name: 'A' },
    expected: { name: 'A' },
  },
  {
    name: 'converts null root to object for empty patch',
    target: null,
    patch: {},
    expected: {},
  },
  {
    name: 'converts nested array to object',
    target: {
      flags: [1, 2],
    },
    patch: {
      flags: { active: true, gone: null },
    },
    expected: {
      flags: { active: true },
    },
  },
  {
    name: 'replaces arrays atomically',
    target: {
      items: [1, 2],
    },
    patch: {
      items: [3, null],
    },
    expected: {
      items: [3, null],
    },
  },
  {
    name: 'preserves empty objects',
    target: { settings: null },
    patch: { settings: {} },
    expected: { settings: {} },
  },
  {
    name: 'handles numeric and punctuation object keys',
    target: {
      '0': { keep: 1 },
      'a.b': { keep: 2 },
    },
    patch: {
      '0': { next: 3 },
      'a.b': { next: 4 },
    },
    expected: {
      '0': { keep: 1, next: 3 },
      'a.b': { keep: 2, next: 4 },
    },
  },
  {
    name: 'keeps SQL metacharacters inside parameters',
    target: {},
    patch: {
      'x\'); DROP TABLE users; --': { 'a"b': 'safe' },
    },
    expected: {
      'x\'); DROP TABLE users; --': { 'a"b': 'safe' },
    },
  },
  {
    name: 'keeps prototype-like keys as JSON data',
    target: Object.fromEntries([
      [
        '__proto__',
        { before: 1 },
      ],
    ]),
    patch: Object.fromEntries([
      [
        '__proto__',
        { after: 2 },
      ],
    ]),
    expected: Object.fromEntries([
      [
        '__proto__',
        { before: 1, after: 2 },
      ],
    ]),
  },
]

for (const [label, setup] of [
  ['sqlite', sqliteMemoryEnv],
  ['postgresql', postgresEnv],
  ['mysql', mysqlEnv],
] as const) {
  defineDbSuite(`JSON merge ${label}`, setup, () => {
    it('merges concurrent row updates without losing independent nested fields', async () => {
      unwrap(await reldb.ddl.createTable('json_merge_rows', {
        id: { type: 'INTEGER', primaryKey: true },
        document: { type: 'JSON' },
      }))
      try {
        unwrap(await reldb.sql.execute('INSERT INTO json_merge_rows (id, document) VALUES (?, ?), (?, ?)', [
          1,
          JSON.stringify({
            profile: { keep: true },
          }),
          2,
          JSON.stringify({
            profile: { other: true },
          }),
        ]))
        const left = reldb.json.merge('document', {
          profile: { left: 1 },
        })
        const right = reldb.json.merge('document', {
          profile: { right: 2 },
        })
        const updateLeft = `UPDATE json_merge_rows SET document = ${left.sql} WHERE id = ?`
        const updateBoth = () => reldb.sql.execute(`UPDATE json_merge_rows SET document = ${right.sql}`, right.params)
        if (label === 'postgresql') {
          // 确认第二条 UPDATE 已按旧行计算并等待首个事务，才能验证拿锁后的重新求值。
          const tx = unwrap(await reldb.tx.begin())
          let pending: ReturnType<typeof updateBoth> | undefined
          try {
            expect(unwrap(await tx.execute(updateLeft, [...left.params, 1])).changes).toBe(1)
            pending = updateBoth()
            await vi.waitFor(async () => {
              const row = unwrap(await reldb.sql.get<{ waiting: boolean }>(
                'SELECT EXISTS (SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = ? AND query LIKE ?) AS waiting',
                ['Lock', 'UPDATE json_merge_rows%'],
              ))
              expect(row?.waiting).toBe(true)
            }, { timeout: 5000 })
            unwrap(await tx.commit())
            expect(unwrap(await pending).changes).toBe(2)
          }
          finally {
            await tx.rollback()
            await pending
          }
        }
        else {
          const [one, both] = await Promise.all([
            reldb.sql.execute(updateLeft, [...left.params, 1]),
            updateBoth(),
          ])
          expect(unwrap(one).changes).toBe(1)
          expect(unwrap(both).changes).toBe(2)
        }
        const rows = unwrap(await reldb.sql.query<{ document: unknown }>('SELECT document FROM json_merge_rows ORDER BY id'))
        expect(rows.map(row => typeof row.document === 'string'
          ? JSON.parse(row.document)
          : row.document)).toEqual([
          {
            profile: { keep: true, left: 1, right: 2 },
          },
          {
            profile: { other: true, right: 2 },
          },
        ])
      }
      finally {
        unwrap(await reldb.ddl.dropTable('json_merge_rows'))
      }
    }, 15_000)
    for (const entry of cases) {
      it(entry.name, async () => {
        const expression = reldb.json.merge('document', entry.patch)
        const input = label === 'postgresql'
          ? '?::jsonb'
          : label === 'mysql'
            ? 'CAST(? AS JSON)'
            : 'json(?)'
        const rows = unwrap(await reldb.sql.query<{ value: unknown }>(
          `SELECT ${expression.sql} AS value FROM (SELECT ${input} AS document) AS input_document`,
          [
            ...expression.params,
            JSON.stringify(entry.target),
          ],
        ))
        const value = rows[0]?.value
        expect(typeof value === 'string'
          ? JSON.parse(value)
          : value).toEqual(entry.expected)
      })
    }
  })
}
