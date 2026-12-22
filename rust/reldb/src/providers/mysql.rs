//! MySQL 预处理语句适配。普通操作和事务共用 Queryable，禁止插值拼接业务值。
use super::Session;
use crate::{ExecuteResult, HaiReldbError as Error, QueryRow, SqlValue};
use hai_core::{HaiError, HaiResult};
use mysql::{Row, Statement, Value, prelude::Queryable};

pub(super) struct Mysql<'a, Q>(pub &'a mut Q);

fn error(e: mysql::Error) -> HaiError {
    if let mysql::Error::MySqlError(driver) = e {
        return match driver.code {
            1062 => Error::DUPLICATE_ENTRY,
            1213 => Error::DEADLOCK,
            1205 => Error::TIMEOUT,
            1048 | 1451 | 1452 | 3819 => Error::CONSTRAINT_VIOLATION,
            _ => Error::QUERY_FAILED,
        };
    }
    Error::QUERY_FAILED
}

fn bind(params: &[SqlValue]) -> Vec<Value> {
    params
        .iter()
        .map(|v| match v {
            SqlValue::Null => Value::NULL,
            SqlValue::Integer(n) => Value::Int(*n),
            SqlValue::Real(n) => Value::Double(*n),
            SqlValue::Boolean(b) => Value::Int(i64::from(*b)),
            SqlValue::Text(s) => Value::Bytes(s.as_bytes().to_vec()),
            SqlValue::Blob(b) => Value::Bytes(b.clone()),
        })
        .collect()
}

fn row(row: Row) -> HaiResult<QueryRow> {
    let columns = row.columns();
    columns
        .iter()
        .zip(row.unwrap())
        .map(|(column, value)| {
            let item = match value {
                Value::NULL => SqlValue::Null,
                Value::Int(n) => n.into(),
                Value::UInt(n) => i64::try_from(n).map_err(|_| Error::QUERY_FAILED)?.into(),
                Value::Float(n) => SqlValue::Real(n.into()),
                Value::Double(n) => n.into(),
                Value::Bytes(b) if column.character_set() == 63 => b.into(),
                Value::Bytes(b) => String::from_utf8(b)
                    .map_err(|_| Error::QUERY_FAILED)?
                    .into(),
                Value::Date(y, m, d, h, min, s, us) => {
                    format!("{y:04}-{m:02}-{d:02} {h:02}:{min:02}:{s:02}.{us:06}").into()
                }
                Value::Time(neg, days, h, min, s, us) => format!(
                    "{}{:02}:{min:02}:{s:02}.{us:06}",
                    if neg { "-" } else { "" },
                    u64::from(days) * 24 + u64::from(h)
                )
                .into(),
            };
            Ok((column.name_str().into_owned(), item))
        })
        .collect()
}

impl<Q: Queryable> Mysql<'_, Q> {
    fn prepare(&mut self, sql: &str, params: &[SqlValue], rows: bool) -> HaiResult<Statement> {
        let stmt = self.0.prep(sql).map_err(error)?;
        if stmt.columns().is_empty() == rows || usize::from(stmt.num_params()) != params.len() {
            return Err(Error::QUERY_FAILED);
        }
        Ok(stmt)
    }
}
impl<Q: Queryable> Session for Mysql<'_, Q> {
    fn dialect(&self) -> crate::Dialect {
        crate::Dialect::Mysql
    }

    fn query(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Vec<QueryRow>> {
        let stmt = self.prepare(sql, params, true)?;
        self.0
            .exec::<Row, _, _>(stmt, bind(params))
            .map_err(error)?
            .into_iter()
            .map(row)
            .collect()
    }
    fn get(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Option<QueryRow>> {
        let stmt = self.prepare(sql, params, true)?;
        self.0
            .exec_first(stmt, bind(params))
            .map_err(error)?
            .map(row)
            .transpose()
    }
    fn execute(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<ExecuteResult> {
        let stmt = self.prepare(sql, params, false)?;
        let result = self.0.exec_iter(stmt, bind(params)).map_err(error)?;
        Ok(ExecuteResult {
            changes: usize::try_from(result.affected_rows()).map_err(|_| Error::QUERY_FAILED)?,
            lastInsertRowid: i64::try_from(result.last_insert_id().unwrap_or_default())
                .map_err(|_| Error::QUERY_FAILED)?,
        })
    }
}
