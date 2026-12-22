/**
 * @h-ai/reldb — JSON 操作 SQL 构建器
 *
 * 为不同数据库后端提供统一的 JSON 路径操作 SQL 表达式构建能力。
 * 路径支持简单点号与方括号路径（`$.key` / `$.key.subkey` / `$[0]`），不是完整 SQL/JSON Path 校验器。
 *
 * 各数据库后端映射：
 *
 * | 操作     | SQLite                | PostgreSQL                    | MySQL                       |
 * |---------|----------------------|-------------------------------|-----------------------------|
 * | extract | json_extract          | #> (text[])                   | JSON_EXTRACT                |
 * | set     | json_set + json()     | jsonb_set + ::jsonb            | JSON_SET + CAST AS JSON      |
 * | insert  | json_insert + json()  | jsonb_insert + ::jsonb         | JSON_INSERT + CAST AS JSON   |
 * | remove  | json_remove           | #- (text[])                   | JSON_REMOVE                 |
 * | merge   | json_patch            | 参数化递归 CTE                 | JSON_MERGE_PATCH + CAST      |
 *
 * @module reldb-json
 */

import { sqlCommand } from './reldb-wasm.js'

// ─── 类型定义 ───

/**
 * JSON SQL 表达式结果
 *
 * 包含可嵌入 SQL 语句的表达式片段与对应参数列表。
 * 参数占位符统一使用 `?`，各 Provider 会在执行前自动转换。
 * @example
 * ```ts
 * import { type JsonSqlExpr, reldb } from '@h-ai/reldb'
 *
 * const expression: JsonSqlExpr = reldb.createJsonOps('postgresql').set('settings', '$.theme', 'dark')
 * void [expression.sql, expression.params]
 * ```
 */
export interface JsonSqlExpr {
  /** SQL 表达式片段（含 ? 占位符） */
  sql: string
  /** 参数列表（对应 ? 占位符，顺序与 sql 中出现顺序一致） */
  params: unknown[]
}

/**
 * JSON 操作接口
 *
 * 提供跨数据库统一的 JSON 路径操作 SQL 构建能力。
 * 所有方法返回 `JsonSqlExpr`，可嵌入 `reldb.sql.query` / `reldb.sql.execute` 等调用。
 *
 * 路径使用以下简单形式，建议以 `$` 开头：
 * - 对象字段：`$.key`、`$.key.subkey`
 * - 数组元素：`$[0]`、`$.items[1]`
 * @example
 * ```ts
 * import { type ReldbJsonOps, reldb } from '@h-ai/reldb'
 *
 * const json: ReldbJsonOps = reldb.createJsonOps('postgresql')
 * const patch = json.merge('settings', { theme: 'dark', obsolete: null })
 * void patch // 作为同一次 UPDATE 的 SQL 表达式执行，值在 params。
 * ```
 */
export interface ReldbJsonOps {
  /**
   * JSON 路径提取表达式
   *
   * 提取 JSON 列中指定路径的值，返回 JSON 类型的值。
   * 可用于 SELECT 列表、WHERE 条件或 ORDER BY。
   *
   * @param column - 列名（或 SQL 列表达式，开发者负责安全性，禁止传入用户输入）
   * @param path - JSON 路径（如 `$.status`、`$.user.name`、`$[0]`）
   * @returns SQL 表达式与参数
   * @example
   * ```ts
   * import { reldb } from '@h-ai/reldb'
   *
   * const expression = reldb.json.extract('settings', '$.theme')
   * void [expression.sql, expression.params]
   * ```
   */
  extract: (column: string, path: string) => JsonSqlExpr

  /**
   * JSON 路径设置表达式（创建或替换）
   *
   * 设置指定路径的值；PostgreSQL 要求父路径存在，其他后端按原生 JSON 函数处理缺失父路径。
   * 返回修改后的完整 JSON 值，通常用于 `UPDATE SET col = ...`。
   *
   * @param column - 列名（开发者负责安全性，禁止传入用户输入）
   * @param path - JSON 路径
   * @param value - 要设置的值（支持任意 JSON 兼容类型）
   * @returns SQL 表达式与参数
   * @example
   * ```ts
   * import { reldb } from '@h-ai/reldb'
   *
   * const expression = reldb.json.set('settings', '$.theme', 'dark')
   * const result = await reldb.sql.execute(`UPDATE users SET settings = ${expression.sql} WHERE id = ?`, [...expression.params, 'u1'])
   * if (!result.success) throw new Error(result.error.message)
   * ```
   */
  set: (column: string, path: string, value: unknown) => JsonSqlExpr

  /**
   * JSON 路径插入表达式（仅当路径不存在时）
   *
   * 使用后端原生插入语义：SQLite/MySQL 不覆盖已有值；PostgreSQL 对已有对象键报错，数组路径按 jsonb_insert 插入。
   * 返回修改后的完整 JSON 值。
   *
   * @param column - 列名（开发者负责安全性，禁止传入用户输入）
   * @param path - JSON 路径
   * @param value - 要插入的值
   * @returns SQL 表达式与参数
   * @example
   * ```ts
   * import { reldb } from '@h-ai/reldb'
   *
   * const expression = reldb.json.insert('settings', '$.newField', 'value')
   * const result = await reldb.sql.execute(`UPDATE users SET settings = ${expression.sql} WHERE id = ?`, [...expression.params, 'u1'])
   * if (!result.success) throw new Error(result.error.message)
   * ```
   */
  insert: (column: string, path: string, value: unknown) => JsonSqlExpr

  /**
   * JSON 路径删除表达式
   *
   * 从 JSON 列中移除指定路径对应的键或数组元素。
   * 返回删除后的完整 JSON 值。
   *
   * @param column - 列名（开发者负责安全性，禁止传入用户输入）
   * @param path - JSON 路径
   * @returns SQL 表达式与参数
   * @example
   * ```ts
   * import { reldb } from '@h-ai/reldb'
   *
   * const expression = reldb.json.remove('settings', '$.obsolete')
   * const result = await reldb.sql.execute(`UPDATE users SET settings = ${expression.sql} WHERE id = ?`, [...expression.params, 'u1'])
   * if (!result.success) throw new Error(result.error.message)
   * ```
   */
  remove: (column: string, path: string) => JsonSqlExpr

  /**
   * JSON 合并/补丁表达式（RFC 7396 Merge Patch）
   *
   * 将 patch 对象合并到 JSON 列：
   * - patch 中存在的键：覆盖原值
   * - patch 中值为 null 的键：删除原键
   * - patch 中不存在的键：保持不变
   *
   * 返回合并后的完整 JSON 值，通常用于 `UPDATE SET col = ...`。
   *
   * @param column - 列名（开发者负责安全性，禁止传入用户输入）
   * @param patch - 要合并的 JSON 对象
   * @returns SQL 表达式与参数
   * @example
   * ```ts
   * import { reldb } from '@h-ai/reldb'
   *
   * const expression = reldb.json.merge('settings', { theme: 'dark', obsolete: null })
   * const result = await reldb.sql.execute(`UPDATE users SET settings = ${expression.sql} WHERE id = ?`, [...expression.params, 'u1'])
   * if (!result.success) throw new Error(result.error.message)
   * ```
   */
  merge: (column: string, patch: Record<string, unknown>) => JsonSqlExpr
}

// ─── 路径解析工具 ───

/**
 * 解析 JSON Path 为路径段数组
 *
 * 将 `$.key.subkey[0]` 格式的路径解析为 `['key', 'subkey', '0']`。
 *
 * @param path - JSON 路径（以 `$` 开头）
 * @returns 路径段数组
 * @example
 * ```ts
 * import { reldb } from '@h-ai/reldb'
 *
 * void reldb.parseJsonPath('$.items[0].name') // ['items', '0', 'name']
 * ```
 */
export function parseJsonPath(path: string): string[] {
  return sqlCommand('path', path)
}

// ─── 工厂函数 ───

/**
 * 创建指定数据库类型的 JSON 操作实例
 *
 * @param dbType - 数据库类型（来自 `reldb.config?.type`）
 * @returns JSON 操作实例
 * @example
 * ```ts
 * import { reldb } from '@h-ai/reldb'
 *
 * const sqlite = reldb.createJsonOps('sqlite')
 * const expression = sqlite.extract('settings', '$.theme')
 * void expression
 * ```
 */
export function createJsonOps(dbType: 'sqlite' | 'postgresql' | 'mysql'): ReldbJsonOps {
  return {
    extract: (column, path) => sqlCommand('extract', dbType, column, path),
    set: (column, path, value) => sqlCommand('set', dbType, column, path, JSON.stringify(value)),
    insert: (column, path, value) => sqlCommand('insert', dbType, column, path, JSON.stringify(value)),
    remove: (column, path) => sqlCommand('remove', dbType, column, path),
    merge: (column, patch) => sqlCommand('merge', dbType, column, patch),
  }
}
