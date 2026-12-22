//! 与 Node 共用表、列和索引定义。默认表达式和部分索引的 where 只能来自可信迁移。
#![allow(non_snake_case)]
use super::Dialect::{self, *};
use crate::{HaiReldbError as Error, reldb};
use hai_core::HaiResult;
use serde_json::Value;
use std::fmt::Write;

/// 方言对应的 DDL 构造器。调用 reldb.createDdl 获得。
pub struct Ddl(pub(super) Dialect);

impl Ddl {
    fn quote(&self, name: &str) -> String {
        if self.0 == Mysql {
            format!("`{}`", name.replace('`', "``"))
        } else {
            reldb.quoteIdentifier(name)
        }
    }

    fn column_type(&self, kind: &str, auto: bool) -> &'static str {
        match (self.0, kind) {
            (Sqlite, "INTEGER" | "BIGINT" | "BOOLEAN" | "TIMESTAMP") => "INTEGER",
            (Sqlite, "REAL") => "REAL",
            (Sqlite | Mysql, "BLOB") => "BLOB",
            (Postgres, "INTEGER") if auto => "BIGSERIAL",
            (Postgres, "INTEGER") => "INTEGER",
            (Postgres | Mysql, "BIGINT") => "BIGINT",
            (Postgres, "REAL") => "DOUBLE PRECISION",
            (Postgres, "BLOB") => "BYTEA",
            (Postgres, "BOOLEAN") => "BOOLEAN",
            (Postgres, "TIMESTAMP") => "TIMESTAMP",
            (Postgres, "JSON") => "JSONB",
            (Mysql, "TEXT") => "VARCHAR(255)",
            (Mysql, "INTEGER") if auto => "BIGINT",
            (Mysql, "INTEGER") => "INT",
            (Mysql, "REAL") => "DOUBLE",
            (Mysql, "BOOLEAN") => "TINYINT(1)",
            (Mysql, "TIMESTAMP") => "DATETIME",
            (Mysql, "JSON") => "JSON",
            _ => "TEXT",
        }
    }

    fn reference(&self, name: &str, target: &Value) -> HaiResult<String> {
        let table = target["table"].as_str().ok_or(Error::CONFIG_ERROR)?;
        let column = target["column"].as_str().ok_or(Error::CONFIG_ERROR)?;
        let mut sql = if self.0 == Mysql {
            format!("FOREIGN KEY ({}) ", self.quote(name))
        } else {
            String::new()
        };
        let _ = write!(
            &mut sql,
            "REFERENCES {}({})",
            self.quote(table),
            self.quote(column)
        );
        for (key, verb) in [("onDelete", "DELETE"), ("onUpdate", "UPDATE")] {
            if let Some(action) = target.get(key) {
                let action = action.as_str().ok_or(Error::CONFIG_ERROR)?;
                if !matches!(action, "CASCADE" | "SET NULL" | "RESTRICT" | "NO ACTION") {
                    return Err(Error::CONFIG_ERROR);
                }
                let _ = write!(&mut sql, " ON {verb} {action}");
            }
        }
        Ok(sql)
    }

    fn column(&self, name: &str, def: &Value) -> HaiResult<String> {
        let kind = def["type"].as_str().ok_or(Error::CONFIG_ERROR)?;
        let primary = def["primaryKey"] == true;
        let auto = def["autoIncrement"] == true;
        let mut sql = format!("{} {}", self.quote(name), self.column_type(kind, auto));
        if primary && self.0 != Mysql {
            sql.push_str(" PRIMARY KEY");
        }
        if primary && self.0 == Sqlite && auto {
            sql.push_str(" AUTOINCREMENT");
        }
        if self.0 == Mysql {
            if primary {
                sql.push_str(" NOT NULL");
            }
            if auto {
                sql.push_str(" AUTO_INCREMENT");
            }
        }
        if def["notNull"] == true && (!primary || (self.0 == Sqlite && kind == "TEXT")) {
            sql.push_str(" NOT NULL");
        }
        if def["unique"] == true && !primary {
            sql.push_str(" UNIQUE");
        }
        if let Some(value) = def.get("defaultValue")
            && !(self.0 == Mysql && auto)
        {
            sql.push_str(" DEFAULT ");
            match value {
                Value::Null => sql.push_str("NULL"),
                Value::Bool(b) if self.0 == Mysql => sql.push(if *b { '1' } else { '0' }),
                Value::String(s)
                    if (s.starts_with('(') && s.ends_with(')'))
                        || (self.0 != Sqlite
                            && matches!(s.as_str(), "NOW()" | "CURRENT_TIMESTAMP")) =>
                {
                    sql.push_str(s)
                }
                Value::String(s) => {
                    let _ = write!(&mut sql, "'{}'", reldb.escapeSqlString(s));
                }
                Value::Bool(_) | Value::Number(_) => sql.push_str(&value.to_string()),
                _ => return Err(Error::CONFIG_ERROR),
            }
        }
        if self.0 != Mysql && def["references"].is_object() {
            sql.push(' ');
            sql.push_str(&self.reference(name, &def["references"])?);
        }
        Ok(sql)
    }

    /// 保留定义次序，MySQL 在所有列之后追加主键和外键。
    pub fn createTable(
        &self,
        name: &str,
        definitions: &Value,
        ifNotExists: bool,
    ) -> HaiResult<String> {
        let entries = definitions.as_object().ok_or(Error::CONFIG_ERROR)?;
        let mut columns = entries
            .iter()
            .map(|(name, def)| self.column(name, def))
            .collect::<HaiResult<Vec<_>>>()?;
        if self.0 == Mysql {
            if let Some((pk, _)) = entries
                .iter()
                .rev()
                .find(|(_, def)| def["primaryKey"] == true)
            {
                columns.push(format!("PRIMARY KEY ({})", self.quote(pk)));
            }
            for (name, def) in entries {
                if def["references"].is_object() {
                    columns.push(self.reference(name, &def["references"])?);
                }
            }
        }
        let guard = if ifNotExists { "IF NOT EXISTS " } else { "" };
        let suffix = if self.0 == Mysql {
            " ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
        } else {
            ""
        };
        Ok(format!(
            "CREATE TABLE {guard}{} ({}){suffix}",
            self.quote(name),
            columns.join(", ")
        ))
    }

    /// 删除表。
    pub fn dropTable(&self, name: &str, ifExists: bool) -> String {
        format!(
            "DROP TABLE {}{}",
            if ifExists { "IF EXISTS " } else { "" },
            self.quote(name)
        )
    }

    /// 新增列，MySQL 的外键在同一 ALTER 中建立。
    pub fn addColumn(&self, table: &str, name: &str, def: &Value) -> HaiResult<String> {
        let mut sql = format!(
            "ALTER TABLE {} ADD COLUMN {}",
            self.quote(table),
            self.column(name, def)?
        );
        if self.0 == Mysql && def["references"].is_object() {
            sql.push_str(", ADD ");
            sql.push_str(&self.reference(name, &def["references"])?);
        }
        Ok(sql)
    }

    /// 删除列。
    pub fn dropColumn(&self, table: &str, column: &str) -> String {
        format!(
            "ALTER TABLE {} DROP COLUMN {}",
            self.quote(table),
            self.quote(column)
        )
    }

    /// 重命名表。
    pub fn renameTable(&self, old: &str, new: &str) -> String {
        if self.0 == Mysql {
            format!("RENAME TABLE {} TO {}", self.quote(old), self.quote(new))
        } else {
            format!(
                "ALTER TABLE {} RENAME TO {}",
                self.quote(old),
                self.quote(new)
            )
        }
    }

    /// SQLite 和 PostgreSQL 支持部分索引与 IF NOT EXISTS。
    pub fn createIndex(
        &self,
        table: &str,
        index: &str,
        def: &Value,
        ifNotExists: bool,
    ) -> HaiResult<String> {
        let unique = if def["unique"] == true { "UNIQUE " } else { "" };
        let guard = if self.0 != Mysql && ifNotExists {
            "IF NOT EXISTS "
        } else {
            ""
        };
        let columns = def["columns"]
            .as_array()
            .ok_or(Error::CONFIG_ERROR)?
            .iter()
            .map(|v| {
                v.as_str()
                    .map(|name| self.quote(name))
                    .ok_or(Error::CONFIG_ERROR)
            })
            .collect::<HaiResult<Vec<_>>>()?;
        let mut sql = format!(
            "CREATE {unique}INDEX {guard}{} ON {} ({})",
            self.quote(index),
            self.quote(table),
            columns.join(", ")
        );
        if self.0 != Mysql
            && let Some(predicate) = def["where"].as_str().filter(|p| !p.is_empty())
        {
            sql.push_str(" WHERE ");
            sql.push_str(predicate);
        }
        Ok(sql)
    }

    /// MySQL 必须传入索引所在的表。
    pub fn dropIndex(&self, index: &str, ifExists: bool, table: Option<&str>) -> HaiResult<String> {
        if self.0 == Mysql {
            Ok(format!(
                "DROP INDEX {} ON {}",
                self.quote(index),
                self.quote(table.ok_or(Error::CONFIG_ERROR)?)
            ))
        } else {
            Ok(format!(
                "DROP INDEX {}{}",
                if ifExists { "IF EXISTS " } else { "" },
                self.quote(index)
            ))
        }
    }
}
