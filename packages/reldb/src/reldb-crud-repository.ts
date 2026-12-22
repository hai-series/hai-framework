/**
 * @h-ai/reldb — CRUD 仓库基类
 *
 * 提供 `BaseReldbCrudRepository` 抽象基类，供业务仓库继承复用。
 * @module reldb-crud-repository
 */

import type { HaiResult, PaginatedResult } from '@h-ai/core'
import type { ReldbConfig } from './reldb-config.js'

import type {
  BaseReldbCrudRepositoryConfig,
  CrudPageOptions,
  CrudQueryOptions,
  DmlOperations,
  DmlWithTxOperations,
  ExecuteResult,
  QueryRow,
  ReldbCrudCountOptions,
  ReldbCrudFieldDefinition,
  ReldbCrudRepository,
  ReldbFunctions,
  ReldbTableDef,
} from './reldb-types.js'
import { core } from '@h-ai/core'
import { executeUpsert } from './reldb-crud-kernel.js'
import { reldbM } from './reldb-i18n.js'
import { HaiReldbError } from './reldb-types.js'
import { sqlCommand } from './reldb-wasm.js'

/**
 * Rust 编译的字段映射。序号引用当前仓库的定义，宿主不复制行值或回调。
 * @example 模块内部上下文
 * ```ts
 * function selected(plan: FieldPlan) { return plan.select }
 * ```
 */
interface FieldPlan {
  codecs: {
    read: 'boolean' | 'date' | 'json' | 'pass'
    write: 'pass' | 'json' | Record<ReldbConfig['type'], 'bit' | 'boolean' | 'date' | 'milliseconds'>
    normalizeDefault?: boolean
  }[]
  select: number[]
  create: { index: number }[]
  steps: Record<'create' | 'update', {
    index: number
    sources: ('input' | 'generate' | 'now' | 'default')[]
    when?: 'changed' | 'upsert'
  }[]>
  updateColumns: string[]
}

/**
 * CRUD 仓库基类
 *
 * 提供通用的单表 CRUD 操作封装，业务仓库可继承该类实现自定义逻辑。
 *
 * 核心能力：
 * - 自动建表（默认开启，可通过 `createTableIfNotExists: false` 关闭）
 * - 字段级别的权限控制（select / create / update 分别配置）
 * - 自动填充主键、createdAt、updatedAt
 * - 跨数据库类型值转换（BOOLEAN / TIMESTAMP / JSON）
 * - 支持事务上下文（所有方法均接受可选 tx 参数）
 * @example
 * ```ts
 * import { BaseReldbCrudRepository, type ReldbFunctions } from '@h-ai/reldb'
 *
 * type User = { id: string, name: string }
 * class Users extends BaseReldbCrudRepository<User> {
 *   constructor(db: ReldbFunctions) {
 *     super(db, { table: 'users', fields: [
 *       { fieldName: 'id', columnName: 'id', def: { type: 'TEXT', primaryKey: true }, select: true, create: true, update: false },
 *       { fieldName: 'name', columnName: 'name', def: { type: 'TEXT' }, select: true, create: true, update: true },
 *     ] })
 *   }
 * }
 * async function create(db: ReldbFunctions) { // db 已初始化。
 *   const result = await new Users(db).create({ name: 'Alice' })
 *   if (!result.success) throw new Error(result.error.message)
 *   return result.data
 * }
 * ```
 */
export abstract class BaseReldbCrudRepository<TItem> implements ReldbCrudRepository<TItem> {
  /** 底层 CRUD 仓库实例（基于 reldb-crud-kernel 创建） */
  protected readonly crud: ReldbCrudRepository<TItem>
  /** 数据库服务对象 */
  protected readonly db: ReldbFunctions
  /** 字段定义列表 */
  private readonly fields: ReldbCrudFieldDefinition[]
  /** 字段映射在构造阶段编译一次。 */
  private readonly plan: FieldPlan
  /** 主键列名（数据库侧） */
  private readonly idColumn: string
  /** 主键生成器 */
  private readonly generateId?: () => string | number
  /** 当前时间提供者（默认 Date.now） */
  private readonly nowProvider: () => number
  /** 初始化 Promise（自动建表等） */
  private readonly initPromise: Promise<HaiResult<void>>
  /** 表名 */
  private readonly table: string
  /** 当前数据库类型（延迟读取，确保获取初始化后的值） */
  private get dbType(): ReldbConfig['type'] {
    return this.db.config!.type
  }

  /**
   * 创建 BaseReldbCrudRepository
   *
   * 初始化字段映射、构建表结构（默认自动建表）并配置底层 CRUD 仓库。
   *
   * @param db - 数据库服务对象
   * @param config - BaseReldbCrudRepository 配置（表名、字段定义、主键策略等）
   */
  protected constructor(db: ReldbFunctions, config: BaseReldbCrudRepositoryConfig<TItem>) {
    this.db = db
    this.table = config.table
    this.fields = config.fields
    this.idColumn = config.idColumn ?? 'id'
    this.plan = sqlCommand<FieldPlan>('fields', this.idColumn, config.fields, config.idField)
    this.generateId = config.generateId ?? this.defaultIdGenerator()
    this.nowProvider = config.nowProvider ?? (() => Date.now())

    // 构建表结构定义并按需创建表（默认开启）
    const tableDef = this.buildReldbTableDef(config.fields)
    const createTable = config.createTableIfNotExists !== false
      ? this.db.ddl.createTable(config.table, tableDef, true)
      : Promise.resolve(core.ok(undefined))

    this.initPromise = createTable

    this.crud = this.db.crud.table<TItem>({
      table: config.table,
      idColumn: this.idColumn,
      select: this.plan.select.map(index => this.fields[index].columnName),
      createColumns: this.plan.create.map(({ index }) => this.fields[index].columnName),
      updateColumns: this.plan.updateColumns,
      mapRow: (row: Record<string, unknown>) => this.mapRow(row),
      get dbType() { return db.config!.type },
    })
  }

  /**
   * 获取 SQL 操作对象（自动选择 reldb.sql 或 tx）
   *
   * 当传入事务句柄时，自动使用事务内 DataOperations；否则使用 reldb.sql。
   *
   * @param tx - 可选事务句柄
   * @returns DataOperations 实例
   */
  protected sql(tx?: DmlWithTxOperations): DmlOperations {
    return tx ?? this.db.sql
  }

  /**
   * 生成默认主键生成器
   *
   * 在运行环境支持 `crypto.randomUUID` 时返回 UUID 生成函数，否则返回 undefined。
   */
  private defaultIdGenerator(): (() => string | number) | undefined {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      // 浏览器或 Node 环境支持 UUID
      return () => crypto.randomUUID()
    }
    // 无可用生成器时交由上层提供或数据库自增
    return undefined
  }

  /**
   * 构建表结构定义
   *
   * @param fields - 字段定义列表
   * @returns 表结构定义
   */
  private buildReldbTableDef(fields: ReldbCrudFieldDefinition[]): ReldbTableDef {
    return Object.fromEntries(fields.map(({ columnName, def }, index) => {
      if (!this.plan.codecs[index].normalizeDefault)
        return [columnName, def]
      const defaultValue = this.toDbValue(def.defaultValue, index)
      return [
        columnName,
        { ...def, defaultValue },
      ]
    }))
  }

  /** 保留驱动对象，按字段计划转换宿主的 Date、JSON 与布尔值。 */
  private fromDbValue(value: unknown, index: number): unknown {
    if (value === null || value === undefined)
      return undefined
    switch (this.plan.codecs[index].read) {
      case 'boolean':
        return Boolean(value)
      case 'date': {
        if (value instanceof Date)
          return value
        if (typeof value === 'number')
          return new Date(value)
        const ms = Date.parse(String(value))
        return Number.isNaN(ms)
          ? undefined
          : new Date(ms)
      }
      case 'json':
        if (typeof value === 'string') {
          try {
            return JSON.parse(value) as unknown
          }
          catch {
            return undefined
          }
        }
    }
    return value
  }

  /** 写入参数留在驱动侧，方言差异由 Rust 一次性编译成指令。 */
  private toDbValue(value: unknown, index: number): unknown {
    if (value === undefined || value === null)
      return value
    const { write } = this.plan.codecs[index]
    const codec = typeof write === 'string'
      ? write
      : write[this.dbType]
    switch (codec) {
      case 'boolean': return Boolean(value)
      case 'bit': return Number(Boolean(value))
      case 'date': return typeof value === 'number'
        ? new Date(value)
        : value
      case 'milliseconds': {
        if (value instanceof Date)
          return value.getTime()
        if (typeof value === 'number')
          return value
        const ms = Date.parse(String(value))
        return Number.isNaN(ms)
          ? value
          : ms
      }
      case 'json': return typeof value === 'string'
        ? value
        : JSON.stringify(value)
      case 'pass': return value
    }
  }

  /** 用自有属性写入映射后的业务字段。 */
  private mapRow(row: QueryRow): TItem {
    return Object.fromEntries(this.plan.select.map((index) => {
      const field = this.fields[index]
      return [
        field.fieldName,
        this.fromDbValue(row[field.columnName], index),
      ]
    })) as TItem
  }

  /**
   * 按 Rust 编译的顺序取值，直接传递 JS 值和用户生成器的返回值。
   * 只有 undefined 表示未提供，显式 null 不得被后续来源替换。
   */
  private bindPayload(data: Record<string, unknown>, operation: 'create' | 'update', upsert = false): Record<string, unknown> {
    const payload: Record<string, unknown> = {}
    const now = this.nowProvider()
    let changed = false
    for (const step of this.plan.steps[operation]) {
      if ((step.when === 'changed' && !changed) || (step.when === 'upsert' && !upsert))
        continue
      const field = this.fields[step.index]
      for (const source of step.sources) {
        let value: unknown
        switch (source) {
          case 'input':
            value = data[field.fieldName]
            break
          case 'generate':
            value = this.generateId?.()
            break
          case 'now':
            value = now
            break
          case 'default':
            value = field.def.defaultValue
            break
        }
        if (value !== undefined) {
          payload[field.columnName] = this.toDbValue(value, step.index)
          changed = true
          break
        }
      }
    }
    return payload
  }

  /**
   * 等待初始化完成（自动建表等）
   *
   * 内置 CRUD 方法均已在执行前调用；自定义方法若通过 `this.sql()` 直接执行原始
   * SQL（尤其是写操作或在事务中），应先 `await this.ensureReady()` 以避免表尚未
   * 建好时（例如刚 dropTable 后、或后端建表较慢时）产生「表不存在」的竞态失败。
   *
   * @returns 初始化结果
   */
  protected async ensureReady(): Promise<HaiResult<void>> {
    const result = await this.initPromise
    if (!result.success) {
      // 透传初始化失败结果
      return result
    }
    return core.ok(undefined)
  }

  /** 验证框架仓库使用当前字段定义，结构不符时停止发布仓库。 */
  protected async ensureSchema(): Promise<HaiResult<void>> {
    const ready = await this.ensureReady()
    if (!ready.success)
      return ready
    const columns = await this.db.schemaColumns(this.table)
    if (!columns.success)
      return columns
    if (!sqlCommand<boolean>('schema', this.table, this.fields.map(field => field.columnName), columns.data)) {
      return core.err(HaiReldbError.DDL_FAILED, reldbM('reldb_schemaMismatch', {
        params: { table: this.table },
      }))
    }
    return core.ok(undefined)
  }

  /**
   * 创建单条记录
   *
   * 自动处理主键生成、createdAt/updatedAt 填充、字段类型转换。
   *
   * @param data - 业务字段与值的映射
   * @param tx - 可选事务句柄
   * @returns 插入结果（含 changes、lastInsertRowid）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.create({ name: 'Alice' })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async create(data: Record<string, unknown>, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<ExecuteResult>
    }
    const payload = this.bindPayload(data, 'create')
    if (Object.keys(payload).length === 0) {
      // 无可写入字段时返回配置错误
      return core.err(HaiReldbError.CONFIG_ERROR, reldbM('reldb_crudEmptyPayload'))
    }
    return this.crud.create(payload, tx)
  }

  /**
   * 批量创建记录
   *
   * 每条记录均按 Rust 的创建步骤取值，然后以 batch 方式写入。
   *
   * @param items - 待插入的业务数据数组
   * @param tx - 可选事务句柄
   * @returns 批量插入结果
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.createMany([{ name: 'Alice' }, { name: 'Bob' }])
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async createMany(items: Array<Record<string, unknown>>, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<void>
    }
    const payloads = items.map(item => this.bindPayload(item, 'create'))
    return this.crud.createMany(payloads, tx)
  }

  /**
   * 创建或更新单条记录（upsert）
   *
   * 主键存在时更新可更新字段，否则插入新记录。
   * 自动处理主键生成、createdAt/updatedAt 填充、字段类型转换。
   * 更新时仅写入用户显式提供的可更新字段，不会用默认值覆盖已有数据。
   *
   * ### 为什么不复用 this.crud.createOrUpdate（kernel）
   *
   * Kernel 的 createOrUpdate 从 INSERT 负载取 UPDATE 值，两者共享同一组数据。
   * 但 Repository 层的 INSERT 负载和
   * UPDATE 负载语义不同：
   *
   * - **INSERT 负载**：包含自动生成的主键、createdAt、updatedAt、
   *   字段默认值（如 `status: 'active'`）等应用层填充值。
   * - **UPDATE 负载**：仅包含用户显式传入的可更新字段 + updatedAt，
   *   不包含 createdAt（避免覆盖原始创建时间）、不包含应用默认值（避免覆盖已有数据）。
   *
   * 若复用 kernel，冲突更新时会将 INSERT 的 createdAt、默认值等一并写入，破坏已有记录。
   * 因此 Repository 自行构建两份独立负载，使用 `col = ?` 参数化占位分别传入 INSERT 值
   * 和 UPDATE 值，通过 this.sql(tx).execute() 直接执行。
   *
   * @param data - 业务字段与值的映射
   * @param tx - 可选事务句柄
   * @returns 执行结果（含 changes）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.createOrUpdate({ id: 'u1', name: 'Alice' })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async createOrUpdate(data: Record<string, unknown>, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<ExecuteResult>
    }

    const dbType = this.dbType

    const createPayload = this.bindPayload(data, 'create', true)
    if (Object.keys(createPayload).length === 0) {
      return core.err(HaiReldbError.CONFIG_ERROR, reldbM('reldb_crudEmptyPayload'))
    }

    // 创建时的字段默认值不能覆盖已有数据，更新部分使用独立的参数对象。
    return executeUpsert(this.sql(tx), { table: this.table, idColumn: this.idColumn, dbType }, createPayload, this.bindPayload(data, 'update'), tx ? undefined : this.db.tx.wrapResult)
  }

  /**
   * 根据主键查找单条记录
   *
   * @param id - 主键值
   * @param tx - 可选事务句柄
   * @returns 业务模型对象或 null（未找到）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.findById('u1')
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async findById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<TItem | null>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<TItem | null>
    }
    return this.crud.findById(id, tx)
  }

  /**
   * 根据主键获取单条记录（必须存在）
   *
   * 与 findById 不同，当记录不存在时返回 RECORD_NOT_FOUND 错误。
   *
   * @param id - 主键值
   * @param tx - 可选事务句柄
   * @returns 业务模型对象（不存在时返回错误）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.getById('u1')
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async getById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<TItem>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<TItem>
    }
    return this.crud.getById(id, tx)
  }

  /**
   * 条件查询多条记录
   *
   * @param options - 查询条件（where、orderBy、limit、offset）
   * @param tx - 可选事务句柄
   * @returns 业务模型数组
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.findAll({ where: 'name = ?', params: ['Alice'] })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async findAll(options?: CrudQueryOptions, tx?: DmlWithTxOperations): Promise<HaiResult<TItem[]>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<TItem[]>
    }
    return this.crud.findAll(options, tx)
  }

  /**
   * 分页查询记录
   *
   * @param options - 分页查询条件（where、orderBy、pagination、overrides）
   * @param tx - 可选事务句柄
   * @returns 分页结果（含 items、total、page、pageSize）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.findPage({ pagination: { page: 1, pageSize: 10 }, orderBy: 'id ASC' })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async findPage(options: CrudPageOptions, tx?: DmlWithTxOperations): Promise<HaiResult<PaginatedResult<TItem>>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<PaginatedResult<TItem>>
    }
    return this.crud.findPage(options, tx)
  }

  /**
   * 根据主键更新记录
   *
   * 自动填充 updatedAt 字段。无可更新字段时返回 CONFIG_ERROR。
   *
   * @param id - 主键值
   * @param data - 待更新的业务字段
   * @param tx - 可选事务句柄
   * @returns 更新结果（含 changes）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.updateById('u1', { name: 'Bob' })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async updateById(id: unknown, data: Record<string, unknown>, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<ExecuteResult>
    }
    const payload = this.bindPayload(data, 'update')
    if (Object.keys(payload).length === 0) {
      // 无可更新字段时返回配置错误
      return core.err(HaiReldbError.CONFIG_ERROR, reldbM('reldb_crudEmptyPayload'))
    }
    return this.crud.updateById(id, payload, tx)
  }

  /**
   * 根据主键删除记录
   *
   * @param id - 主键值
   * @param tx - 可选事务句柄
   * @returns 删除结果（含 changes）
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.deleteById('u1')
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async deleteById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<ExecuteResult>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<ExecuteResult>
    }
    return this.crud.deleteById(id, tx)
  }

  /**
   * 统计符合条件的记录数
   *
   * @param options - 查询条件（where、params）
   * @param tx - 可选事务句柄
   * @returns 记录数
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.count({ where: 'name = ?', params: ['Alice'] })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async count(options?: ReldbCrudCountOptions, tx?: DmlWithTxOperations): Promise<HaiResult<number>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<number>
    }
    return this.crud.count(options, tx)
  }

  /**
   * 检查是否存在符合条件的记录
   *
   * @param options - 查询条件（where、params）
   * @param tx - 可选事务句柄
   * @returns 是否存在
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.exists({ where: 'name = ?', params: ['Alice'] })
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async exists(options?: ReldbCrudCountOptions, tx?: DmlWithTxOperations): Promise<HaiResult<boolean>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<boolean>
    }
    return this.crud.exists(options, tx)
  }

  /**
   * 根据主键检查记录是否存在
   *
   * @param id - 主键值
   * @param tx - 可选事务句柄
   * @returns 是否存在
   * @example
   * ```ts
   * import type { ReldbCrudRepository } from '@h-ai/reldb'
   *
   * async function use(repo: ReldbCrudRepository<{ id: string, name: string }>) {
   *   const result = await repo.existsById('u1')
   *   if (!result.success) throw new Error(result.error.message)
   *   return result.data
   * }
   * void use
   * ```
   */
  async existsById(id: unknown, tx?: DmlWithTxOperations): Promise<HaiResult<boolean>> {
    const ready = await this.ensureReady()
    if (!ready.success) {
      return ready as HaiResult<boolean>
    }
    return this.crud.existsById(id, tx)
  }
}
