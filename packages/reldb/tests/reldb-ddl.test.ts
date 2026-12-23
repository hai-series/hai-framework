/**
 * =============================================================================
 * @h-ai/reldb - DDL 操作测试
 * =============================================================================
 */

import { describe, expect, it } from 'vitest'
import { HaiReldbError, reldb } from '../src/index.js'
import { defineDbSuite, mysqlEnv, postgresEnv, sqliteMemoryEnv } from './helpers/reldb-test-suite.js'

describe('reldb.ddl', () => {
  const defineCommon = (options: {
    label: 'sqlite' | 'mysql' | 'postgresql'
    columnQuery: string
    indexQuery: string
    tableQuery: string
  }) => {
    it(`${options.label}: createTable/addColumn/createIndex 应该生效`, async () => {
      await reldb.ddl.dropTable('users', true)
      const createTable = await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })
      expect(createTable.success).toBe(true)

      const addColumn = await reldb.ddl.addColumn('users', 'email', { type: 'TEXT' })
      expect(addColumn.success).toBe(true)

      const createIndex = await reldb.ddl.createIndex('users', 'idx_users_email', {
        columns: ['email'],
        unique: true,
      })
      expect(createIndex.success).toBe(true)

      const columns = await reldb.sql.query<{ name: string }>(options.columnQuery)
      expect(columns.success).toBe(true)
      if (columns.success) {
        const names = columns.data.map(row => row.name)
        expect(names).toContain('email')
      }

      const index = await reldb.sql.get<{ name: string }>(options.indexQuery, ['idx_users_email'])
      expect(index.success).toBe(true)
      if (index.success) {
        expect(index.data?.name).toBe('idx_users_email')
      }
    })

    it(`${options.label}: dropIndex 应该生效`, async () => {
      await reldb.ddl.dropTable('users', true)
      const createTable = await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })
      expect(createTable.success).toBe(true)

      const createIndex = await reldb.ddl.createIndex('users', 'idx_users_email', {
        columns: ['name'],
        unique: true,
      })
      expect(createIndex.success).toBe(true)

      const dropIndex = await reldb.ddl.dropIndex('idx_users_email', true)
      expect(dropIndex.success).toBe(true)

      const index = await reldb.sql.get<{ name: string }>(options.indexQuery, ['idx_users_email'])
      expect(index.success).toBe(true)
      if (index.success) {
        expect(index.data).toBeNull()
      }
    })

    it(`${options.label}: raw DDL 应该可执行`, async () => {
      await reldb.ddl.dropTable('posts', true)
      const createTable = await reldb.ddl.createTable('posts', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        title: { type: 'TEXT', notNull: true },
      })
      expect(createTable.success).toBe(true)

      const raw = await reldb.ddl.raw('ALTER TABLE posts ADD COLUMN status TEXT')
      expect(raw.success).toBe(true)
    })

    it(`${options.label}: renameTable 应该生效`, async () => {
      await reldb.ddl.dropTable('temp_table', true)
      await reldb.ddl.dropTable('renamed_table', true)

      const createTable = await reldb.ddl.createTable('temp_table', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })
      expect(createTable.success).toBe(true)

      const rename = await reldb.ddl.renameTable('temp_table', 'renamed_table')
      expect(rename.success).toBe(true)

      const check = await reldb.sql.get<{ name: string }>(options.tableQuery, ['renamed_table'])
      expect(check.success).toBe(true)
      if (check.success) {
        expect(check.data).not.toBeNull()
      }

      await reldb.ddl.dropTable('renamed_table', true)
    })

    it(`${options.label}: dropColumn 应该生效`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
        age: { type: 'INTEGER' },
      })

      const drop = await reldb.ddl.dropColumn('users', 'age')
      expect(drop.success).toBe(true)

      const columns = await reldb.sql.query<{ name: string }>(options.columnQuery)
      expect(columns.success).toBe(true)
      if (columns.success) {
        const names = columns.data.map(row => row.name)
        expect(names).not.toContain('age')
        expect(names).toContain('name')
      }
    })

    it(`${options.label}: dropTable 不存在的表(ifExists=true)应成功`, async () => {
      const result = await reldb.ddl.dropTable('nonexistent_xyz', true)
      expect(result.success).toBe(true)
    })

    it(`${options.label}: createTable ifNotExists=true 重复建表应成功`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })

      const duplicate = await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      }, true)
      expect(duplicate.success).toBe(true)
    })

    it(`${options.label}: createTable ifNotExists=false 重复建表应返回 DDL_FAILED`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      })

      const duplicate = await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
      }, false)
      expect(duplicate.success).toBe(false)
      if (!duplicate.success) {
        expect(duplicate.error.code).toBe(HaiReldbError.DDL_FAILED.code)
      }
    })

    it(`${options.label}: createIndex 唯一索引应该生效`, async () => {
      await reldb.ddl.dropTable('users', true)
      await reldb.ddl.createTable('users', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        name: { type: 'TEXT', notNull: true },
        email: { type: 'TEXT' },
      })

      const createIdx = await reldb.ddl.createIndex('users', 'idx_u_email_unique', {
        columns: ['email'],
        unique: true,
      })
      expect(createIdx.success).toBe(true)

      await reldb.sql.execute('INSERT INTO users (name, email) VALUES (?, ?)', ['用户1', 'a@test.com'])
      const dup = await reldb.sql.execute('INSERT INTO users (name, email) VALUES (?, ?)', ['用户2', 'a@test.com'])
      expect(dup.success).toBe(false)
    })

    it(`${options.label}: LONGTEXT 完整保存超过 64 KiB 的正文，短键仍可设唯一约束`, async () => {
      const table = await reldb.ddl.createTable('long_messages', {
        code: { type: 'TEXT', unique: true, notNull: true },
        body: { type: 'LONGTEXT', notNull: true },
      })
      expect(table.success).toBe(true)
      const body = '文'.repeat(24000)
      const saved = await reldb.sql.execute('INSERT INTO long_messages (code, body) VALUES (?, ?)', ['msg', body])
      expect(saved.success).toBe(true)
      const read = await reldb.sql.get('SELECT body FROM long_messages WHERE code=?', ['msg'])
      expect(read).toEqual({
        success: true,
        data: { body },
      })
    })

    it(`${options.label}: BIGINT 应支持 Unix 毫秒时间戳`, async () => {
      await reldb.ddl.dropTable('timestamp_values', true)
      const createTable = await reldb.ddl.createTable('timestamp_values', {
        id: { type: 'INTEGER', primaryKey: true, autoIncrement: true },
        started_at: { type: 'BIGINT', notNull: true },
      })
      expect(createTable.success).toBe(true)

      const timestamp = 1_789_009_309_698
      const insert = await reldb.sql.execute(
        'INSERT INTO timestamp_values (started_at) VALUES (?)',
        [timestamp],
      )
      expect(insert.success).toBe(true)
      const selected = await reldb.sql.get<{ started_at: number | string }>(
        'SELECT started_at FROM timestamp_values WHERE id = ?',
        [1],
      )
      expect(selected.success).toBe(true)
      if (selected.success) {
        expect(Number(selected.data?.started_at)).toBe(timestamp)
      }
    })

    it(`${options.label}: raw DDL 无效语句应返回 DDL_FAILED`, async () => {
      const result = await reldb.ddl.raw('THIS IS NOT VALID SQL')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiReldbError.DDL_FAILED.code)
      }
    })
  }

  defineDbSuite('sqlite', sqliteMemoryEnv, () => defineCommon({
    label: 'sqlite',
    columnQuery: 'PRAGMA table_info(users)',
    indexQuery: 'SELECT name FROM sqlite_master WHERE type = \'index\' AND name = ?',
    tableQuery: 'SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?',
  }))

  defineDbSuite('mysql', mysqlEnv, () => {
    defineCommon({
      label: 'mysql',
      columnQuery: 'SELECT COLUMN_NAME as name FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'users\'',
      indexQuery: 'SELECT INDEX_NAME as name FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'users\' AND INDEX_NAME = ?',
      tableQuery: 'SELECT TABLE_NAME as name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    })

    it('mysql: addColumn 原子地添加列和外键并保留级联动作', async () => {
      for (const table of ['ddl_parent', 'ddl_child']) {
        expect((await reldb.ddl.createTable(table, {
          id: { type: 'INTEGER', primaryKey: true },
        })).success).toBe(true)
      }
      const rejected = await reldb.ddl.addColumn('ddl_child', 'missing_parent_id', {
        type: 'INTEGER',
        references: { table: 'ddl_missing_parent', column: 'id' },
      })
      expect(rejected).toMatchObject({
        success: false,
        error: { code: HaiReldbError.DDL_FAILED.code },
      })
      expect(await reldb.schemaColumns('ddl_child')).toMatchObject({
        success: true,
        data: ['id'],
      })

      const added = await reldb.ddl.addColumn('ddl_child', 'parent_id', {
        type: 'INTEGER',
        references: {
          table: 'ddl_parent',
          column: 'id',
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
      })
      expect(added.success).toBe(true)
      const orphan = await reldb.sql.execute('INSERT INTO ddl_child (id, parent_id) VALUES (?, ?)', [1, 9])
      expect(orphan).toMatchObject({
        success: false,
        error: { code: HaiReldbError.QUERY_FAILED.code },
      })
      expect((await reldb.sql.execute('INSERT INTO ddl_parent (id) VALUES (?)', [1])).success).toBe(true)
      expect((await reldb.sql.execute('INSERT INTO ddl_child (id, parent_id) VALUES (?, ?)', [1, 1])).success).toBe(true)
      expect((await reldb.sql.execute('UPDATE ddl_parent SET id = ? WHERE id = ?', [2, 1])).success).toBe(true)
      expect(await reldb.sql.get('SELECT parent_id FROM ddl_child WHERE id = ?', [1]))
        .toMatchObject({
          success: true,
          data: { parent_id: 2 },
        })
      expect((await reldb.sql.execute('DELETE FROM ddl_parent WHERE id = ?', [2])).success).toBe(true)
      expect(await reldb.sql.get('SELECT id FROM ddl_child WHERE id = ?', [1])).toMatchObject({ success: true, data: null })
    })

    it('mysql: 多节点可重复创建相同索引，定义冲突仍失败', async () => {
      const table = 'ddl_shared_indexes'
      const index = 'idx_shared_code'
      expect((await reldb.ddl.createTable(table, {
        id: { type: 'INTEGER', primaryKey: true },
        code: { type: 'TEXT' },
      })).success).toBe(true)
      const create = () => reldb.ddl.createIndex(table, index, {
        columns: ['code', 'id'],
        unique: true,
      })
      const results = await Promise.all([
        create(),
        create(),
        create(),
      ])
      expect(results.every(result => result.success)).toBe(true)
      for (const def of [
        {
          columns: ['id', 'code'],
          unique: true,
        },
        {
          columns: ['code', 'id'],
          unique: false,
        },
      ]) {
        expect(await reldb.ddl.createIndex(table, index, def)).toMatchObject({
          success: false,
          error: { code: HaiReldbError.DDL_FAILED.code },
        })
      }
    })

    it('mysql: dropIndex 拒绝跨表同名索引且保留两个索引', async () => {
      const tables = ['ddl_index_a', 'ddl_index_b']
      for (const table of tables) {
        expect((await reldb.ddl.createTable(table, {
          id: { type: 'INTEGER', primaryKey: true },
          code: { type: 'TEXT' },
        })).success).toBe(true)
        expect((await reldb.ddl.createIndex(table, 'idx_shared_name', {
          columns: ['code'],
          unique: true,
        })).success).toBe(true)
      }
      const dropped = await reldb.ddl.dropIndex('idx_shared_name', true)
      expect(dropped).toMatchObject({
        success: false,
        error: { code: HaiReldbError.DDL_FAILED.code },
      })
      const indexes = await reldb.sql.query<{ name: string }>(`
        SELECT DISTINCT TABLE_NAME AS name FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND INDEX_NAME = ? ORDER BY TABLE_NAME
      `, ['idx_shared_name'])
      expect(indexes).toMatchObject({
        success: true,
        data: tables.map(name => ({ name })),
      })
    })
  })

  defineDbSuite('postgresql', postgresEnv, () => defineCommon({
    label: 'postgresql',
    columnQuery: 'SELECT column_name as name FROM information_schema.columns WHERE table_schema = \'public\' AND table_name = \'users\'',
    indexQuery: 'SELECT indexname as name FROM pg_indexes WHERE schemaname = \'public\' AND tablename = \'users\' AND indexname = ?',
    tableQuery: 'SELECT tablename as name FROM pg_tables WHERE schemaname = \'public\' AND tablename = ?',
  }))
})
