//! 绑定到当前模块或事务的操作。单次查询期间不重新选择连接或方言。
#![allow(non_snake_case)]
use crate::{
    Dialect, ExecuteResult, HaiReldbError as Error, PaginatedResult, PaginationOptions, QueryRow,
    Sql, SqlValue, TransactionSql,
    providers::{Session, with_connection},
    reldb,
};
use hai_core::HaiResult;

#[derive(Clone, Copy)]
pub(crate) struct Target<'a>(pub Option<&'a TransactionSql<'static>>);
impl Target<'_> {
    pub(crate) fn run<T>(
        self,
        work: impl FnOnce(&mut dyn Session) -> HaiResult<T>,
    ) -> HaiResult<T> {
        match self.0 {
            Some(tx) => tx.run(work),
            None => with_connection(work),
        }
    }
    pub(crate) fn atomic<T>(
        self,
        work: impl FnOnce(&mut dyn Session) -> HaiResult<T>,
    ) -> HaiResult<T> {
        if self.0.is_some() {
            self.run(work)
        } else {
            reldb.tx.wrapResult(|tx| tx.run(work))
        }
    }
}

/// 分页查询。SQL 是可信模板，业务值放在 params 中。
#[derive(Default, Clone, Copy)]
pub struct PaginationQueryOptions<'a> {
    /// 不含结尾分号与分页子句的 SELECT。
    pub sql: &'a str,
    /// 与问号数量和顺序匹配。
    pub params: &'a [SqlValue],
    /// 页码、页大小与可选上限。
    pub pagination: PaginationOptions,
}

pub(crate) fn count(row: Option<QueryRow>) -> HaiResult<u64> {
    let Some(row) = row else { return Ok(0) };
    let field = crate::pagination::COUNT_FIELDS
        .iter()
        .find_map(|k| row.get(*k))
        .or_else(|| row.values().next());
    match field {
        Some(SqlValue::Integer(n)) => u64::try_from(*n).map_err(|_| Error::QUERY_FAILED),
        Some(SqlValue::Text(n)) => n.parse().map_err(|_| Error::QUERY_FAILED),
        Some(SqlValue::Null) | None => Ok(0),
        _ => Err(Error::QUERY_FAILED),
    }
}

pub(crate) fn page(
    session: &mut dyn Session,
    options: PaginationQueryOptions<'_>,
) -> HaiResult<PaginatedResult<QueryRow>> {
    let normalized = reldb.pagination.normalize(options.pagination);
    if ![normalized.limit, normalized.offset]
        .iter()
        .all(|v| v.fract() == 0. && (0.0..=9_007_199_254_740_991.).contains(v))
        || normalized.limit < 1.0
    {
        return Err(Error::CONFIG_ERROR);
    }
    let [total_sql, data_sql] = reldb.pagination.queries(options.sql);
    let total = count(session.get(&total_sql, options.params)?)?;
    let mut params = Vec::with_capacity(options.params.len() + 2);
    params.extend_from_slice(options.params);
    params.extend([
        (normalized.limit as i64).into(),
        (normalized.offset as i64).into(),
    ]);
    let items = session.query(&data_sql, &params)?;
    Ok(reldb.pagination.build(items, total, normalized))
}

impl Sql {
    /// 总数查询与数据查询使用同一连接，空页保留总数。
    pub fn queryPage(
        &self,
        options: PaginationQueryOptions<'_>,
    ) -> HaiResult<PaginatedResult<QueryRow>> {
        with_connection(|session| page(session, options))
    }
}

impl TransactionSql<'static> {
    /// 可读取当前事务内未提交的数据。
    pub fn queryPage(
        &self,
        options: PaginationQueryOptions<'_>,
    ) -> HaiResult<PaginatedResult<QueryRow>> {
        self.run(|session| page(session, options))
    }
    /// 创建绑定到本事务的 CRUD 入口。
    pub fn crud(&self) -> crate::CrudManager<'_> {
        crate::CrudManager(Target(Some(self)))
    }
    /// 在事务连接执行结构操作，数据库的隐式提交规则仍适用。
    pub fn ddl(&self) -> crate::DdlOperations<'_> {
        crate::DdlOperations(Target(Some(self)))
    }
}

/// 已初始化的数据库类型。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ActiveConfig {
    /// 不包含连接字符串、凭据或驱动私有数据。
    pub r#type: Dialect,
}

impl crate::Reldb {
    /// 读取当前数据库类型。
    pub fn config(&self) -> Option<ActiveConfig> {
        with_connection(|db| {
            Ok(ActiveConfig {
                r#type: db.dialect(),
            })
        })
        .ok()
    }
}

/// 事务内和普通连接共用的 SQL 返回类型。
pub(crate) fn execute_ddl(db: &mut dyn Session, sql: &str) -> HaiResult<ExecuteResult> {
    db.execute(sql, &[]).map_err(|_| Error::DDL_FAILED)
}
