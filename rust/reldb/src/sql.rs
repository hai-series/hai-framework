//! 查询和事务使用同一套参数绑定及结果映射。

use crate::TransactionSql;
#[cfg(feature = "dialects")]
use crate::providers::Session;
use crate::{providers::with_connection, reldb};
use hai_core::HaiResult;
use std::collections::BTreeMap;

/// 通用绑定值和结果类型。保留 64 位整数、浮点数、字节和空值。
#[derive(Debug, Clone, PartialEq)]
pub enum SqlValue {
    /// SQL NULL。
    Null,
    /// 整数。
    Integer(i64),
    /// 浮点数。
    Real(f64),
    /// 文本。
    Text(String),
    /// 二进制。
    Blob(Vec<u8>),
    /// 布尔值。
    Boolean(bool),
}

macro_rules! value_from {
    ($kind:ident, $source:ty) => {
        impl From<$source> for SqlValue {
            fn from(value: $source) -> Self {
                Self::$kind(value.into())
            }
        }
    };
}
value_from!(Integer, i64);
value_from!(Integer, i32);
value_from!(Real, f64);
value_from!(Text, String);
value_from!(Text, &str);
value_from!(Blob, Vec<u8>);
value_from!(Boolean, bool);

/// 列名到结果的映射。
pub type QueryRow = BTreeMap<String, SqlValue>;

#[cfg(feature = "dialects")]
fn schema_columns(session: &mut dyn Session, table: &str) -> HaiResult<Vec<String>> {
    let (sql, name) = reldb.schemaColumnsQuery(session.dialect(), table)?;
    let parameter = name.map(SqlValue::from);
    session
        .query(&sql, parameter.as_slice())?
        .into_iter()
        .map(|mut row| match row.remove("name") {
            Some(SqlValue::Text(name)) => Ok(name),
            _ => Err(crate::HaiReldbError::QUERY_FAILED),
        })
        .collect()
}

#[cfg(feature = "dialects")]
impl crate::Reldb {
    /// 返回当前数据库的列名，表不存在时为空。数据库查询失败时保留原错误。
    #[allow(non_snake_case)]
    pub fn schemaColumns(&self, table: &str) -> HaiResult<Vec<String>> {
        with_connection(|session| schema_columns(session, table))
    }
}

/// 一条参数化批处理语句。
pub struct Statement<'a> {
    /// 单条 SQL，动态值使用 ? 占位。
    pub sql: &'a str,
    /// 按占位符顺序提供的值。
    pub params: &'a [SqlValue],
}

/// 对应 Node ExecuteResult，保留 64 位主键。
#[derive(Debug, PartialEq)]
#[allow(non_snake_case)]
pub struct ExecuteResult {
    /// 驱动报告的修改行数。
    pub changes: usize,
    /// 当前连接最近的插入行号，无对应值时为 0。
    pub lastInsertRowid: i64,
}

/// 普通 SQL 入口。
pub struct Sql(pub(crate) ());

impl Sql {
    /// 查询所有行。
    pub fn query(&self, sql: &str, params: &[SqlValue]) -> HaiResult<Vec<QueryRow>> {
        with_connection(|db| db.query(sql, params))
    }

    /// 仅读取首行，无结果时为 None。
    pub fn get(&self, sql: &str, params: &[SqlValue]) -> HaiResult<Option<QueryRow>> {
        with_connection(|db| db.get(sql, params))
    }

    /// 执行单条修改语句或 DDL。
    pub fn execute(&self, sql: &str, params: &[SqlValue]) -> HaiResult<ExecuteResult> {
        with_connection(|db| db.execute(sql, params))
    }

    /// 在单一事务中顺序执行，任一失败回滚整批。
    pub fn batch(&self, statements: &[Statement<'_>]) -> HaiResult<()> {
        reldb.tx.wrapResult(|tx| tx.batch(statements))
    }
}

impl TransactionSql<'_> {
    /// 在当前事务连接查询列名，包含尚未提交的表结构变化。
    #[cfg(feature = "dialects")]
    #[allow(non_snake_case)]
    pub fn schemaColumns(&self, table: &str) -> HaiResult<Vec<String>> {
        self.run(|db| schema_columns(db, table))
    }

    /// 读取事务内的行。
    pub fn query(&self, sql: &str, params: &[SqlValue]) -> HaiResult<Vec<QueryRow>> {
        self.run(|db| db.query(sql, params))
    }

    /// 读取事务内首行。
    pub fn get(&self, sql: &str, params: &[SqlValue]) -> HaiResult<Option<QueryRow>> {
        self.run(|db| db.get(sql, params))
    }

    /// 在当前事务中执行单条修改。
    pub fn execute(&self, sql: &str, params: &[SqlValue]) -> HaiResult<ExecuteResult> {
        self.run(|db| db.execute(sql, params))
    }

    /// 使用已有事务，不单独提交或创建嵌套事务。
    pub fn batch(&self, statements: &[Statement<'_>]) -> HaiResult<()> {
        for statement in statements {
            self.execute(statement.sql, statement.params)?;
        }
        Ok(())
    }
}
