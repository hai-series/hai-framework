//! 可按需编译 SQL 构造、SQLite、MySQL 和 PostgreSQL 驱动。
//!
//! ```
//! use hai_reldb::reldb;
//! assert_eq!(reldb.validateIdentifier("orders"), Ok("orders"));
//! ```

mod transaction;
pub use transaction::{TransactionAction, UpsertAction};
mod pagination;
pub use pagination::{
    COUNT_FIELDS, NormalizedPagination, PaginatedResult, Pagination, PaginationOptions,
};
#[cfg(feature = "dialects")]
mod dialect;
#[cfg(feature = "dialects")]
pub use dialect::{
    Crud, CrudConfig, DIAGNOSTIC_FIELDS, DIAGNOSTIC_TEXT, Ddl, Dialect, JsonOps, JsonSqlExpr,
    QueryOptions, WritePlan, catalog,
};
mod runtime;
mod types;

pub use runtime::{Reldb, reldb};
pub use types::HaiReldbError;

#[cfg(feature = "sqlite")]
mod config;
#[cfg(feature = "sqlite")]
pub use config::SqliteConfig;
#[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
mod providers;
#[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
mod sql;
#[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
pub use providers::{DatabaseConfig, TransactionSql, Transactions};
#[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
pub use sql::{ExecuteResult, QueryRow, Sql, SqlValue, Statement};

#[cfg(all(
    feature = "dialects",
    any(feature = "sqlite", feature = "mysql", feature = "postgres")
))]
mod connection;

#[cfg(all(
    feature = "dialects",
    any(feature = "sqlite", feature = "mysql", feature = "postgres")
))]
mod repository;

#[cfg(all(
    feature = "dialects",
    any(feature = "sqlite", feature = "mysql", feature = "postgres")
))]
mod ddl;

#[cfg(all(
    feature = "dialects",
    any(feature = "sqlite", feature = "mysql", feature = "postgres")
))]
pub use connection::{ActiveConfig, PaginationQueryOptions};

#[cfg(all(
    feature = "dialects",
    any(feature = "sqlite", feature = "mysql", feature = "postgres")
))]
pub use repository::{CrudManager, CrudQueryOptions, Repository};

#[cfg(all(
    feature = "dialects",
    any(feature = "sqlite", feature = "mysql", feature = "postgres")
))]
pub use ddl::DdlOperations;
