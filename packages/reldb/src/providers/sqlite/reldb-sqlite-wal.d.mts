import type BetterSqlite3 from 'better-sqlite3'

/**
 * 初始化当前 SQLite 连接的 WAL，失败时保留原始驱动错误。
 * @example
 * ```ts
 * import { configureWal } from './reldb-sqlite-wal.mjs'
 * declare const db: import('better-sqlite3').Database
 * declare const sqliteModule: WebAssembly.Module
 * await configureWal(db, sqliteModule)
 * ```
 */
export function configureWal(db: BetterSqlite3.Database, module: WebAssembly.Module): Promise<void>
