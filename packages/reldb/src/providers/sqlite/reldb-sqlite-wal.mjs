/** 同步引擎和 Worker 共用同一个驱动适配器，各自持有连接和独立的 WASM 实例。 */
import { setTimeout as delay } from 'node:timers/promises'

const encoder = new TextEncoder()

/**
 * 使用单调时钟传递已耗时，Rust 返回 SQLite 等待时长与重试指令。
 * @example
 * ```ts
 * import { configureWal } from './reldb-sqlite-wal.mjs'
 * declare const db: import('better-sqlite3').Database
 * declare const sqliteModule: WebAssembly.Module
 * await configureWal(db, sqliteModule)
 * ```
 */
export async function configureWal(db, module) {
  const { exports: policy } = new WebAssembly.Instance(module)
  const bytes = new Uint8Array(policy.memory.buffer, policy.input(), 65536)
  const start = performance.now()
  let contention
  try {
    for (;;) {
      const budget = policy.wal_budget(performance.now() - start)
      if (!budget && contention)
        throw contention
      db.pragma(`busy_timeout = ${budget}`)
      try {
        db.pragma('journal_mode = WAL')
        return
      }
      catch (error) {
        const code = typeof error?.code === 'string'
          ? error.code
          : ''
        const wait = policy.wal_retry(encoder.encodeInto(code, bytes).written, performance.now() - start)
        if (!wait)
          throw error
        contention = error
        await delay(wait)
      }
    }
  }
  finally {
    db.pragma(`busy_timeout = ${policy.wal_budget(0)}`)
  }
}
