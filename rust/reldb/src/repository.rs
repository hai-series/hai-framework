//! 具体仓库与 SQL 生成器分离。执行时按实际连接选择方言，所有用户值独立绑定。
#![allow(non_snake_case)]
use crate::{
    CrudConfig, ExecuteResult, HaiReldbError as Error, PaginatedResult, PaginationOptions,
    PaginationQueryOptions, QueryOptions, QueryRow, SqlValue, UpsertAction,
    connection::{Target, count, page},
    providers::Session,
    reldb,
};
use hai_core::HaiResult;

/// 普通连接和事务均可提供的 CRUD 工厂。
pub struct CrudManager<'a>(pub(crate) Target<'a>);

/// 已校验的单表操作，不缓存连接。
pub struct Repository<'a> {
    target: Target<'a>,
    config: CrudConfig<'a>,
}

/// 筛选和排序使用受信任的 SQL 片段，外部值只能放入 params。
#[derive(Clone, Copy, Default)]
pub struct CrudQueryOptions<'a> {
    /// 不含 WHERE 的条件表达式。
    pub r#where: &'a str,
    /// 条件绑定值。
    pub params: &'a [SqlValue],
    /// 经列名校验的排序列表。
    pub orderBy: &'a str,
    /// 返回条数上限。
    pub limit: Option<u32>,
    /// 起始位置。
    pub offset: Option<u32>,
}

impl<'a> CrudManager<'a> {
    /// 校验表名与读写白名单，不在此处打开新连接。
    pub fn table<'b>(&self, config: CrudConfig<'b>) -> HaiResult<Repository<'b>>
    where
        'a: 'b,
    {
        reldb.createCrud(crate::Dialect::Sqlite, config)?;
        Ok(Repository {
            target: self.0,
            config,
        })
    }
}

fn params(row: &QueryRow, names: &[&str]) -> HaiResult<Vec<SqlValue>> {
    names
        .iter()
        .map(|name| row.get(*name).cloned().ok_or(Error::CONFIG_ERROR))
        .collect()
}

impl Repository<'_> {
    fn insert(
        &self,
        session: &mut dyn Session,
        row: &QueryRow,
        upsert: bool,
    ) -> HaiResult<ExecuteResult> {
        let crud = reldb.createCrud(session.dialect(), self.config)?;
        let keys: Vec<_> = row.keys().map(String::as_str).collect();
        let id = self.config.idColumn.unwrap_or("id");
        let plan = if upsert {
            crud.createOrUpdate(
                &keys,
                None,
                row.get(id).is_some_and(|v| v != &SqlValue::Null),
            )?
        } else {
            crud.create(&keys)?
        };
        let mut values = params(row, &plan.columns)?;
        let mut updates = params(row, &plan.updates)?;
        if let Some(sql) = plan.onDuplicate {
            let inserted = session.execute(&plan.sql, &values);
            let code = inserted.as_ref().err().map_or("", |error| error.code);
            if UpsertAction::after_insert(code.as_bytes()) != UpsertAction::Update {
                return inserted;
            }
            updates.push(row.get(id).cloned().ok_or(Error::CONFIG_ERROR)?);
            let result = session.execute(&sql, &updates)?;
            return if UpsertAction::after_update(Some(result.changes)) == UpsertAction::Inserted {
                inserted
            } else {
                Ok(result)
            };
        }
        values.append(&mut updates);
        session.execute(&plan.sql, &values)
    }

    /// 仅写入允许创建的列。
    pub fn create(&self, row: &QueryRow) -> HaiResult<ExecuteResult> {
        self.target.run(|db| self.insert(db, row, false))
    }

    /// 同一事务内顺序执行，失败时不提交已完成的部分。
    pub fn createMany(&self, rows: &[QueryRow]) -> HaiResult<()> {
        if rows.is_empty() {
            return Ok(());
        }
        self.target.atomic(|db| {
            for row in rows {
                self.insert(db, row, false)?;
            }
            Ok(())
        })
    }

    /// 仅按指定主键处理冲突。MySQL 的两条语句共用事务。
    pub fn createOrUpdate(&self, row: &QueryRow) -> HaiResult<ExecuteResult> {
        self.target.atomic(|db| self.insert(db, row, true))
    }

    /// 未命中返回 None。
    pub fn findById(&self, id: impl Into<SqlValue>) -> HaiResult<Option<QueryRow>> {
        let id = id.into();
        self.target.run(|db| {
            db.get(
                &reldb.createCrud(db.dialect(), self.config)?.findById(),
                &[id],
            )
        })
    }

    /// 未命中返回 RECORD_NOT_FOUND。
    pub fn getById(&self, id: impl Into<SqlValue>) -> HaiResult<QueryRow> {
        self.findById(id)?.ok_or(Error::RECORD_NOT_FOUND)
    }

    /// 按条件、排序和绑定窗口查询。
    pub fn findAll(&self, options: CrudQueryOptions<'_>) -> HaiResult<Vec<QueryRow>> {
        self.target.run(|db| {
            let sql = reldb
                .createCrud(db.dialect(), self.config)?
                .findAll(QueryOptions {
                    r#where: options.r#where,
                    orderBy: options.orderBy,
                    limit: options.limit.is_some(),
                    offset: options.offset.is_some(),
                });
            let mut values = options.params.to_vec();
            values.extend(
                [options.limit, options.offset]
                    .into_iter()
                    .flatten()
                    .map(|n| SqlValue::Integer(n.into())),
            );
            db.query(&sql, &values)
        })
    }

    /// 分页参数覆盖查询选项中的 limit 和 offset。
    pub fn findPage(
        &self,
        options: CrudQueryOptions<'_>,
        pagination: PaginationOptions,
    ) -> HaiResult<PaginatedResult<QueryRow>> {
        self.target.run(|db| {
            let sql = reldb
                .createCrud(db.dialect(), self.config)?
                .findAll(QueryOptions {
                    r#where: options.r#where,
                    orderBy: options.orderBy,
                    ..Default::default()
                });
            page(
                db,
                PaginationQueryOptions {
                    sql: &sql,
                    params: options.params,
                    pagination,
                },
            )
        })
    }

    /// 更新时忽略主键字段和白名单之外的列。
    pub fn updateById(&self, id: impl Into<SqlValue>, data: &QueryRow) -> HaiResult<ExecuteResult> {
        let id = id.into();
        self.target.run(|db| {
            let crud = reldb.createCrud(db.dialect(), self.config)?;
            let names: Vec<_> = data.keys().map(String::as_str).collect();
            let plan = crud.updateById(&names)?;
            let mut values = params(data, &plan.columns)?;
            values.push(id);
            db.execute(&plan.sql, &values)
        })
    }

    /// 删除指定主键的记录。
    pub fn deleteById(&self, id: impl Into<SqlValue>) -> HaiResult<ExecuteResult> {
        let id = id.into();
        self.target.run(|db| {
            db.execute(
                &reldb.createCrud(db.dialect(), self.config)?.deleteById(),
                &[id],
            )
        })
    }

    /// 统计满足条件的记录总数。
    pub fn count(&self, options: CrudQueryOptions<'_>) -> HaiResult<u64> {
        self.target.run(|db| {
            count(
                db.get(
                    &reldb
                        .createCrud(db.dialect(), self.config)?
                        .count(options.r#where),
                    options.params,
                )?,
            )
        })
    }

    /// 判断是否存在满足条件的记录。
    pub fn exists(&self, options: CrudQueryOptions<'_>) -> HaiResult<bool> {
        self.target.run(|db| {
            Ok(db
                .get(
                    &reldb
                        .createCrud(db.dialect(), self.config)?
                        .exists(options.r#where),
                    options.params,
                )?
                .is_some())
        })
    }

    /// 只读取主键命中标志。
    pub fn existsById(&self, id: impl Into<SqlValue>) -> HaiResult<bool> {
        let id = id.into();
        self.target.run(|db| {
            Ok(db
                .get(
                    &reldb.createCrud(db.dialect(), self.config)?.existsById(),
                    &[id],
                )?
                .is_some())
        })
    }
}
