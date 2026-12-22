//! 模块拥有当前连接。全局操作串行，事务回调只能使用借用的会话。
#[cfg(feature = "mysql")]
mod mysql;
#[cfg(feature = "postgres")]
mod postgres;
#[cfg(feature = "sqlite")]
mod sqlite;

mod transactions;
pub use transactions::{TransactionSql, Transactions};

use crate::{ExecuteResult, HaiReldbError as Error, QueryRow, Reldb, SqlValue};
use hai_core::HaiResult;
use std::{
    cell::Cell,
    panic::{AssertUnwindSafe, catch_unwind},
    sync::{Mutex, MutexGuard},
};

pub(crate) trait Session {
    #[cfg(feature = "dialects")]
    fn dialect(&self) -> crate::Dialect;
    fn query(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Vec<QueryRow>>;
    fn get(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<Option<QueryRow>>;
    fn execute(&mut self, sql: &str, params: &[SqlValue]) -> HaiResult<ExecuteResult>;
}

/// 本地使用文件配置。远程数据库接收应用已经建立的驱动连接，保留其 TLS、认证和网络策略。
pub enum DatabaseConfig {
    /// 本地 SQLite。
    #[cfg(feature = "sqlite")]
    Sqlite(crate::SqliteConfig),
    /// 已连接的 PostgreSQL 客户端。
    #[cfg(feature = "postgres")]
    Postgres(Box<::postgres::Client>),
    /// 已连接的 MySQL 客户端。
    #[cfg(feature = "mysql")]
    Mysql(Box<::mysql::Conn>),
}

#[cfg(feature = "sqlite")]
impl From<crate::SqliteConfig> for DatabaseConfig {
    fn from(v: crate::SqliteConfig) -> Self {
        Self::Sqlite(v)
    }
}
#[cfg(feature = "postgres")]
impl From<::postgres::Client> for DatabaseConfig {
    fn from(v: ::postgres::Client) -> Self {
        Self::Postgres(Box::new(v))
    }
}
#[cfg(feature = "mysql")]
impl From<::mysql::Conn> for DatabaseConfig {
    fn from(v: ::mysql::Conn) -> Self {
        Self::Mysql(Box::new(v))
    }
}

enum Database {
    #[cfg(feature = "sqlite")]
    Sqlite(rusqlite::Connection),
    #[cfg(feature = "postgres")]
    Postgres(Box<::postgres::Client>),
    #[cfg(feature = "mysql")]
    Mysql(Box<::mysql::Conn>),
}

static CONNECTION: Mutex<Option<Database>> = Mutex::new(None);
thread_local! {
    static IN_OPERATION: Cell<bool> = const { Cell::new(false) };
}

// 若手动事务在用户 panic 展开中已成功回滚，std 仍会将互斥锁标为中毒。
// 此标志只在持有同一连接锁时读写，其他未知状态的连接直接丢弃。
static ROLLED_BACK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
fn recover(
    error: std::sync::PoisonError<MutexGuard<'static, Option<Database>>>,
) -> MutexGuard<'static, Option<Database>> {
    let mut guard = error.into_inner();
    if !ROLLED_BACK.swap(false, std::sync::atomic::Ordering::Relaxed) {
        guard.take();
    }
    CONNECTION.clear_poison();
    guard
}

fn lock() -> HaiResult<MutexGuard<'static, Option<Database>>> {
    if IN_OPERATION.get() {
        return Err(Error::TRANSACTION_FAILED);
    }
    Ok(CONNECTION.lock().unwrap_or_else(recover))
}

// 保留业务失败，避免用户回调 panic 导致连接锁中毒。事务会在回调外结束。
fn operation<T>(run: impl FnOnce() -> HaiResult<T>) -> HaiResult<T> {
    IN_OPERATION.set(true);
    let result = catch_unwind(AssertUnwindSafe(run));
    IN_OPERATION.set(false);
    result.unwrap_or(Err(Error::TRANSACTION_FAILED))
}

fn close(slot: &mut Option<Database>) -> HaiResult<()> {
    match slot.take() {
        #[cfg(feature = "sqlite")]
        Some(Database::Sqlite(db)) => {
            if let Err((db, _)) = db.close() {
                *slot = Some(Database::Sqlite(db));
                return Err(Error::CONNECTION_FAILED);
            }
        }
        #[cfg(feature = "postgres")]
        Some(Database::Postgres(db)) => db.close().map_err(|_| Error::CONNECTION_FAILED)?,
        #[cfg(feature = "mysql")]
        Some(Database::Mysql(db)) => drop(db),
        None => (),
    }
    Ok(())
}

impl Reldb {
    /// 初始化连接。生产环境需要共享状态时拒绝 SQLite，并保留既有连接。
    pub fn init(&self, config: impl Into<DatabaseConfig>) -> HaiResult<()> {
        let config = config.into();
        #[cfg(feature = "sqlite")]
        if matches!(
            &config,
            DatabaseConfig::Sqlite(cfg) if cfg.database.is_empty()
                || cfg.database.contains('\0')
                || hai_core::core.module.requiresSharedState(&hai_core::Environment::current())
        ) {
            return Err(Error::CONFIG_ERROR);
        }
        let mut slot = match CONNECTION.try_lock() {
            Ok(guard) => guard,
            Err(std::sync::TryLockError::Poisoned(e)) => recover(e),
            Err(std::sync::TryLockError::WouldBlock) => return Err(Error::CONFIG_ERROR),
        };
        close(&mut slot)?;
        *slot = Some(match config {
            #[cfg(feature = "sqlite")]
            DatabaseConfig::Sqlite(cfg) => {
                Database::Sqlite(sqlite::open(cfg).map_err(|_| Error::CONNECTION_FAILED)?)
            }
            #[cfg(feature = "postgres")]
            DatabaseConfig::Postgres(db) => Database::Postgres(db),
            #[cfg(feature = "mysql")]
            DatabaseConfig::Mysql(db) => Database::Mysql(db),
        });
        Ok(())
    }
    /// 关闭并释放所有权，重复关闭安全。
    pub fn close(&self) -> HaiResult<()> {
        close(&mut *lock()?)
    }
    /// 是否持有连接。
    #[allow(non_snake_case)]
    pub fn isInitialized(&self) -> bool {
        IN_OPERATION.get() || lock().is_ok_and(|d| d.is_some())
    }
}

pub(crate) fn with_connection<T>(
    run: impl FnOnce(&mut dyn Session) -> HaiResult<T>,
) -> HaiResult<T> {
    let mut slot = lock()?;
    let db = slot.as_mut().ok_or(Error::NOT_INITIALIZED)?;
    operation(|| db.session(false, run))
}

impl Database {
    fn session<T>(
        &mut self,
        _transaction: bool,
        run: impl FnOnce(&mut dyn Session) -> HaiResult<T>,
    ) -> HaiResult<T> {
        match self {
            #[cfg(feature = "sqlite")]
            Database::Sqlite(db) => run(&mut sqlite::Sqlite(db, _transaction)),
            #[cfg(feature = "postgres")]
            Database::Postgres(db) => run(&mut postgres::Pg(db.as_mut())),
            #[cfg(feature = "mysql")]
            Database::Mysql(db) => run(&mut mysql::Mysql(db.as_mut())),
        }
    }
}
