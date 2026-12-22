//! PostgreSQL 先让驱动解析占位符目标类型，再绑定参数，避免有损整数转换。
use super::Session;
use crate::{ExecuteResult, HaiReldbError as Error, QueryRow, SqlValue, reldb};
use hai_core::{HaiError, HaiResult};
use postgres::{
    GenericClient, Row, Statement,
    types::{ToSql, Type},
};

pub(super) struct Pg<'a, C>(pub &'a mut C);
type Parameter = Box<dyn ToSql + Sync>;

fn error(e: postgres::Error) -> HaiError {
    match e.code().map(|c| c.code()) {
        Some("23505") => Error::DUPLICATE_ENTRY,
        Some("40P01") => Error::DEADLOCK,
        Some("57014") => Error::TIMEOUT,
        Some(code) if code.starts_with("23") => Error::CONSTRAINT_VIOLATION,
        _ => Error::QUERY_FAILED,
    }
}

fn bind(value: &SqlValue, ty: &Type) -> HaiResult<Parameter> {
    Ok(match (value, ty) {
        (SqlValue::Null, &Type::INT2) => Box::new(None::<i16>),
        (SqlValue::Null, &Type::INT4) => Box::new(None::<i32>),
        (SqlValue::Null, &Type::INT8) => Box::new(None::<i64>),
        (SqlValue::Null, &Type::FLOAT4) => Box::new(None::<f32>),
        (SqlValue::Null, &Type::FLOAT8) => Box::new(None::<f64>),
        (SqlValue::Null, &Type::BOOL) => Box::new(None::<bool>),
        (SqlValue::Null, &Type::BYTEA) => Box::new(None::<Vec<u8>>),
        (SqlValue::Null, _) => Box::new(None::<String>),
        (SqlValue::Integer(n), &Type::INT2) => {
            Box::new(i16::try_from(*n).map_err(|_| Error::QUERY_FAILED)?)
        }
        (SqlValue::Integer(n), &Type::INT4) => {
            Box::new(i32::try_from(*n).map_err(|_| Error::QUERY_FAILED)?)
        }
        (SqlValue::Integer(n), &Type::TEXT) => Box::new(n.to_string()),
        (SqlValue::Integer(n), _) => Box::new(*n),
        (SqlValue::Real(n), &Type::FLOAT4) => Box::new(*n as f32),
        (SqlValue::Real(n), _) => Box::new(*n),
        (SqlValue::Text(s), _) => Box::new(s.clone()),
        (SqlValue::Boolean(b), _) => Box::new(*b),
        (SqlValue::Blob(b), _) => Box::new(b.clone()),
    })
}

fn row(row: Row) -> HaiResult<QueryRow> {
    row.columns()
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let value = match *c.type_() {
                Type::BOOL => row
                    .try_get::<_, Option<bool>>(i)
                    .map_err(error)?
                    .map(SqlValue::Boolean),
                Type::INT2 => row
                    .try_get::<_, Option<i16>>(i)
                    .map_err(error)?
                    .map(|n| SqlValue::Integer(n.into())),
                Type::INT4 => row
                    .try_get::<_, Option<i32>>(i)
                    .map_err(error)?
                    .map(Into::into),
                Type::INT8 => row
                    .try_get::<_, Option<i64>>(i)
                    .map_err(error)?
                    .map(Into::into),
                Type::FLOAT4 => row
                    .try_get::<_, Option<f32>>(i)
                    .map_err(error)?
                    .map(|n| SqlValue::Real(n.into())),
                Type::FLOAT8 => row
                    .try_get::<_, Option<f64>>(i)
                    .map_err(error)?
                    .map(Into::into),
                Type::BYTEA => row
                    .try_get::<_, Option<Vec<u8>>>(i)
                    .map_err(error)?
                    .map(SqlValue::Blob),
                _ => row
                    .try_get::<_, Option<String>>(i)
                    .map_err(error)?
                    .map(SqlValue::Text),
            };
            Ok((c.name().to_owned(), value.unwrap_or(SqlValue::Null)))
        })
        .collect()
}

impl<C: GenericClient> Pg<'_, C> {
    fn prepare(
        &mut self,
        sql: &str,
        params: &[SqlValue],
        rows: bool,
    ) -> HaiResult<(Statement, Vec<Parameter>)> {
        let stmt = self
            .0
            .prepare(&reldb.convertPlaceholders(sql))
            .map_err(error)?;
        if stmt.columns().is_empty() == rows || stmt.params().len() != params.len() {
            return Err(Error::QUERY_FAILED);
        }
        let args = params
            .iter()
            .zip(stmt.params())
            .map(|(v, ty)| bind(v, ty))
            .collect::<HaiResult<_>>()?;
        Ok((stmt, args))
    }
}

impl<C: GenericClient> Session for Pg<'_, C> {
    fn dialect(&self) -> crate::Dialect {
        crate::Dialect::Postgres
    }

    fn query(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Vec<QueryRow>> {
        let (stmt, args) = self.prepare(sql, params, true)?;
        let args: Vec<_> = args.iter().map(Box::as_ref).collect();
        self.0
            .query(&stmt, &args)
            .map_err(error)?
            .into_iter()
            .map(row)
            .collect()
    }
    fn get(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Option<QueryRow>> {
        Ok(self.query(sql, params)?.into_iter().next())
    }
    fn execute(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<ExecuteResult> {
        let (stmt, args) = self.prepare(sql, params, false)?;
        let args: Vec<_> = args.iter().map(Box::as_ref).collect();
        let changes = self.0.execute(&stmt, &args).map_err(error)?;
        Ok(ExecuteResult {
            changes: usize::try_from(changes).map_err(|_| Error::QUERY_FAILED)?,
            lastInsertRowid: 0,
        })
    }
}
