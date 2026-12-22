//! 使用当前连接执行可信迁移定义。不允许把请求参数作为 DDL 片段。
#![allow(non_snake_case)]
use crate::{
    Ddl, Dialect, HaiReldbError as Error, JsonOps,
    connection::{Target, execute_ddl},
    reldb,
};
use hai_core::HaiResult;
use serde_json::Value;

/// DDL 操作入口。事务内从 tx.ddl() 取得。
pub struct DdlOperations<'a>(pub(crate) Target<'a>);

impl DdlOperations<'_> {
    fn apply(&self, build: impl FnOnce(Ddl) -> HaiResult<String>) -> HaiResult<()> {
        self.0.run(|db| {
            let sql = build(reldb.createDdl(db.dialect()))?;
            execute_ddl(db, &sql).map(|_| ())
        })
    }
    /// 执行单条可信 DDL。
    pub fn raw(&self, sql: &str) -> HaiResult<()> {
        self.apply(|_| Ok(sql.to_owned()))
    }
    /// 按配置建表。
    pub fn createTable(&self, name: &str, def: &Value, ifNotExists: bool) -> HaiResult<()> {
        self.apply(|ddl| ddl.createTable(name, def, ifNotExists))
    }
    /// 删除表。
    pub fn dropTable(&self, name: &str, ifExists: bool) -> HaiResult<()> {
        self.apply(|ddl| Ok(ddl.dropTable(name, ifExists)))
    }
    /// 追加列。
    pub fn addColumn(&self, table: &str, name: &str, def: &Value) -> HaiResult<()> {
        self.apply(|ddl| ddl.addColumn(table, name, def))
    }
    /// 删除列。
    pub fn dropColumn(&self, table: &str, name: &str) -> HaiResult<()> {
        self.apply(|ddl| Ok(ddl.dropColumn(table, name)))
    }
    /// 修改表名。
    pub fn renameTable(&self, old: &str, new: &str) -> HaiResult<()> {
        self.apply(|ddl| Ok(ddl.renameTable(old, new)))
    }
    /// 按定义创建索引。
    pub fn createIndex(
        &self,
        table: &str,
        index: &str,
        def: &Value,
        ifNotExists: bool,
    ) -> HaiResult<()> {
        self.apply(|ddl| ddl.createIndex(table, index, def, ifNotExists))
    }
    /// MySQL 需要指定表名。
    pub fn dropIndex(&self, index: &str, ifExists: bool, table: Option<&str>) -> HaiResult<()> {
        self.apply(|ddl| ddl.dropIndex(index, ifExists, table))
    }
}

impl crate::Reldb {
    /// 返回当前连接对应的 JSON 方言。
    pub fn json(&self) -> HaiResult<JsonOps> {
        Target(None).run(|db| Ok(self.createJsonOps(db.dialect())))
    }
    /// PostgreSQL 将业务迁移与事务级互斥锁放在同一连接。其他后端沿用普通操作。
    pub fn prepareSchema<T>(
        &self,
        key: &str,
        prepare: impl FnOnce(
            &DdlOperations<'_>,
            Option<&crate::TransactionSql<'static>>,
        ) -> HaiResult<T>,
    ) -> HaiResult<T> {
        let config = self.config().ok_or(Error::NOT_INITIALIZED)?;
        if config.r#type == Dialect::Postgres {
            self.tx.wrapResult(|tx|{
                tx.get("SELECT 1 AS locked FROM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(?, 0))",&[key.into()])?;
                prepare(&tx.ddl(),Some(tx))
            })
        } else {
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| prepare(&self.ddl, None)))
                .unwrap_or(Err(Error::DDL_FAILED))
        }
    }
}
