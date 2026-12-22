/** 使用真实文件入口，使线程继承普通应用的启动参数。 */
import assert from 'node:assert/strict'
import { reldb } from '@h-ai/reldb'

async function run() {
  for (const executor of ['sync', 'worker']) {
    assert.ok((await reldb.init({
      type: 'sqlite',
      database: ':memory:',
      sqlite: { executor },
    })).success)
    try {
      for (const id of [7, 19, '中文', null, 'again']) {
        // 两个不同模板具有相同的槽号，交替执行必须分别返回正确的列名。
        for (const col of ['Aa', 'BB', 'BB', 'Aa']) {
          const row = await reldb.sql.get(`SELECT ? AS ${col}`, [id])
          assert.deepEqual(row.data, { [col]: id })
        }
      }
    }
    finally { await reldb.close() }
  }
}
void run()
