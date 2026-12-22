//! 手动事务在整个生命周期独占连接。提交和回滚消费句柄，提前释放时回滚。
#![allow(non_snake_case)]
use super::{Database, Error, IN_OPERATION, Session, lock};
use crate::TransactionAction::{self, Commit, Work};
use hai_core::HaiResult;
use std::{
    cell::RefCell,
    panic::{AssertUnwindSafe, catch_unwind},
    sync::MutexGuard,
};

/// 由 reldb.tx 暴露的事务入口。
pub struct Transactions(pub(crate) ());

/// 句柄不会跨线程传递。事务中访问全局入口会被拒绝，避免递归获取连接。
pub struct TransactionSql<'a> {
    slot: RefCell<MutexGuard<'a, Option<Database>>>,
    active: bool,
}

impl Database {
    fn transaction_command(&mut self, sql: &str) -> HaiResult<()> {
        match self {
            #[cfg(feature = "sqlite")]
            Self::Sqlite(db) => {
                if sql != "BEGIN" && db.is_autocommit() {
                    // SQLite 的冲突规则可在语句执行失败时自动完成回滚。
                    return if sql == "ROLLBACK" {
                        Ok(())
                    } else {
                        Err(Error::TRANSACTION_FAILED)
                    };
                }
                db.execute_batch(sql).map_err(|_| Error::TRANSACTION_FAILED)
            }
            #[cfg(feature = "postgres")]
            Self::Postgres(db) => db.batch_execute(sql).map_err(|_| Error::TRANSACTION_FAILED),
            #[cfg(feature = "mysql")]
            Self::Mysql(db) => {
                use ::mysql::prelude::Queryable;
                db.query_drop(sql).map_err(|_| Error::TRANSACTION_FAILED)
            }
        }
    }
}

impl Transactions {
    /// 独占当前连接直到主动结束或句柄离开作用域。
    pub fn begin(&self) -> HaiResult<TransactionSql<'static>> {
        let mut slot = lock()?;
        let db = slot.as_mut().ok_or(Error::NOT_INITIALIZED)?;
        if let Err(error) = db.transaction_command("BEGIN") {
            slot.take();
            return Err(error);
        }
        IN_OPERATION.set(true);
        Ok(TransactionSql {
            slot: RefCell::new(slot),
            active: true,
        })
    }

    /// 普通返回值直接提交。需要根据业务失败回滚时使用 wrapResult。
    pub fn wrap<T>(&self, run: impl FnOnce(&TransactionSql<'static>) -> T) -> HaiResult<T> {
        self.wrapResult(|tx| Ok(run(tx)))
    }

    /// 回调失败或 panic 触发回滚，收尾失败后不可再使用该连接。
    pub fn wrapResult<T>(
        &self,
        run: impl FnOnce(&TransactionSql<'static>) -> HaiResult<T>,
    ) -> HaiResult<T> {
        let tx = self.begin()?;
        let result =
            catch_unwind(AssertUnwindSafe(|| run(&tx))).unwrap_or(Err(Error::TRANSACTION_FAILED));
        if TransactionAction::next(Some(Work), result.is_ok()) == Commit {
            tx.commit()?;
        } else {
            tx.rollback()?;
        }
        result
    }
}

impl TransactionSql<'_> {
    pub(crate) fn run<T>(
        &self,
        run: impl FnOnce(&mut dyn Session) -> HaiResult<T>,
    ) -> HaiResult<T> {
        let mut slot = self
            .slot
            .try_borrow_mut()
            .map_err(|_| Error::TRANSACTION_FAILED)?;
        slot.as_mut()
            .ok_or(Error::TRANSACTION_FAILED)?
            .session(true, run)
    }

    fn finish(&mut self, command: &str) -> HaiResult<()> {
        self.active = false;
        IN_OPERATION.set(false);
        let slot = self.slot.get_mut();
        let result = slot
            .as_mut()
            .ok_or(Error::TRANSACTION_FAILED)?
            .transaction_command(command);
        if result.is_err() {
            slot.take();
        }
        result
    }

    /// 提交当前事务并释放连接。
    pub fn commit(mut self) -> HaiResult<()> {
        self.finish("COMMIT")
    }

    /// 回滚当前事务并释放连接。
    pub fn rollback(mut self) -> HaiResult<()> {
        self.finish("ROLLBACK")
    }
}

impl Drop for TransactionSql<'_> {
    fn drop(&mut self) {
        if self.active && self.finish("ROLLBACK").is_ok() && std::thread::panicking() {
            super::ROLLED_BACK.store(true, std::sync::atomic::Ordering::Relaxed);
        }
    }
}
