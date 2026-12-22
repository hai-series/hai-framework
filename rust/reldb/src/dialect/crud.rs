//! 只根据元数据生成参数化的 CRUD 语句。字段顺序决定驱动实参顺序。
#![allow(non_snake_case)]

use super::Dialect;
use crate::{HaiReldbError as Error, Reldb, reldb};
use hai_core::HaiResult;

/// 单表配置。字段白名单为 None 时允许所有合法列。
#[derive(Debug, Default, Clone, Copy)]
pub struct CrudConfig<'a> {
    /// 表名。
    pub table: &'a str,
    /// 冲突目标与按主键查询的列，省略为 id。
    pub idColumn: Option<&'a str>,
    /// 查询列，空列表表示全部列。
    pub select: &'a [&'a str],
    /// 写入列。
    pub createColumns: Option<&'a [&'a str]>,
    /// 更新列。
    pub updateColumns: Option<&'a [&'a str]>,
}

/// 条件片段仅供可信代码传入，业务值用占位符。
#[derive(Debug, Default, Clone, Copy)]
pub struct QueryOptions<'a> {
    /// 可信条件表达式。
    pub r#where: &'a str,
    /// 逗号分隔的列和方向。
    pub orderBy: &'a str,
    /// 末尾绑定 limit。
    pub limit: bool,
    /// 末尾绑定 offset。
    pub offset: bool,
}

/// 写入语句与参数映射。MySQL 由事务适配器处理冲突。
#[derive(Debug)]
pub struct WritePlan<'a> {
    /// 首次执行的语句。
    pub sql: String,
    /// 写入值对应的列名。
    pub columns: Vec<&'a str>,
    /// 独立更新负载对应的列名。
    pub updates: Vec<&'a str>,
    /// 仅 MySQL 冲突后按主键更新。
    pub onDuplicate: Option<String>,
}

/// 单表语句构造器。
pub struct Crud<'a> {
    db: Dialect,
    config: CrudConfig<'a>,
    id: &'a str,
    projection: String,
}

impl Reldb {
    /// 校验表、列和白名单后再组装 SQL。
    pub fn createCrud<'a>(&self, db: Dialect, config: CrudConfig<'a>) -> HaiResult<Crud<'a>> {
        let id = config.idColumn.unwrap_or("id");
        self.validateIdentifiers(&[config.table, id])?;
        for list in [
            config.select,
            config.createColumns.unwrap_or_default(),
            config.updateColumns.unwrap_or_default(),
        ] {
            self.validateIdentifiers(list)?;
        }
        let projection = if config.select.is_empty() {
            "*".to_owned()
        } else {
            config.select.join(", ")
        };
        Ok(Crud {
            db,
            config,
            id,
            projection,
        })
    }
}

fn condition(predicate: &str) -> String {
    if predicate.is_empty() {
        String::new()
    } else {
        format!(" WHERE {predicate}")
    }
}

fn order_by(input: &str) -> String {
    let columns: Vec<_> = input
        .split(',')
        .filter_map(|segment| {
            let mut tokens = segment.split_whitespace();
            let name = reldb.validateIdentifier(tokens.next()?).ok()?;
            let Some(direction) = tokens.next() else {
                return Some(name.to_owned());
            };
            let dir = direction.to_ascii_uppercase();
            (matches!(dir.as_str(), "ASC" | "DESC") && tokens.next().is_none())
                .then(|| format!("{name} {dir}"))
        })
        .collect();
    if columns.is_empty() {
        String::new()
    } else {
        format!(" ORDER BY {}", columns.join(", "))
    }
}

fn assignments(columns: &[&str], excluded: bool) -> String {
    columns
        .iter()
        .map(|name| {
            if excluded {
                format!("{name} = excluded.{name}")
            } else {
                format!("{name} = ?")
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

impl<'a> Crud<'a> {
    /// 生成 INSERT 参数顺序，过滤不允许写入的字段。
    pub fn create(&self, names: &[&'a str]) -> HaiResult<WritePlan<'a>> {
        let columns = self.pick(names, false)?;
        let params = vec!["?"; columns.len()].join(", ");
        let sql = format!(
            "INSERT INTO {} ({}) VALUES ({params})",
            self.config.table,
            columns.join(", ")
        );
        Ok(WritePlan {
            sql,
            columns,
            updates: vec![],
            onDuplicate: None,
        })
    }
    fn pick(&self, names: &[&'a str], update: bool) -> HaiResult<Vec<&'a str>> {
        let allowed = if update {
            self.config.updateColumns
        } else {
            self.config.createColumns
        };
        let columns: Vec<_> = names
            .iter()
            .copied()
            .filter(|k| (!update || *k != self.id) && allowed.is_none_or(|list| list.contains(k)))
            .collect();
        reldb.validateIdentifiers(&columns)?;
        if columns.is_empty() {
            return Err(Error::CONFIG_ERROR);
        }
        Ok(columns)
    }
    /// 独立更新负载用于仓储默认值与自动时间戳，避免覆盖原有的创建时间。
    pub fn createOrUpdate(
        &self,
        names: &[&'a str],
        independent: Option<&[&'a str]>,
        has_target: bool,
    ) -> HaiResult<WritePlan<'a>> {
        let mut plan = self.create(names)?;
        let columns: Vec<_> = if let Some(updates) = independent {
            updates
                .iter()
                .copied()
                .filter(|k| self.db != Dialect::Mysql || *k != self.id)
                .collect()
        } else {
            self.config
                .updateColumns
                .unwrap_or(&plan.columns)
                .iter()
                .copied()
                .filter(|k| *k != self.id && plan.columns.contains(k))
                .collect()
        };
        if columns.is_empty() {
            return Ok(plan);
        }
        reldb.validateIdentifiers(&columns)?;
        let mysql = self.db == Dialect::Mysql;
        let update = assignments(&columns, independent.is_none() && !mysql);
        if mysql {
            if has_target && plan.columns.contains(&self.id) {
                plan.onDuplicate = Some(format!(
                    "UPDATE {} SET {update} WHERE {} = ?",
                    self.config.table, self.id
                ));
                plan.updates = columns;
            }
        } else {
            plan.sql
                .push_str(&format!(" ON CONFLICT({}) DO UPDATE SET {update}", self.id));
            if independent.is_some() {
                plan.updates = columns;
            }
        }
        Ok(plan)
    }
    /// 按主键更新，最后一个绑定值为主键。
    pub fn updateById(&self, names: &[&'a str]) -> HaiResult<WritePlan<'a>> {
        let columns = self.pick(names, true)?;
        let sql = format!(
            "UPDATE {} SET {} WHERE {} = ?",
            self.config.table,
            assignments(&columns, false),
            self.id
        );
        Ok(WritePlan {
            sql,
            columns,
            updates: vec![],
            onDuplicate: None,
        })
    }
    /// 按主键读取。
    pub fn findById(&self) -> String {
        format!(
            "SELECT {} FROM {} WHERE {} = ?",
            self.projection, self.config.table, self.id
        )
    }
    /// 按主键删除。
    pub fn deleteById(&self) -> String {
        format!("DELETE FROM {} WHERE {} = ?", self.config.table, self.id)
    }
    /// 计数查询。
    pub fn count(&self, predicate: &str) -> String {
        format!(
            "SELECT COUNT(*) as cnt FROM {}{}",
            self.config.table,
            condition(predicate)
        )
    }
    /// 判断是否有记录。
    pub fn exists(&self, predicate: &str) -> String {
        format!(
            "SELECT 1 as exist_flag FROM {}{} LIMIT 1",
            self.config.table,
            condition(predicate)
        )
    }
    /// 判断指定主键是否存在。
    pub fn existsById(&self) -> String {
        self.exists(&format!("{} = ?", self.id))
    }
    /// 构造筛选和排序语句，跳过非法排序片段。
    pub fn findAll(&self, options: QueryOptions<'_>) -> String {
        let mut sql = format!(
            "SELECT {} FROM {}{}{}",
            self.projection,
            self.config.table,
            condition(options.r#where),
            order_by(options.orderBy)
        );
        if options.limit {
            sql.push_str(" LIMIT ?");
        }
        if options.offset {
            if !options.limit {
                sql.push_str(match self.db {
                    Dialect::Sqlite => " LIMIT -1",
                    Dialect::Mysql => " LIMIT 18446744073709551615",
                    Dialect::Postgres => "",
                });
            }
            sql.push_str(" OFFSET ?");
        }
        sql
    }
}
