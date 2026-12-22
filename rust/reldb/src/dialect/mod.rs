//! 纯 SQL 构造。连接、事务回调与查询结果不跨 WASM 边界。
pub mod catalog;
mod crud;
mod ddl;
mod diagnostics;
mod fields;
pub use crud::{Crud, CrudConfig, QueryOptions, WritePlan};
pub use diagnostics::{DIAGNOSTIC_FIELDS, DIAGNOSTIC_TEXT};
mod json;
mod postgres;

use crate::Reldb;
pub use ddl::Ddl;
pub use json::{JsonOps, JsonSqlExpr};

/// 支持的数据库方言。
#[derive(PartialEq, Eq, Clone, Copy, Debug)]
pub enum Dialect {
    /// SQLite。
    Sqlite,
    /// PostgreSQL。
    Postgres,
    /// MySQL。
    Mysql,
}

#[allow(non_snake_case)]
impl Reldb {
    /// 仅生成 SQL，不打开数据库。
    pub fn createDdl(&self, db: Dialect) -> Ddl {
        Ddl(db)
    }
    /// 生成针对不同数据库的参数化 JSON 操作。
    pub fn createJsonOps(&self, db: Dialect) -> JsonOps {
        JsonOps(db)
    }
}
