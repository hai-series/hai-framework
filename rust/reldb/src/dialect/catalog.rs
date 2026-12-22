//! 数据库原生目录。常量查询只接受驱动绑定的参数。
#![allow(non_snake_case)]
use crate::{Dialect, Reldb};
use hai_core::{HaiCommonError, HaiResult};
use serde_json::Value;

/// 查询索引所属表。保留两个匹配项用于报告重名。
pub const MYSQL_INDEX_TABLE: &str = include_str!("mysql_index_table.sql");
/// 读取每一列的索引顺序与前缀长度。
pub const MYSQL_INDEX_COLUMNS: &str = include_str!("mysql_index_columns.sql");
/// PostgreSQL 事务内的迁移互斥锁。
pub const PG_LOCK: &str =
    "SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended($1, 0))";
/// 同时识别普通表和分区表。
pub const PG_TABLE: &str = "SELECT 1 FROM pg_catalog.pg_class WHERE oid = pg_catalog.to_regclass($1) AND relkind IN ('r', 'p')";
/// 校验已有索引的有效性、唯一性、列顺序和谓词。
pub const PG_INDEX: &str = include_str!("postgres_index.sql");

impl Reldb {
    /// 表结构探测沿用较严格的表名边界。SQLite 的 PRAGMA 不支持参数占位。
    /// 返回 SQL 和可选的表名参数，调用方不得插值替换参数。
    pub fn schemaColumnsQuery<'a>(
        &self,
        db: Dialect,
        table: &'a str,
    ) -> HaiResult<(String, Option<&'a str>)> {
        if !(1..=63).contains(&table.len())
            || !table.as_bytes()[0].is_ascii_lowercase()
            || !table
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_')
        {
            return Err(HaiCommonError::VALIDATION_ERROR);
        }
        let schema = match db {
            Dialect::Sqlite => return Ok((format!("PRAGMA table_info({table})"), None)),
            Dialect::Mysql => "DATABASE()",
            Dialect::Postgres => "current_schema()",
        };
        let query = format!(
            "SELECT column_name AS name FROM information_schema.columns WHERE table_schema={schema} AND table_name=?"
        );
        Ok((query, Some(table)))
    }

    /// 在同一事务内绑定并检查目标 schema。显式把 pg_temp 放到末尾。
    pub fn postgresSearchPath(&self, schema: &str) -> (&'static str, String, &'static str) {
        (
            "SELECT pg_catalog.set_config('search_path', $1, true)",
            format!("{}, pg_temp", self.quoteIdentifier(schema)),
            "SELECT pg_catalog.current_schema() AS name",
        )
    }

    /// 只有列、顺序、唯一性与定义全部相同时，才能忽略并行建索引的重名错误。
    pub fn mysqlIndexMatches(&self, definition: &Value, parts: &[Value]) -> bool {
        let Some(columns) = definition["columns"].as_array() else {
            return false;
        };
        let non_unique = i64::from(definition["unique"] != true);
        columns.len() == parts.len()
            && columns.iter().zip(parts).all(|(name, part)| {
                let flag = &part["nonUnique"];
                let number = flag.as_i64().or_else(|| flag.as_str()?.parse().ok());
                name.as_str()
                    .zip(part["name"].as_str())
                    .is_some_and(|(a, b)| a.to_lowercase() == b.to_lowercase())
                    && number == Some(non_unique)
                    && part.get("prefixLength").is_some_and(Value::is_null)
                    && part["sortOrder"] == "A"
            })
    }

    /// 使用临时空表规范化可信迁移中的部分索引谓词。业务输入必须通过查询参数绑定。
    pub fn postgresPredicate(&self, table: &str, predicate: &str, id: &str) -> [String; 5] {
        let name = self.quoteIdentifier(&format!("hai_reldb_index_{}", id.replace('-', "")));
        let temp = format!("pg_temp.{name}");
        [
            format!("CREATE TEMP TABLE {temp} (LIKE {}) ON COMMIT DROP", self.quoteIdentifier(table)),
            format!("CREATE INDEX ON {temp} ((1)) WHERE {predicate}"),
            "SELECT pg_catalog.pg_get_expr(indpred, indrelid) AS predicate FROM pg_catalog.pg_index WHERE indrelid = pg_catalog.to_regclass($1) AND indpred IS NOT NULL".into(),
            temp.clone(),
            format!("DROP TABLE {temp}"),
        ]
    }
}
