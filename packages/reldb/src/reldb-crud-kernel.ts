/**
 * @h-ai/reldb — CRUD 抽象
 *
 * 提供基于单表的通用 CRUD 操作封装，支持在 reldb.sql 与事务 tx 中复用。
 * @module reldb-crud-kernel
 */

import type { HaiResult, PaginatedResult } from '@h-ai/core'
import type {
  CrudConfig,
  CrudPageOptions,
  CrudQueryOptions,
  DmlOperations,
  DmlWithTxOperations,
  ExecuteResult,
  QueryRow,
  ReldbCrudCountOptions,
  ReldbCrudRepository,
  TxManager,
} from './reldb-types.js'
import { core } from '@h-ai/core'
import { reldbM } from './reldb-i18n.js'
import { upsertAction } from './reldb-identifier.js'
import { parseCount } from './reldb-pagination.js'
import { validateIdentifier, validateIdentifiers } from './reldb-security.js'
import { HaiReldbError } from './reldb-types.js'

import { sqlCommand } from './reldb-wasm.js'

/**
 * 由 Rust 校验的语句和绑定顺序。更新列仅在单独提供更新参数时使用。
 * @example 模块内部上下文
 * ```ts
 * const write: WritePlan = { sql: 'INSERT INTO orders (id) VALUES (?)', columns: ['id'], updates: [], onDuplicate: null }
 * ```
 */
interface WritePlan {
  sql: string
  columns: string[]
  updates: string[]
  onDuplicate: string | null
}

function writePlan<T>(config: CrudConfig<T>, operation: string, data: Record<string, unknown>, updates?: Record<string, unknown>): HaiResult<WritePlan> {
  const { table, dbType, idColumn = 'id', createColumns, updateColumns } = config
  const keys = Object.keys(data ?? {})
  const result = sqlCommand<WritePlan | null>('crud', dbType, table, { idColumn, createColumns, updateColumns }, operation, {
    keys,
    updates: updates && Object.keys(updates),
    hasTarget: operation === 'createOrUpdate' && data?.[idColumn] != null,
  })
  if (!result)
    return core.err(HaiReldbError.CONFIG_ERROR, reldbM(keys.length ? 'reldb_crudNoValidColumns' : 'reldb_crudEmptyPayload'))
  return core.ok(result)
}

/**
 * 将 Rust 返回的参数位置映射到原始驱动值，保留 bigint、Date 和二进制对象。
 * @example 模块内部上下文
 * ```ts
 * async function save(ops: DmlOperations) {
 *   return executeUpsert(ops, { table: 'users', dbType: 'sqlite' }, { id: 1 })
 * }
 * ```
 */
export async function executeUpsert<T>(
  ops: DmlOperations,
  config: CrudConfig<T>,
  data: Record<string, unknown>,
  updates?: Record<string, unknown>,
  wrapResult?: TxManager['wrapResult'],
): Promise<HaiResult<ExecuteResult>> {
  const plan = writePlan(config, 'createOrUpdate', data, updates)
  if (!plan.success)
    return plan
  const { sql, columns, updates: names, onDuplicate } = plan.data
  const params = columns.map(column => data[column])
  const updateValues = names.map(column => (updates ?? data)[column])
  if (onDuplicate) {
    updateValues.push(data[config.idColumn ?? 'id'])
    return executeMysqlUpsert(ops, { sql, params }, { sql: onDuplicate, params: updateValues }, wrapResult)
  }
  return ops.execute(sql, [
    ...params,
    ...updateValues,
  ])
}

/**
 * MySQL 先尝试插入，仅在唯一键冲突时尝试更新指定目标。
 *
 * MySQL 的 ON DUPLICATE KEY UPDATE 可能更新其他唯一键匹配的记录。两步操作使用同一事务，
 * 影响行数由 MySQL 默认的 FOUND_ROWS 返回，目标行存在但值未变化时也算匹配。
 * @param ops - 已选定的 SQL 操作；已有事务时必须为该事务的操作。
 * @param insert - 普通 INSERT 及参数。
 * @param insert.sql - 参数化 INSERT 语句。
 * @param insert.params - 依照占位符顺序传入的 INSERT 值。
 * @param update - 按单列唯一目标定位的 UPDATE 及参数。
 * @param update.sql - 按单列唯一目标定位的参数化 UPDATE 语句。
 * @param update.params - 更新值及冲突目标值。
 * @param wrapResult - 普通连接创建事务的入口；调用方已有事务时省略。
 * @returns 插入或更新结果；冲突目标不存在时返回原始重复键错误。
 * @example 模块内部上下文
 * ```ts
 * function save(ops: DmlOperations) {
 *   return executeMysqlUpsert(ops, { sql: 'INSERT INTO users (id, name) VALUES (?, ?)', params: ['u1', 'Alice'] },
 *     { sql: 'UPDATE users SET name = ? WHERE id = ?', params: ['Alice', 'u1'] })
 * }
 * ```
 */
async function executeMysqlUpsert(
  ops: DmlOperations,
  insert: { sql: string, params: unknown[] },
  update: { sql: string, params: unknown[] },
  wrapResult?: TxManager['wrapResult'],
): Promise<HaiResult<ExecuteResult>> {
  const save = async (txOps: DmlOperations): Promise<HaiResult<ExecuteResult>> => {
    const inserted = await txOps.execute(insert.sql, insert.params)
    if (upsertAction('insert', inserted.success
      ? ''
      : String(inserted.error.code)) !== 'update') {
      return inserted
    }

    const updated = await txOps.execute(update.sql, update.params)
    return upsertAction('update', updated.success ? updated.data.changes : undefined) === 'inserted'
      ? inserted
      : updated
  }

  return wrapResult
    ? wrapResult(save)
    : save(ops)
}

// ─── CRUD 工厂 ───

/**
 * 创建一个所有方法均返回同一错误的 ReldbCrudRepository，用于配置校验失败时短路返回
 *
 * @param failedResult - 校验失败产生的
 * @returns 所有操作均返回 configError 的 ReldbCrudRepository
 */
function createFailReldbCrudRepository<TItem>(failedResult: HaiResult<never>): ReldbCrudRepository<TItem> {
  const failResult = <T>(): Promise<HaiResult<T>> => Promise.resolve(failedResult as HaiResult<T>)
  return {
    create: () => failResult(),
    createMany: () => failResult(),
    createOrUpdate: () => failResult(),
    findById: () => failResult(),
    getById: () => failResult(),
    findAll: () => failResult(),
    findPage: () => failResult(),
    updateById: () => failResult(),
    deleteById: () => failResult(),
    count: () => failResult(),
    exists: () => failResult(),
    existsById: () => failResult(),
  }
}

/**
 * 创建 CRUD 仓库
 *
 * @param ops - 数据操作接口（reldb.sql 或 tx）
 * @param config - CRUD 配置
 * @param wrapResult - MySQL 普通连接的事务入口；已经在事务内时省略。
 * @returns CRUD 仓库
 * @example 模块内部上下文
 * ```ts
 * function users(ops: DmlOperations) {
 *   return createCrud<{ id: string }>(ops, { table: 'users', dbType: 'postgresql', select: ['id'] })
 * }
 * ```
 */
export function createCrud<TItem>(
  ops: DmlOperations,
  config: CrudConfig<TItem>,
  wrapResult?: TxManager['wrapResult'],
): ReldbCrudRepository<TItem> {
  const table = config.table
  const idColumn = config.idColumn ?? 'id'
  const mapRow = config.mapRow ?? ((row: QueryRow) => row as TItem)
  const dbType = config.dbType

  // 校验表名与主键列名，防止标识符注入
  const tableValid = validateIdentifier(table)
  if (!tableValid.success) {
    return createFailReldbCrudRepository(tableValid)
  }
  const idColumnValid = validateIdentifier(idColumn)
  if (!idColumnValid.success) {
    return createFailReldbCrudRepository(idColumnValid)
  }
  // 校验 select / createColumns / updateColumns 列名
  if (config.select) {
    const selectValid = validateIdentifiers(config.select)
    if (!selectValid.success) {
      return createFailReldbCrudRepository(selectValid)
    }
  }
  if (config.createColumns) {
    const createColsValid = validateIdentifiers(config.createColumns)
    if (!createColsValid.success) {
      return createFailReldbCrudRepository(createColsValid)
    }
  }
  if (config.updateColumns) {
    const updateColsValid = validateIdentifiers(config.updateColumns)
    if (!updateColsValid.success) {
      return createFailReldbCrudRepository(updateColsValid)
    }
  }

  const meta = { idColumn, select: config.select }
  function query(operation: string, options: CrudQueryOptions = {}): string {
    return sqlCommand('crud', dbType, table, meta, operation, {
      where: options.where,
      orderBy: options.orderBy,
      limit: typeof options.limit === 'number',
      offset: typeof options.offset === 'number',
    })
  }

  /** 解析实际数据操作接口：传入事务时使用事务接口，否则使用 reldb.sql */
  const resolveOps = (tx?: DmlWithTxOperations): DmlOperations => tx ?? ops

  return {
    /**
     * 创建单条记录
     *
     * @param data - 列名与值的映射（会根据 createColumns 白名单过滤）
     * @param tx - 可选事务句柄
     * @returns 插入结果（含 changes、lastInsertRowid）
     */
    async create(data: Record<string, unknown>, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
      const plan = writePlan(config, 'create', data)
      if (!plan.success)
        return plan
      return resolveOps(tx).execute(plan.data.sql, plan.data.columns.map(column => data[column]))
    },

    /**
     * 批量创建记录
     *
     * 所有记录在同一 batch 中执行，任意一条失败则整体失败。
     *
     * @param items - 待插入的数据数组
     * @param tx - 可选事务句柄
     * @returns 批量插入结果
     */
    async createMany(items: Array<Record<string, unknown>>, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      if (!items?.length)
        return core.ok(undefined)
      const statements: Array<{ sql: string, params: unknown[] }> = []
      for (const item of items) {
        const plan = writePlan(config, 'create', item)
        if (!plan.success)
          return plan
        statements.push({
          sql: plan.data.sql,
          params: plan.data.columns.map(column => item[column]),
        })
      }
      return resolveOps(tx).batch(statements)
    },

    /**
     * 创建或更新单条记录（upsert）
     *
     * 主键冲突时更新 updateColumns 中存在的列，否则插入新记录。
     *
     * @param data - 列名与值的映射
     * @param tx - 可选事务句柄
     * @returns 执行结果（含 changes）
     */
    async createOrUpdate(data: Record<string, unknown>, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
      return executeUpsert(resolveOps(tx), config, data, undefined, tx ? undefined : wrapResult)
    },

    /**
     * 根据主键查找单条记录
     *
     * @param id - 主键值
     * @param tx - 可选事务句柄
     * @returns 记录对象或 null（未找到）
     */
    async findById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<TItem | null>> {
      const sql = query('findById')
      const result = await resolveOps(tx).get<QueryRow>(sql, [id])
      if (!result.success) {
        // 透传查询错误
        return result
      }
      // 未命中时返回 null
      return core.ok(result.data
        ? mapRow(result.data)
        : null)
    },

    /**
     * 根据主键获取单条记录（必须存在）
     *
     * 与 findById 不同，当记录不存在时返回 RECORD_NOT_FOUND 错误。
     *
     * @param id - 主键值
     * @param tx - 可选事务句柄
     * @returns 记录对象（不存在时返回错误）
     */
    async getById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<TItem>> {
      const findResult = await this.findById(id, tx)
      if (!findResult.success) {
        return findResult
      }
      if (findResult.data === null) {
        return core.err(HaiReldbError.RECORD_NOT_FOUND, reldbM('reldb_crudRecordNotFound', {
          params: {
            id: String(id),
          },
        }))
      }
      return core.ok(findResult.data)
    },

    /**
     * 条件查询多条记录
     *
     * @param options - 查询条件（where、orderBy、limit、offset）
     * @param tx - 可选事务句柄
     * @returns 记录数组
     */
    async findAll(options: CrudQueryOptions = {}, tx?: DmlWithTxOperations): Promise<HaiResult<TItem[]>> {
      const sql = query('findAll', options)
      const params = [
        ...(options.params ?? []),
      ]
      if (typeof options.limit === 'number')
        params.push(options.limit)
      if (typeof options.offset === 'number')
        params.push(options.offset)
      const result = await resolveOps(tx).query<QueryRow>(sql, params)
      if (!result.success) {
        // 透传查询错误
        return result
      }
      return core.ok(result.data.map(row => mapRow(row)))
    },

    /**
     * 分页查询记录
     *
     * @param options - 分页查询条件（where、orderBy、pagination、overrides）
     * @param tx - 可选事务句柄
     * @returns 分页结果（含 items、total、page、pageSize）
     */
    async findPage(options: CrudPageOptions, tx?: DmlWithTxOperations): Promise<HaiResult<PaginatedResult<TItem>>> {
      const sql = query('findAll', options)
      const pageResult = await resolveOps(tx).queryPage<QueryRow>({
        sql,
        params: options.params,
        pagination: options.pagination,
        overrides: options.overrides,
      })
      if (!pageResult.success) {
        // 透传分页查询错误
        return pageResult
      }
      return core.ok({
        ...pageResult.data,
        items: pageResult.data.items.map(row => mapRow(row)),
      })
    },

    /**
     * 根据主键更新记录
     *
     * 主键列不可更新，会自动排除。
     *
     * @param id - 主键值
     * @param data - 待更新的列值映射（会根据 updateColumns 白名单过滤）
     * @param tx - 可选事务句柄
     * @returns 更新结果（含 changes）
     */
    async updateById(id: unknown, data: Record<string, unknown>, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
      const plan = writePlan(config, 'updateById', data)
      if (!plan.success)
        return plan
      return resolveOps(tx).execute(plan.data.sql, [
        ...plan.data.columns.map(column => data[column]),
        id,
      ])
    },

    /**
     * 根据主键删除记录
     *
     * @param id - 主键值
     * @param tx - 可选事务句柄
     * @returns 删除结果（含 changes）
     */
    async deleteById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
      const sql = query('deleteById')
      return resolveOps(tx).execute(sql, [id])
    },

    /**
     * 统计符合条件的记录数
     *
     * @param options - 查询条件（where、params）
     * @param tx - 可选事务句柄
     * @returns 记录数
     */
    async count(options: ReldbCrudCountOptions = {}, tx?: DmlWithTxOperations): Promise<HaiResult<number>> {
      const sql = query('count', options)
      const result = await resolveOps(tx).get<QueryRow>(sql, options.params)
      if (!result.success) {
        // 透传查询错误
        return result
      }
      return core.ok(parseCount(result.data ?? null))
    },

    /**
     * 检查是否存在符合条件的记录
     *
     * @param options - 查询条件（where、params）
     * @param tx - 可选事务句柄
     * @returns 是否存在
     */
    async exists(options: ReldbCrudCountOptions = {}, tx?: DmlWithTxOperations): Promise<HaiResult<boolean>> {
      const sql = query('exists', options)
      const result = await resolveOps(tx).get<QueryRow>(sql, options.params)
      if (!result.success) {
        // 透传查询错误
        return result
      }
      // 只要命中一行即存在
      return core.ok(Boolean(result.data))
    },

    /**
     * 根据主键检查记录是否存在
     *
     * @param id - 主键值
     * @param tx - 可选事务句柄
     * @returns 是否存在
     */
    async existsById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<boolean>> {
      const sql = query('existsById')
      const result = await resolveOps(tx).get<QueryRow>(sql, [id])
      if (!result.success) {
        // 透传查询错误
        return result
      }
      return core.ok(Boolean(result.data))
    },
  }
}
