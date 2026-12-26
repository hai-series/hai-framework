/**
 * =============================================================================
 * @h-ai/vecdb - 集合管理 容器化测试
 *
 * 覆盖 vecdb.collection 的 create / drop / exists / info / list 操作。
 * 在 LanceDB（本地）、pgvector（容器）和 Qdrant（容器）上运行，确保各后端行为一致。
 * =============================================================================
 */

import { describe, expect, it } from 'vitest'
import { HaiVecdbError, vecdb } from '../src/index.js'
import { defineVecdbSuite, lancedbEnv, pgvectorEnv, qdrantEnv } from './helpers/vecdb-test-suite.js'

describe('vecdb.collection', () => {
  const defineCommon = () => {
    it('创建集合', async () => {
      const result = await vecdb.collection.create('test-coll', { dimension: 4 })
      expect(result.success).toBe(true)
    })

    it('重复创建集合返回 COLLECTION_ALREADY_EXISTS', async () => {
      await vecdb.collection.create('dup-coll', { dimension: 8 })
      const result = await vecdb.collection.create('dup-coll', { dimension: 8 })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiVecdbError.COLLECTION_ALREADY_EXISTS.code)
      }
    })

    it('检查集合存在性', async () => {
      await vecdb.collection.create('exists-coll', { dimension: 4 })

      const exists = await vecdb.collection.exists('exists-coll')
      expect(exists.success).toBe(true)
      if (exists.success) {
        expect(exists.data).toBe(true)
      }

      const notExists = await vecdb.collection.exists('nonexistent')
      expect(notExists.success).toBe(true)
      if (notExists.success) {
        expect(notExists.data).toBe(false)
      }
    })

    it('列出集合', async () => {
      await vecdb.collection.create('list-a', { dimension: 4 })
      await vecdb.collection.create('list-b', { dimension: 8 })

      const result = await vecdb.collection.list()
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data).toContain('list-a')
        expect(result.data).toContain('list-b')
      }
    })

    it('获取集合信息', async () => {
      await vecdb.collection.create('info-coll', { dimension: 4, metric: 'cosine' })

      const result = await vecdb.collection.info('info-coll')
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.metric).toBe('cosine')
        expect(result.data.name).toBe('info-coll')
        expect(result.data.dimension).toBe(4)
        expect(result.data.count).toBe(0)
      }
    })

    it.each(['cosine', 'euclidean', 'dot'] as const)('persists collection metric %s independently of the connection default', async (metric) => {
      const name = `metric_${metric}`
      expect((await vecdb.collection.create(name, { dimension: 3, metric })).success).toBe(true)
      expect(await vecdb.collection.info(name)).toMatchObject({
        success: true,
        data: { metric },
      })
    })

    it('获取不存在集合信息返回 COLLECTION_NOT_FOUND', async () => {
      const result = await vecdb.collection.info('ghost-coll')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiVecdbError.COLLECTION_NOT_FOUND.code)
      }
    })

    it('删除集合', async () => {
      await vecdb.collection.create('drop-coll', { dimension: 4 })
      const result = await vecdb.collection.drop('drop-coll')
      expect(result.success).toBe(true)

      const exists = await vecdb.collection.exists('drop-coll')
      expect(exists.success).toBe(true)
      if (exists.success) {
        expect(exists.data).toBe(false)
      }
    })

    it('删除不存在集合返回 COLLECTION_NOT_FOUND', async () => {
      const result = await vecdb.collection.drop('ghost-coll')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiVecdbError.COLLECTION_NOT_FOUND.code)
      }
    })
  }

  // ─── LanceDB（本地，无需容器） ───
  defineVecdbSuite('lancedb', () => lancedbEnv('./test-data/coll-test'), defineCommon)

  // ─── pgvector（容器） ───
  defineVecdbSuite('pgvector', pgvectorEnv, defineCommon)

  // ─── Qdrant（容器） ───
  defineVecdbSuite('qdrant', qdrantEnv, () => {
    defineCommon()

    it('并发创建同名集合时保留获胜方的配置，并返回已存在错误', async () => {
      const name = 'concurrent-create'
      const definitions = [
        { dimension: 2, metric: 'cosine' },
        { dimension: 3, metric: 'dot' },
      ] as const
      const results = await Promise.all(definitions.map(options => vecdb.collection.create(name, options)))
      expect(results.map(result => result.success ? 'created' : result.error.code)).toEqual(expect.arrayContaining([
        'created',
        HaiVecdbError.COLLECTION_ALREADY_EXISTS.code,
      ]))
      await expect(vecdb.collection.info(name)).resolves.toMatchObject({
        success: true,
        data: definitions[results.findIndex(result => result.success)],
      })
    })

    it('并发删除同名集合时只有实际发生删除的请求返回成功', async () => {
      const name = 'concurrent-drop'
      expect((await vecdb.collection.create(name, { dimension: 2 })).success).toBe(true)
      const results = await Promise.all([
        vecdb.collection.drop(name),
        vecdb.collection.drop(name),
      ])
      expect(results.map(result => result.success ? 'dropped' : result.error.code)).toEqual(expect.arrayContaining([
        'dropped',
        HaiVecdbError.COLLECTION_NOT_FOUND.code,
      ]))
      await expect(vecdb.collection.exists(name)).resolves.toMatchObject({ success: true, data: false })
    })
  })
})
