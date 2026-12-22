//! 本地 SQLite 会话。自动回滚后禁止把剩余语句作为独立写入执行。
use super::{IN_OPERATION, Session};
use crate::{ExecuteResult, HaiReldbError as Error, QueryRow, SqlValue, SqliteConfig};
use hai_core::{HaiError, HaiResult};
use rusqlite::{
    CachedStatement, Connection, OpenFlags, OptionalExtension, Row, ffi,
    hooks::{AuthAction, AuthContext, Authorization},
    params_from_iter,
    types::{Assign, FromSql, FromSqlResult, ToSql, ValueRef},
};
use std::time::Duration;

impl ToSql for SqlValue {
    fn to_sql(&self, a: Assign<'_>) -> rusqlite::Result<()> {
        match self {
            Self::Null => ValueRef::Null,
            Self::Integer(v) => ValueRef::Integer(*v),
            Self::Real(v) => ValueRef::Real(*v),
            Self::Boolean(v) => ValueRef::Integer(i64::from(*v)),
            Self::Text(v) => ValueRef::Text(v.as_bytes()),
            Self::Blob(v) => ValueRef::Blob(v),
        }
        .to_sql(a)
    }
}

impl FromSql for SqlValue {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        Ok(match value {
            ValueRef::Null => Self::Null,
            ValueRef::Integer(v) => Self::Integer(v),
            ValueRef::Real(v) => Self::Real(v),
            ValueRef::Text(_) => Self::Text(value.as_str()?.to_owned()),
            ValueRef::Blob(v) => Self::Blob(v.to_vec()),
        })
    }
}

pub(super) struct Sqlite<'a>(pub &'a Connection, pub bool);
impl Sqlite<'_> {
    fn connection(&self) -> HaiResult<&Connection> {
        if self.1 && self.0.is_autocommit() {
            Err(Error::TRANSACTION_FAILED)
        } else {
            Ok(self.0)
        }
    }
}

pub(super) fn open(config: SqliteConfig) -> rusqlite::Result<Connection> {
    let flags = if config.readonly {
        OpenFlags::SQLITE_OPEN_READ_ONLY
    } else {
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE
    };
    let mut conn = Connection::open_with_flags(config.database, flags)?;
    let timeout = Duration::from_millis(crate::reldb.walBudget(0.0).into());
    conn.busy_timeout(timeout)?;
    conn.pragma_update(None, "foreign_keys", true)?;
    if config.walMode && !config.readonly {
        let started = std::time::Instant::now();
        let elapsed = || started.elapsed().as_secs_f64() * 1000.;
        loop {
            match conn.pragma_update(None, "journal_mode", "WAL") {
                Ok(()) => break,
                Err(error) => {
                    if error.sqlite_error_code() != Some(ffi::ErrorCode::DatabaseBusy) {
                        return Err(error);
                    }
                    let Some(delay) = crate::reldb.walRetry(b"SQLITE_BUSY", elapsed()) else {
                        return Err(error);
                    };
                    std::thread::sleep(Duration::from_millis(delay.into()));
                    let remaining = crate::reldb.walBudget(elapsed());
                    if remaining == 0 {
                        return Err(error);
                    }
                    conn.busy_timeout(Duration::from_millis(remaining.into()))?;
                }
            }
        }
        conn.busy_timeout(timeout)?;
    }
    // 由 SQLite 解析语句，避免用字符串前缀猜测带注释的事务控制语句。
    conn.authorizer(Some(|ctx: AuthContext<'_>| match ctx.action {
        AuthAction::Transaction { .. } | AuthAction::Savepoint { .. } if IN_OPERATION.get() => {
            Authorization::Deny
        }
        AuthAction::Attach { .. } | AuthAction::Detach { .. } => Authorization::Deny,
        _ => Authorization::Allow,
    }))?;
    Ok(conn)
}

fn query_error(error: rusqlite::Error) -> HaiError {
    match error.sqlite_error().map(|e| e.extended_code.get()) {
        Some(ffi::SQLITE_CONSTRAINT_PRIMARYKEY | ffi::SQLITE_CONSTRAINT_UNIQUE) => {
            Error::DUPLICATE_ENTRY
        }
        _ => Error::QUERY_FAILED,
    }
}

// 在首次执行前核对结果列。避免写入已经生效，调用方却得到错误或空结果。
fn prepare<'a>(
    db: &'a Connection,
    sql: &str,
    returns_rows: bool,
) -> HaiResult<CachedStatement<'a>> {
    let stmt = db.prepare_cached(sql).map_err(query_error)?;
    if (stmt.column_count() > 0) != returns_rows {
        return Err(Error::QUERY_FAILED);
    }
    Ok(stmt)
}

fn map_row(row: &Row<'_>) -> rusqlite::Result<QueryRow> {
    row.as_ref()
        .column_names()
        .enumerate()
        .map(|(i, name)| Ok((name.to_owned(), row.get(i)?)))
        .collect()
}

impl Session for Sqlite<'_> {
    #[cfg(feature = "dialects")]
    fn dialect(&self) -> crate::Dialect {
        crate::Dialect::Sqlite
    }

    fn query(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Vec<QueryRow>> {
        prepare(self.connection()?, sql, true)?
            .query_map(params_from_iter(params), map_row)
            .map_err(query_error)?
            .collect::<rusqlite::Result<_>>()
            .map_err(query_error)
    }

    fn get(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Option<QueryRow>> {
        prepare(self.connection()?, sql, true)?
            .query_row(params_from_iter(params), map_row)
            .optional()
            .map_err(query_error)
    }

    fn execute(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<ExecuteResult> {
        let changes = prepare(self.connection()?, sql, false)?
            .execute(params_from_iter(params))
            .map_err(query_error)?;
        Ok(ExecuteResult {
            changes,
            lastInsertRowid: self.connection()?.last_insert_rowid(),
        })
    }
}
