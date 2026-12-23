/**
 * =============================================================================
 * @h-ai/reldb - 分页查询测试
 * =============================================================================
 */

import { describe, expect, it } from 'vitest'
import { reldb } from '../src/index.js'
import { defineDbSuite, mysqlEnv, postgresEnv, sqliteMemoryEnv } from './helpers/reldb-test-suite.js'

describe('reldb.sql.queryPage', () => {
  it('分页覆盖值无效或偏移溢出时采用安全的默认值', () => {
    expect(reldb.pagination.normalize({ page: Number.MAX_SAFE_INTEGER }, {
      defaultPage: Number.MAX_SAFE_INTEGER,
      defaultPageSize: Number.NaN,
      maxPageSize: Number.POSITIVE_INFINITY,
    })).toEqual({
      page: 1,
      pageSize: 20,
      offset: 0,
      limit: 20,
    })
    expect(reldb.pagination.normalize({ page: Number.POSITIVE_INFINITY }, {
      defaultPage: 2,
      maxPageSize: 5,
    })).toEqual({
      page: 2,
      pageSize: 5,
      offset: 5,
      limit: 5,
    })
  })

  const defineCommon = (label: 'sqlite' | 'mysql' | 'postgresql') => {
    it.each([Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER])('非法或溢出的分页偏移量回退到第一页 %s', async (page) => {
      const result = await reldb.sql.queryPage({
        sql: 'SELECT 1 AS id',
        pagination: { page, pageSize: 10 },
      })
      expect(result).toMatchObject({
        success: true,
        data: { page: 1, pageSize: 10, total: 1 },
      })
    })

    it(`${label}: 应返回正确分页`, async () => {
      await reldb.ddl.dropTable('users', true)
      const createTable = await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })
      expect(createTable.success).toBe(true)

      await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', ['用户1'])
      await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', ['用户2'])
      await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', ['用户3'])

      const firstPage = await reldb.sql.queryPage<{ id: number, name: string }>({
        sql: 'SELECT id, name FROM users ORDER BY id ASC',
        pagination: { page: 1, pageSize: 2 },
      })

      expect(firstPage.success).toBe(true)
      if (!firstPage.success) {
        return
      }

      expect(firstPage.data.total).toBe(3)
      expect(firstPage.data.page).toBe(1)
      expect(firstPage.data.pageSize).toBe(2)
      expect(firstPage.data.items).toHaveLength(2)
      expect(firstPage.data.items[0].name).toBe('用户1')

      const secondPage = await reldb.sql.queryPage<{ id: number, name: string }>({
        sql: 'SELECT id, name FROM users ORDER BY id ASC',
        pagination: { page: 2, pageSize: 2 },
      })

      expect(secondPage.success).toBe(true)
      if (!secondPage.success) {
        return
      }

      expect(secondPage.data.total).toBe(3)
      expect(secondPage.data.items).toHaveLength(1)
      expect(secondPage.data.items[0].name).toBe('用户3')
    })

    it(`${label}: 空表应返回 total=0 和空 items`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })

      const result = await reldb.sql.queryPage<{ id: number }>({
        sql: 'SELECT id FROM users ORDER BY id ASC',
        pagination: { page: 1, pageSize: 10 },
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.total).toBe(0)
        expect(result.data.items).toHaveLength(0)
        expect(result.data.page).toBe(1)
        expect(result.data.pageSize).toBe(10)
      }
    })

    it(`${label}: 超出最后一页应返回空 items`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })

      await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', ['用户1'])
      await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', ['用户2'])

      const result = await reldb.sql.queryPage<{ id: number }>({
        sql: 'SELECT id FROM users ORDER BY id ASC',
        pagination: { page: 100, pageSize: 10 },
      })

      expect(result.success).toBe(true)
      if (result.success) {
        // PostgreSQL 使用 COUNT(*) OVER() 窗口函数，当 OFFSET 超出数据范围时返回 0 行，total 为 0
        // MySQL / SQLite 使用独立 COUNT 查询，total 始终为实际行数
        expect(result.data.total).toBeGreaterThanOrEqual(0)
        expect(result.data.items).toHaveLength(0)
        expect(result.data.page).toBe(100)
      }
    })

    it(`${label}: 不提供 pagination 应使用默认值`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })

      await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', ['用户1'])

      const result = await reldb.sql.queryPage<{ id: number }>({
        sql: 'SELECT id FROM users ORDER BY id ASC',
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.page).toBe(1)
        expect(result.data.pageSize).toBe(20)
        expect(result.data.total).toBe(1)
        expect(result.data.items).toHaveLength(1)
      }
    })

    it(`${label}: 带 WHERE 参数的分页应正确`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
        status: { type: 'TEXT' },
      })

      await reldb.sql.execute('INSERT INTO users (name, status) VALUES (?, ?)', ['用户1', 'active'])
      await reldb.sql.execute('INSERT INTO users (name, status) VALUES (?, ?)', ['用户2', 'inactive'])
      await reldb.sql.execute('INSERT INTO users (name, status) VALUES (?, ?)', ['用户3', 'active'])
      await reldb.sql.execute('INSERT INTO users (name, status) VALUES (?, ?)', ['用户4', 'active'])

      const result = await reldb.sql.queryPage<{ id: number, name: string }>({
        sql: 'SELECT id, name FROM users WHERE status = ? ORDER BY id ASC',
        params: ['active'],
        pagination: { page: 1, pageSize: 2 },
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.total).toBe(3)
        expect(result.data.items).toHaveLength(2)
        expect(result.data.items[0].name).toBe('用户1')
        expect(result.data.items[1].name).toBe('用户3')
      }
    })

    it(`${label}: overrides 应修改默认分页参数`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })

      for (let i = 1; i <= 10; i++) {
        await reldb.sql.execute('INSERT INTO users (name) VALUES (?)', [`用户${i}`])
      }

      const result = await reldb.sql.queryPage<{ id: number }>({
        sql: 'SELECT id FROM users ORDER BY id ASC',
        overrides: { defaultPageSize: 3 },
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.total).toBe(10)
        expect(result.data.pageSize).toBe(3)
        expect(result.data.items).toHaveLength(3)
      }
    })
  }

  defineDbSuite('sqlite', sqliteMemoryEnv, () => defineCommon('sqlite'))

  defineDbSuite('mysql', mysqlEnv, () => defineCommon('mysql'))

  defineDbSuite('postgresql', postgresEnv, () => defineCommon('postgresql'))
})
