/**
 * =============================================================================
 * @h-ai/vecdb - 向量 CRUD 容器化测试
 *
 * 覆盖 vecdb.vector 的 insert / upsert / delete / count / scan 操作。
 * 在 LanceDB（本地）、pgvector（容器）和 Qdrant（容器）上运行。
 * =============================================================================
 */

import { describe, expect, it } from 'vitest'
import { HaiVecdbError, vecdb } from '../src/index.js'
import { defineVecdbSuite, lancedbEnv, pgvectorEnv, qdrantEnv } from './helpers/vecdb-test-suite.js'

/** 创建 N 维归一化随机向量（用于 cosine 测试） */
function randomVector(dim: number): number[] {
  const v = Array.from({ length: dim }, () => Math.random() - 0.5)
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0))
  return v.map(x => x / norm)
}

describe('vecdb.vector CRUD', () => {
  const DIM = 8
  const COLLECTION = 'crud-test'

  const defineCommon = () => {
    it('扫描不存在的集合返回 COLLECTION_NOT_FOUND', async () => {
      await expect(vecdb.vector.scan(COLLECTION)).resolves.toMatchObject({
        success: false,
        error: { code: HaiVecdbError.COLLECTION_NOT_FOUND.code },
      })
    })

    it('通过游标分页读取文档 ID，不读取向量或其他内容', async () => {
      const created = await vecdb.collection.create(COLLECTION, { dimension: DIM })
      expect(created.success).toBe(true)
      const ids = [
        'scan-3',
        'scan-1',
        'scan-2',
        'scan-4',
        'scan-5',
      ]
      const written = await vecdb.vector.upsert(COLLECTION, ids.map(id => ({
        id,
        vector: randomVector(DIM),
        content: 'document text',
        metadata: { source: 'private' },
      })))
      expect(written.success).toBe(true)

      const first = await vecdb.vector.scan(COLLECTION, { limit: 2 })
      expect(first).toMatchObject({
        success: true,
        data: {
          items: [
            expect.anything(),
            expect.anything(),
          ],
          nextCursor: expect.any(String),
        },
      })
      if (!first.success)
        return
      const second = await vecdb.vector.scan(COLLECTION, { limit: 2, cursor: first.data.nextCursor })
      expect(second).toMatchObject({
        success: true,
        data: {
          items: [
            expect.anything(),
            expect.anything(),
          ],
          nextCursor: expect.any(String),
        },
      })
      if (!second.success)
        return
      const third = await vecdb.vector.scan(COLLECTION, { limit: 2, cursor: second.data.nextCursor })
      expect(third).toMatchObject({
        success: true,
        data: {
          items: [
            expect.anything(),
          ],
        },
      })
      if (!third.success)
        return
      expect(third.data.nextCursor).toBeUndefined()
      expect([
        ...first.data.items,
        ...second.data.items,
        ...third.data.items,
      ]).toEqual(expect.arrayContaining(ids.map(id => ({ id }))))
      await expect(vecdb.vector.scan(COLLECTION, { limit: 0 })).resolves.toMatchObject({
        success: false,
        error: { code: HaiVecdbError.CONFIG_ERROR.code },
      })
    })

    it('插入向量文档', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const result = await vecdb.vector.insert(COLLECTION, [
        {
          id: 'doc-1',
          vector: randomVector(DIM),
          content: 'First document',
          metadata: { source: 'test' },
        },
        {
          id: 'doc-2',
          vector: randomVector(DIM),
          content: 'Second document',
          metadata: { source: 'test' },
        },
      ])
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(2)
      }
    })

    it('upsert 新文档（插入）', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const result = await vecdb.vector.upsert(COLLECTION, [
        {
          id: 'upsert-1',
          vector: randomVector(DIM),
          content: 'Upserted doc',
        },
      ])
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(1)
      }
    })

    it('upsert 已存在文档（更新）', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const vec = randomVector(DIM)
      await vecdb.vector.insert(COLLECTION, [
        { id: 'up-1', vector: vec, content: 'Original content' },
      ])

      const updatedVec = randomVector(DIM)
      const result = await vecdb.vector.upsert(COLLECTION, [
        { id: 'up-1', vector: updatedVec, content: 'Updated content' },
      ])
      expect(result.success).toBe(true)

      // 数量不变（仍为 1）
      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(1)
      }
    })

    it('删除向量文档', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      await vecdb.vector.insert(COLLECTION, [
        {
          id: 'del-1',
          vector: randomVector(DIM),
          content: 'To delete',
        },
        {
          id: 'del-2',
          vector: randomVector(DIM),
          content: 'To keep',
        },
      ])

      const result = await vecdb.vector.delete(COLLECTION, ['del-1'])
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(1)
      }
    })

    it('删除特殊字符 ID 时只删除指定记录', async () => {
      const created = await vecdb.collection.create(COLLECTION, { dimension: DIM })
      expect(created.success).toBe(true)
      const ids = [
        'O\'Reilly',
        'double"quote',
        'slash\\id',
        'literal%',
        'under_score',
        'x\') OR true --',
      ]
      const inserted = await vecdb.vector.insert(COLLECTION, [
        {
          id: 'keep',
          vector: randomVector(DIM),
        },
        ...ids.map(id => ({
          id,
          vector: randomVector(DIM),
        })),
      ])
      expect(inserted.success).toBe(true)

      const deleted = await vecdb.vector.delete(COLLECTION, ids)
      expect(deleted.success).toBe(true)
      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success)
        expect(count.data).toBe(1)
    })

    it('批量插入多条文档', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const docs = Array.from({ length: 20 }, (_, i) => ({
        id: `batch-${i}`,
        vector: randomVector(DIM),
        content: `Batch document ${i}`,
        metadata: { batch: true, index: i },
      }))

      const result = await vecdb.vector.insert(COLLECTION, docs)
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(20)
      }
    })

    it('空批量 insert 应视为 no-op', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const result = await vecdb.vector.insert(COLLECTION, [])
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(0)
      }
    })

    it('空批量 upsert 应视为 no-op', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const result = await vecdb.vector.upsert(COLLECTION, [])
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(0)
      }
    })

    it('空批量 delete 应视为 no-op', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })
      await vecdb.vector.insert(COLLECTION, [
        {
          id: 'keep-me',
          vector: randomVector(DIM),
          content: 'Keep me',
        },
      ])

      const result = await vecdb.vector.delete(COLLECTION, [])
      expect(result.success).toBe(true)

      const count = await vecdb.vector.count(COLLECTION)
      expect(count.success).toBe(true)
      if (count.success) {
        expect(count.data).toBe(1)
      }
    })

    it('insert 维度不匹配应返回 DIMENSION_MISMATCH', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const result = await vecdb.vector.insert(COLLECTION, [
        {
          id: 'bad-doc',
          vector: randomVector(DIM - 1),
          content: 'Bad dimension',
        },
      ])

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiVecdbError.DIMENSION_MISMATCH.code)
      }
    })

    it('upsert 维度不匹配应返回 DIMENSION_MISMATCH', async () => {
      await vecdb.collection.create(COLLECTION, { dimension: DIM })

      const result = await vecdb.vector.upsert(COLLECTION, [
        {
          id: 'bad-upsert',
          vector: randomVector(DIM + 1),
          content: 'Bad dimension',
        },
      ])

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiVecdbError.DIMENSION_MISMATCH.code)
      }
    })
  }

  // ─── LanceDB（本地，无需容器） ───
  defineVecdbSuite('lancedb', () => lancedbEnv('./test-data/crud-test'), defineCommon)

  // ─── pgvector（容器） ───
  defineVecdbSuite('pgvector', pgvectorEnv, defineCommon)

  // ─── Qdrant（容器） ───
  defineVecdbSuite('qdrant', qdrantEnv, defineCommon)
})
