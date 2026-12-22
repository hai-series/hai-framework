//! SQL 同步桥只传结构定义、列名、路径等元数据，查询绑定值由原驱动直接接收。
use crate::transfer::{read, reply};
use hai_reldb::{CrudConfig, Dialect, PaginationOptions, QueryOptions, reldb};
use serde_json::{Value, json};

fn db(v: &Value) -> Option<Dialect> {
    Some(match v.as_str()? {
        "sqlite" => Dialect::Sqlite,
        "postgresql" => Dialect::Postgres,
        "mysql" => Dialect::Mysql,
        _ => return None,
    })
}

fn names(v: &Value) -> Option<Vec<&str>> {
    v.as_array()?.iter().map(Value::as_str).collect()
}

fn crud_plan(a: &Value, db: Dialect, table: &str) -> Option<Value> {
    let meta = &a[3];
    let select = names(&meta["select"]).unwrap_or_default();
    let create = names(&meta["createColumns"]);
    let update = names(&meta["updateColumns"]);
    let cfg = CrudConfig {
        table,
        idColumn: meta["idColumn"].as_str(),
        select: &select,
        createColumns: create.as_deref(),
        updateColumns: update.as_deref(),
    };
    let Ok(crud) = reldb.createCrud(db, cfg) else {
        return Some(Value::Null);
    };
    let options = &a[5];
    let predicate = options["where"].as_str().unwrap_or_default();
    let op = a[4].as_str()?;
    let query = match op {
        "findAll" => crud.findAll(QueryOptions {
            r#where: predicate,
            orderBy: options["orderBy"].as_str().unwrap_or_default(),
            limit: options["limit"] == true,
            offset: options["offset"] == true,
        }),
        "deleteById" => crud.deleteById(),
        "findById" => crud.findById(),
        "count" => crud.count(predicate),
        "exists" => crud.exists(predicate),
        "existsById" => crud.existsById(),
        _ => {
            let columns = names(&options["keys"])?;
            let independent = names(&options["updates"]);
            let plan = match op {
                "create" => crud.create(&columns),
                "updateById" => crud.updateById(&columns),
                "createOrUpdate" => crud.createOrUpdate(
                    &columns,
                    independent.as_deref(),
                    options["hasTarget"] == true,
                ),
                _ => return None,
            };
            return Some(match plan {
                Ok(plan) => {
                    json!({"sql":plan.sql,"columns":plan.columns,"updates":plan.updates,"onDuplicate":plan.onDuplicate})
                }
                Err(_) => Value::Null,
            });
        }
    };
    Some(query.into())
}

fn dispatch(a: &Value) -> Option<Value> {
    let op = a[0].as_str()?;
    let first = a[1].as_str()?;
    match op {
        "schemaColumns" => {
            let query = reldb.schemaColumnsQuery(db(&a[2])?, first).ok();
            return Some(json!(query));
        }
        "pgSearchPath" => return Some(json!(reldb.postgresSearchPath(first))),
        "fields" => {
            return reldb
                .createFieldPlan(a[2].as_array()?, first, a[3].as_str())
                .ok();
        }
        "schema" => return Some(reldb.schemaMatches(&names(&a[2])?, &names(&a[3])?).into()),
        "literals" => return Some(json!(reldb.diagnosticLiterals(first))),
        "redact" => return Some(reldb.redactDiagnostic(first).into()),
        "diagnostics" => {
            return Some(
                json!({"text":hai_reldb::DIAGNOSTIC_TEXT,"fields":hai_reldb::DIAGNOSTIC_FIELDS}),
            );
        }
        "duplicate" => return Some(reldb.duplicateEntry(first, a[2].as_u64()).into()),
        "probe" => return Some(reldb.probeDelay(first, a[2].as_u64()?).into()),
        "pgRetry" => {
            let text = |i: usize| a[i].as_str().unwrap_or_default();
            return Some(
                reldb
                    .retryPostgresDdl(first, text(2), text(3), text(4), text(5))
                    .into(),
            );
        }
        "catalog" => {
            use hai_reldb::catalog::*;
            return Some(
                match first {
                    "pgIndex" => PG_INDEX,
                    "pgTable" => PG_TABLE,
                    "pgLock" => PG_LOCK,
                    "mysqlIndexTable" => MYSQL_INDEX_TABLE,
                    "mysqlIndexColumns" => MYSQL_INDEX_COLUMNS,
                    _ => return None,
                }
                .trim()
                .into(),
            );
        }
        "mysqlIndexMatches" => {
            return Some(reldb.mysqlIndexMatches(&a[2], a[3].as_array()?).into());
        }
        "pgPredicate" => {
            return Some(json!(reldb.postgresPredicate(
                first,
                a[2].as_str()?,
                a[3].as_str()?
            )));
        }
        "quote" => return Some(reldb.quoteIdentifier(first).into()),
        "escape" => return Some(reldb.escapeSqlString(first).into()),
        "pages" => return Some(json!(reldb.pagination.queries(first))),
        "countFields" => return Some(json!(hai_reldb::COUNT_FIELDS)),
        "pg" => return Some(reldb.convertPlaceholders(first).into()),
        "path" => return Some(reldb.parseJsonPath(first).into()),
        _ => (),
    }
    let backend = db(&a[1])?;
    let name = a[2].as_str()?;
    let other = || a[3].as_str();
    let ddl = reldb.createDdl(backend);
    let sql = match op {
        "crud" => return crud_plan(a, backend, name),
        "createTable" => ddl.createTable(name, &a[3], a[4] == true).ok()?,
        "dropTable" => ddl.dropTable(name, a[3] == true),
        "addColumn" => ddl.addColumn(name, other()?, &a[4]).ok()?,
        "dropColumn" => ddl.dropColumn(name, other()?),
        "renameTable" => ddl.renameTable(name, other()?),
        "createIndex" => ddl.createIndex(name, other()?, &a[4], a[5] != false).ok()?,
        "dropIndex" => ddl.dropIndex(name, a[3] == true, a[4].as_str()).ok()?,
        _ => {
            let json = reldb.createJsonOps(backend);
            let expr = match op {
                "extract" => json.extract(name, other()?),
                "remove" => json.remove(name, other()?),
                "set" | "insert" => json.write(
                    name,
                    other()?,
                    a[4].as_str().unwrap_or("null"),
                    op == "insert",
                ),
                "merge" => json.merge(name, &a[3]).ok()?,
                _ => return None,
            };
            return Some(json!({"sql":expr.sql,"params":expr.params}));
        }
    };
    Some(sql.into())
}

#[unsafe(no_mangle)]
pub extern "C" fn sql_command(len: usize) -> bool {
    let result = read(len, |input| {
        serde_json::from_slice(input)
            .ok()
            .and_then(|v| dispatch(&v))
    });
    if let Some(v) = result {
        reply(&v);
        return true;
    }
    false
}

/// 保留 f64 语义，避免非有限数字被 JSON 隐式改成 null。
#[unsafe(no_mangle)]
pub extern "C" fn pagination(
    page: f64,
    size: f64,
    default_page: f64,
    default_size: f64,
    maximum: f64,
) -> *const f64 {
    use std::cell::Cell;
    thread_local! {static OUTPUT: Cell<[f64;3]>=const {Cell::new([0.;3])};}
    let optional = |n: f64| (!n.is_nan()).then_some(n);
    let normalized = reldb.pagination.normalize(PaginationOptions {
        page: optional(page),
        pageSize: optional(size),
        defaultPage: optional(default_page),
        defaultPageSize: optional(default_size),
        maxPageSize: optional(maximum),
    });
    OUTPUT.with(|out| {
        out.set([normalized.page, normalized.pageSize, normalized.offset]);
        out.as_ptr().cast()
    })
}
