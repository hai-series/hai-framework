//! 三种方言的参数顺序、条件与插入冲突的原生验证。
#![cfg(feature = "dialects")]

use hai_core::HaiResult;
use hai_reldb::{CrudConfig, Dialect::*, HaiReldbError, PaginationOptions, QueryOptions, reldb};
use serde_json::json;

#[test]
fn mysql_index_requires_exact_column_order_and_flags() {
    let index = json!({"columns":["tenant", "email"], "unique":true});
    let parts = [
        json!({"name":"TENANT","nonUnique":"0","prefixLength":null,"sortOrder":"A"}),
        json!({"name":"email","nonUnique":0,"prefixLength":null,"sortOrder":"A"}),
    ];
    assert!(reldb.mysqlIndexMatches(&index, &parts));
    assert!(!reldb.mysqlIndexMatches(&index, &parts[..1]));
    let mut reversed = parts.clone();
    reversed.reverse();
    assert!(!reldb.mysqlIndexMatches(&index, &reversed));
    for (field, value) in [
        ("nonUnique", json!(1)),
        ("prefixLength", json!(4)),
        ("sortOrder", json!("D")),
    ] {
        let mut changed = parts.clone();
        changed[1][field] = value;
        assert!(!reldb.mysqlIndexMatches(&index, &changed));
    }
}

#[test]
fn placeholders_leave_literals_quotes_and_comments_intact() {
    let sql = "SELECT ?, '?''?', \"a?\", $x$?$x$, $$?$$, '中文' /* ? /* ? */ ? */ -- ?\n, ?";
    assert_eq!(
        reldb.convertPlaceholders(sql),
        "SELECT $1, '?''?', \"a?\", $x$?$x$, $$?$$, '中文' /* ? /* ? */ ? */ -- ?\n, $2"
    );
    let page = reldb.pagination.normalize(PaginationOptions {
        page: Some(3.5),
        pageSize: Some(400.),
        ..Default::default()
    });
    assert_eq!((page.page, page.limit, page.offset), (3., 200., 400.));
}

#[test]
fn json_paths_and_merge_keep_values_bound() -> HaiResult<()> {
    assert_eq!(reldb.parseJsonPath("$.a[0]['b']"), ["a", "0", "b"]);
    for db in [Sqlite, Mysql, Postgres] {
        let json = reldb.createJsonOps(db);
        let expr = json.set("obj", "$.x", &json!("a'b"));
        assert_eq!(expr.params[1], "\"a'b\"");
        assert!(!expr.sql.contains("a'b"));
        let expr = json.merge("obj", &json!({"outer":{"child":null}}))?;
        assert_eq!(expr.params.len(), 1);
        assert!(!expr.sql.contains("child"));
    }
    assert_eq!(
        reldb.createJsonOps(Postgres).merge("obj", &json!([])),
        Err(HaiReldbError::CONFIG_ERROR)
    );
    Ok(())
}

#[test]
fn ddl_keeps_identifier_quotes_and_foreign_keys() -> HaiResult<()> {
    for db in [Sqlite, Mysql, Postgres] {
        let ddl = reldb.createDdl(db);
        let mut columns = json!({
            "id":{"type":"INTEGER","primaryKey":true,"autoIncrement":true},
            "name":{"type":"TEXT","defaultValue":"O'Reilly"},
            "parent":{"type":"INTEGER","references":{"table":"parent","column":"id","onDelete":"CASCADE"}}
        });
        let sql = ddl.createTable("child", &columns, true)?;
        assert!(sql.contains("O''Reilly"));
        assert!(sql.contains(" ON DELETE CASCADE"));
        assert!(sql.contains(match db {
            Sqlite => "AUTOINCREMENT",
            Mysql => "AUTO_INCREMENT",
            Postgres => "BIGSERIAL",
        }));
        columns["parent"]["references"]["onDelete"] = json!("unknown");
        assert_eq!(
            ddl.createTable("child", &columns, true),
            Err(HaiReldbError::CONFIG_ERROR)
        );
    }
    Ok(())
}

#[test]
fn crud_uses_the_selected_target_and_ignores_invalid_ordering() -> HaiResult<()> {
    for db in [Sqlite, Mysql, Postgres] {
        let repo = reldb.createCrud(
            db,
            CrudConfig {
                table: "users",
                select: &["id", "name"],
                createColumns: Some(&["id", "name"]),
                updateColumns: Some(&["name"]),
                idColumn: None,
            },
        )?;
        let plan = repo.createOrUpdate(&["id", "name", "other"], None, true)?;
        assert_eq!(plan.columns, ["id", "name"]);
        if db == Mysql {
            assert_eq!(
                plan.onDuplicate.as_deref(),
                Some("UPDATE users SET name = ? WHERE id = ?")
            );
        } else {
            assert!(
                plan.sql
                    .ends_with("ON CONFLICT(id) DO UPDATE SET name = excluded.name")
            );
        }
        let sql = repo.findAll(QueryOptions {
            orderBy: "name desc, invalid column, id",
            offset: true,
            ..Default::default()
        });
        assert!(sql.contains(" ORDER BY name DESC, id"));
        assert!(sql.ends_with(" OFFSET ?"));
        assert!(repo.updateById(&["id"]).is_err());
    }
    Ok(())
}

#[test]
fn field_plan_separates_defaults_from_explicit_updates() -> HaiResult<()> {
    let fields = [
        json!({"fieldName":"id","columnName":"id","def":{"primaryKey":true,"autoIncrement":true},"create":true}),
        json!({"fieldName":"enabled","columnName":"active","def":{"type":"BOOLEAN","defaultValue":false},"create":true,"update":true}),
        json!({"fieldName":"updatedAt","columnName":"updated_at","def":{"type":"TIMESTAMP"},"create":true}),
        json!({"fieldName":"tag","columnName":"tag","def":{"defaultValue":"CURRENT_TIMESTAMP"},"create":true}),
    ];
    let plan = reldb.createFieldPlan(&fields, "other", None)?;
    assert_eq!(plan["codecs"][1]["normalizeDefault"], true);
    assert_eq!(plan["codecs"][1]["write"]["postgresql"], "boolean");
    assert_eq!(plan["codecs"][1]["write"]["mysql"], "bit");
    assert_eq!(plan["codecs"][2]["write"]["sqlite"], "milliseconds");
    assert_eq!(plan["generate"], false);
    assert_eq!(plan["idField"], "id");
    assert_eq!(plan["create"][1]["fallback"], "default");
    assert_eq!(plan["create"][2]["fallback"], "now");
    assert_eq!(plan["create"][3]["fallback"], "skip");
    assert_eq!(
        plan["steps"]["create"][1]["sources"],
        json!(["input", "default"])
    );
    assert_eq!(
        plan["steps"]["create"][2]["sources"],
        json!(["input", "now"])
    );
    assert_eq!(plan["steps"]["create"][3]["sources"], json!(["input"]));
    assert_eq!(plan["steps"]["update"][1]["when"], "changed");
    assert_eq!(plan["update"], json!([1]));
    assert_eq!(plan["updateColumns"], json!(["active", "updated_at"]));
    assert!(reldb.schemaMatches(&["a", "b"], &["b", "a"]));
    assert!(!reldb.schemaMatches(&["a", "b"], &["a", "a"]));
    assert!(reldb.statementSlot(b"SELECT 1").is_none());
    assert!(reldb.statementSlot(&[b'?'; 4097]).is_none());
    assert!(reldb.statementSlot(b"SELECT ?").unwrap() < 64);
    Ok(())
}

#[test]
fn only_single_autocommit_catalog_conflicts_can_be_retried() {
    let retry = |sql: &str| {
        reldb.retryPostgresDdl(sql, "23505", "pg_catalog", "pg_class_relname_nsp_index", "")
    };
    assert!(retry("CREATE TABLE IF NOT EXISTS users (id INTEGER);"));
    assert!(retry(" create unique index if not exists idx on users(id)"));
    assert!(!retry(
        "CREATE TABLE IF NOT EXISTS users (id INTEGER); DELETE FROM users"
    ));
    assert!(!retry("INSERT INTO users VALUES(1)"));
    assert!(!reldb.retryPostgresDdl(
        "CREATE TABLE IF NOT EXISTS a(id INT)",
        "23505",
        "public",
        "pg_class_relname_nsp_index",
        ""
    ));
    assert!(reldb.retryPostgresDdl(
        "CREATE TABLE IF NOT EXISTS a(id INT)",
        "42710",
        "",
        "",
        "TypeCreate"
    ));
    assert_eq!(reldb.probeDelay("EAI_AGAIN", 1), Some(500));
    assert_eq!(reldb.probeDelay("EAI_AGAIN", 2), None);
    assert_eq!(reldb.probeDelay("OTHER", 0), None);
    assert!(reldb.duplicateEntry("23505", None));
    assert!(!reldb.duplicateEntry("other", None));
}

#[test]
fn mysql_upsert_never_replays_a_failed_insert() {
    use hai_reldb::UpsertAction::{self, Inserted, Update, Updated};
    for code in ["", HaiReldbError::QUERY_FAILED.code, "hai:reldb:0070"] {
        assert_eq!(UpsertAction::after_insert(code.as_bytes()), Inserted);
    }
    assert_eq!(
        UpsertAction::after_insert(HaiReldbError::DUPLICATE_ENTRY.code.as_bytes()),
        Update
    );
    assert_eq!(UpsertAction::after_update(Some(0)), Inserted);
    assert_eq!(UpsertAction::after_update(Some(1)), Updated);
    assert_eq!(UpsertAction::after_update(None), Updated);
}

#[test]
fn explicit_upsert_key_and_generated_identity_use_separate_sources() -> HaiResult<()> {
    let mut fields =
        [json!({"fieldName":"key","columnName":"id","def":{"primaryKey":true},"create":false})];
    let plan = reldb.createFieldPlan(&fields, "id", None)?;
    assert_eq!(
        plan["steps"]["create"],
        json!([{"index":0,"when":"upsert","sources":["input"]}])
    );
    fields[0]["create"] = json!(true);
    let plan = reldb.createFieldPlan(&fields, "id", None)?;
    assert_eq!(
        plan["steps"]["create"],
        json!([{"index":0,"sources":["input","generate"]}])
    );
    Ok(())
}
