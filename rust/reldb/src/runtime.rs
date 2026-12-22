use crate::HaiReldbError;
#[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
use crate::{Sql, Transactions};
use hai_core::HaiResult;

/// 与应用对应的进程级模块入口。
#[allow(non_upper_case_globals)]
pub const reldb: Reldb = Reldb {
    pagination: crate::Pagination,
    #[cfg(all(
        feature = "dialects",
        any(feature = "sqlite", feature = "mysql", feature = "postgres")
    ))]
    ddl: crate::DdlOperations(crate::connection::Target(None)),
    #[cfg(all(
        feature = "dialects",
        any(feature = "sqlite", feature = "mysql", feature = "postgres")
    ))]
    crud: crate::CrudManager(crate::connection::Target(None)),
    #[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
    sql: Sql(()),
    #[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
    tx: Transactions(()),
};

/// 标识符工具无需连接，数据库操作先调用 init。
#[non_exhaustive]
pub struct Reldb {
    /// 分页工具，无需连接。
    pub pagination: crate::Pagination,
    #[cfg(all(
        feature = "dialects",
        any(feature = "sqlite", feature = "mysql", feature = "postgres")
    ))]
    /// 当前连接的结构变更。
    pub ddl: crate::DdlOperations<'static>,
    #[cfg(all(
        feature = "dialects",
        any(feature = "sqlite", feature = "mysql", feature = "postgres")
    ))]
    /// 当前连接的单表仓库。
    pub crud: crate::CrudManager<'static>,
    /// 参数化查询与写入。
    #[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
    pub sql: Sql,
    /// 结果式事务。
    #[cfg(any(feature = "sqlite", feature = "mysql", feature = "postgres"))]
    pub tx: Transactions,
}

#[allow(non_snake_case)]
impl Reldb {
    /// SQLite WAL 初始化的总预算。过期后停止重试，普通 SQL 恢复默认等待时间。
    pub fn walBudget(&self, elapsed_ms: f64) -> u32 {
        (5000.0 - elapsed_ms).clamp(0.0, 5000.0).ceil() as u32
    }
    /// 仅初始化 WAL 时重试 SQLITE_BUSY 及其扩展码，避免重放业务写入。
    pub fn walRetry(&self, code: &[u8], elapsed_ms: f64) -> Option<u32> {
        let budget = self.walBudget(elapsed_ms);
        (budget > 0 && (code == b"SQLITE_BUSY" || code.starts_with(b"SQLITE_BUSY_")))
            .then_some(budget.min(25))
    }

    /// 标识符只允许 ASCII 字母、数字和下划线，首位不能是数字。
    pub fn validateIdentifier<'a>(&self, name: &'a str) -> HaiResult<&'a str> {
        if self.isIdentifier(name.as_bytes()) {
            Ok(name)
        } else {
            Err(HaiReldbError::CONFIG_ERROR)
        }
    }

    /// 直接验证桥接层提交的字节，不为短标识符创建临时字符串。
    pub fn isIdentifier(&self, bytes: &[u8]) -> bool {
        (1..=128).contains(&bytes.len())
            && !bytes[0].is_ascii_digit()
            && bytes
                .iter()
                .all(|b| b.is_ascii_alphanumeric() || *b == b'_')
    }

    /// 为短参数化语句分配有界的驱动句柄槽，命中时还须逐字核对 SQL。
    /// 跳过无占位符语句，避免长时间持有业务字面量及一次性 DDL。
    pub fn statementSlot(&self, sql: &[u8]) -> Option<u8> {
        if sql.len() > 4096 || !sql.contains(&b'?') {
            return None;
        }
        let hash = sql.iter().fold(0u32, |acc, b| {
            acc.wrapping_mul(31).wrapping_add(u32::from(*b))
        });
        Some((hash % 64) as u8)
    }

    /// 按输入顺序检查，首个无效项即失败。
    pub fn validateIdentifiers(&self, names: &[&str]) -> HaiResult<()> {
        for name in names {
            self.validateIdentifier(name)?;
        }
        Ok(())
    }

    /// 为已经校验的标识符加双引号。业务值仍须用参数绑定。
    pub fn quoteIdentifier(&self, name: &str) -> String {
        format!("\"{}\"", name.replace('"', "\"\""))
    }

    /// 仅用于可信 DDL 的字面量。
    pub fn escapeSqlString(&self, value: &str) -> String {
        value.replace('\'', "''")
    }
}
