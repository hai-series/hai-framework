//! 每个场景独占模块，通过真实 SQLite 和公开入口验证。
#![cfg(feature = "sqlite")]

use hai_core::{HaiError, HaiResult, core};
use hai_reldb::{HaiReldbError as Error, SqlValue, SqliteConfig, Statement, reldb};
use std::sync::Mutex;

static GUARD: Mutex<()> = Mutex::new(());
const INSERT: &str = "INSERT INTO items (id) VALUES (?)";

fn isolated(test: impl FnOnce() -> HaiResult<()>) -> HaiResult<()> {
    let _guard = GUARD.lock().unwrap();
    reldb.init(SqliteConfig::new(":memory:"))?;
    reldb
        .sql
        .execute("CREATE TABLE items (id INTEGER PRIMARY KEY)", &[])?;
    let outcome = test();
    reldb.close()?;
    outcome
}

#[test]
#[cfg(feature = "dialects")]
fn schema_columns_share_the_transaction_connection() -> HaiResult<()> {
    isolated(|| {
        assert_eq!(reldb.schemaColumns("items")?, ["id"]);
        assert!(reldb.schemaColumns("absent")?.is_empty());
        for bad in ["", "_items", "ITEMS", "1x", "a.b", &"a".repeat(64)] {
            assert_eq!(
                reldb.schemaColumns(bad),
                Err(hai_core::HaiCommonError::VALIDATION_ERROR)
            );
        }
        reldb.tx.wrapResult(|tx| {
            tx.execute("ALTER TABLE items ADD COLUMN note TEXT", &[])?;
            assert_eq!(tx.schemaColumns("items")?, ["id", "note"]);
            Ok(())
        })
    })
}

#[test]
fn lifecycle_and_guard() -> HaiResult<()> {
    let _guard = GUARD.lock().unwrap();
    assert_eq!(reldb.sql.get("SELECT 1", &[]), Err(Error::NOT_INITIALIZED));
    reldb.init(SqliteConfig::new(":memory:"))?;
    assert!(reldb.isInitialized());
    assert_eq!(reldb.init(SqliteConfig::new("")), Err(Error::CONFIG_ERROR));
    assert_eq!(
        reldb.sql.get("SELECT ? AS id", &[42.into()])?.unwrap()["id"],
        SqlValue::Integer(42)
    );
    let mut bad = SqliteConfig::new("/absent-parent-hai-test/private.db");
    bad.readonly = true;
    let error = reldb.init(bad).unwrap_err();
    assert_eq!(error.code, "hai:reldb:001");
    assert!(!error.to_string().contains("private.db"));
    assert!(!reldb.isInitialized());
    reldb.close()?;
    reldb.close()
}

#[test]
fn file_reopens_readonly_without_changing_journal_mode() -> HaiResult<()> {
    let _guard = GUARD.lock().unwrap();
    let dir = std::env::temp_dir().join(format!("hai-db-{}", core.id.uuid()));
    std::fs::create_dir(&dir).unwrap();
    let path = dir.join("example.db");
    let mut config = SqliteConfig::new(path.to_str().unwrap());
    let outcome = (|| {
        reldb.init(config.clone())?;
        reldb
            .sql
            .execute("CREATE TABLE items(id INTEGER PRIMARY KEY)", &[])?;
        reldb.sql.execute(INSERT, &[42.into()])?;
        reldb.close()?;
        config.readonly = true;
        reldb.init(config)?;
        assert_eq!(
            reldb.sql.get("PRAGMA journal_mode", &[])?.unwrap()["journal_mode"],
            SqlValue::Text("wal".into())
        );
        assert_eq!(
            reldb.sql.execute(INSERT, &[1.into()]),
            Err(Error::QUERY_FAILED)
        );
        assert_eq!(
            reldb.sql.get("SELECT id FROM items", &[])?.unwrap()["id"],
            42.into()
        );
        Ok(())
    })();
    reldb.close()?;
    std::fs::remove_dir_all(dir).unwrap();
    outcome
}

#[test]
fn wrong_result_shape_cannot_write() -> HaiResult<()> {
    isolated(|| {
        assert_eq!(reldb.sql.get(INSERT, &[1.into()]), Err(Error::QUERY_FAILED));
        assert_eq!(
            reldb.sql.query(INSERT, &[2.into()]),
            Err(Error::QUERY_FAILED)
        );
        let returning = "INSERT INTO items VALUES (?) RETURNING id";
        assert_eq!(
            reldb.sql.execute(returning, &[3.into()]),
            Err(Error::QUERY_FAILED)
        );
        assert!(reldb.sql.query("SELECT id FROM items", &[])?.is_empty());
        assert_eq!(
            reldb.sql.get(returning, &[4.into()])?.unwrap()["id"],
            4.into()
        );
        Ok(())
    })
}

#[test]
fn trusted_identifiers_and_bound_values() -> HaiResult<()> {
    assert!(
        reldb
            .validateIdentifiers(&["orders", "_1", &"a".repeat(128)])
            .is_ok()
    );
    for bad in ["", "1bad", "a.b", "a b", "表", "id\0", &"a".repeat(129)] {
        assert_eq!(
            reldb.validateIdentifier(bad).unwrap_err().code,
            "hai:reldb:013"
        );
    }
    assert_eq!(reldb.quoteIdentifier("a\"b"), "\"a\"\"b\"");
    assert_eq!(reldb.escapeSqlString("it's"), "it''s");
    isolated(|| {
        let values = [
            SqlValue::Text("O'Brien ?".into()),
            SqlValue::Blob(vec![0, 255]),
            SqlValue::Null,
            SqlValue::Integer(i64::MAX),
        ];
        let row = reldb
            .sql
            .get("SELECT ? AS a, ? AS b, ? AS c, ? AS d", &values)?
            .unwrap();
        assert_eq!(row.into_values().collect::<Vec<_>>(), values);
        assert!(reldb.sql.get("SELECT * FROM items", &[])?.is_none());
        for bad in [
            "SELECT ?",
            "SELECT 1; SELECT 2",
            "SELECT * FROM private_data",
        ] {
            assert_eq!(reldb.sql.query(bad, &[]), Err(Error::QUERY_FAILED));
        }
        let saved = reldb.sql.execute(INSERT, &[42.into()])?;
        assert_eq!((saved.changes, saved.lastInsertRowid), (1, 42));
        assert_eq!(
            reldb.sql.execute(INSERT, &[42.into()]),
            Err(Error::DUPLICATE_ENTRY)
        );
        Ok(())
    })
}

#[test]
fn batch_and_result_transactions_are_atomic() -> HaiResult<()> {
    isolated(|| {
        let entry = Statement {
            sql: INSERT,
            params: &[1.into()],
        };
        let second = Statement {
            sql: INSERT,
            params: &[1.into()],
        };
        assert!(reldb.sql.batch(&[entry, second]).is_err());
        assert!(reldb.sql.query("SELECT * FROM items", &[])?.is_empty());
        let conflict = HaiError::new("app:item:001", 409, "冲突", "Conflict", "競合");
        let rejected: HaiResult<()> = reldb.tx.wrapResult(|tx| {
            tx.execute(INSERT, &[1.into()])?;
            assert!(tx.get("SELECT * FROM items", &[])?.is_some());
            assert_eq!(
                reldb.sql.query("SELECT 1", &[]),
                Err(Error::TRANSACTION_FAILED)
            );
            assert_eq!(reldb.close(), Err(Error::TRANSACTION_FAILED));
            core.err(conflict)
        });
        assert_eq!(rejected, Err(conflict));
        reldb.tx.wrapResult(|tx| {
            tx.batch(&[Statement {
                sql: INSERT,
                params: &[1.into()],
            }])?;
            assert_eq!(tx.query("SELECT * FROM items", &[])?.len(), 1);
            Ok(())
        })?;
        assert_eq!(reldb.sql.query("SELECT * FROM items", &[])?.len(), 1);
        Ok(())
    })
}

#[test]
fn unexpected_control_cannot_commit_or_replay_writes() -> HaiResult<()> {
    isolated(|| {
        assert!(reldb.sql.execute("BEGIN", &[]).is_err());
        let rejected = reldb.tx.wrapResult(|tx| {
            tx.execute(INSERT, &[1.into()])?;
            tx.execute("/* manual */ COMMIT", &[])
        });
        assert!(rejected.is_err());
        let rejected = reldb.tx.wrapResult(|tx| {
            tx.execute(INSERT, &[1.into()])?;
            assert!(
                tx.execute("INSERT OR ROLLBACK INTO items VALUES (?)", &[1.into()])
                    .is_err()
            );
            tx.execute(INSERT, &[2.into()])
        });
        assert_eq!(rejected, Err(Error::TRANSACTION_FAILED));
        let result: HaiResult<()> = reldb.tx.wrapResult(|tx| {
            tx.execute(INSERT, &[1.into()])?;
            panic!("transaction callback stopped");
        });
        assert_eq!(result, Err(Error::TRANSACTION_FAILED));
        assert!(reldb.sql.query("SELECT * FROM items", &[])?.is_empty());
        Ok(())
    })
}

#[test]
fn concurrent_calls_share_one_connection() -> HaiResult<()> {
    isolated(|| {
        std::thread::scope(|scope| {
            for id in 0..16 {
                scope.spawn(move || {
                    reldb
                        .tx
                        .wrapResult(|tx| tx.execute(INSERT, &[id.into()]))
                        .unwrap();
                });
            }
        });
        assert_eq!(reldb.sql.query("SELECT * FROM items", &[])?.len(), 16);
        Ok(())
    })
}

#[test]
#[cfg(feature = "dialects")]
fn executable_repository_reuses_the_transaction_and_page_bindings() -> HaiResult<()> {
    use hai_reldb::{CrudConfig, CrudQueryOptions, PaginationOptions};
    use serde_json::json;
    isolated(|| {
        reldb.ddl.createTable(
            "people",
            &json!({"id":{"type":"INTEGER","primaryKey":true},"name":{"type":"TEXT"}}),
            true,
        )?;
        let config = CrudConfig {
            table: "people",
            ..Default::default()
        };
        let people = reldb.crud.table(config)?;
        let row = |id: i32, name: &str| {
            std::collections::BTreeMap::from([
                ("id".into(), id.into()),
                ("name".into(), name.into()),
            ])
        };
        people.createMany(&[row(1, "a"), row(2, "b")])?;
        assert_eq!(
            people.createMany(&[row(3, "c"), row(1, "d")]),
            Err(Error::DUPLICATE_ENTRY)
        );
        assert_eq!(people.getById(3), Err(Error::RECORD_NOT_FOUND));
        let query = CrudQueryOptions {
            r#where: "id > ?",
            params: &[0.into()],
            orderBy: "id ASC",
            ..Default::default()
        };
        assert!(people.exists(query)?);
        assert_eq!(people.count(query)?, 2);
        let page = people.findPage(
            query,
            PaginationOptions {
                page: Some(2.),
                pageSize: Some(1.),
                ..Default::default()
            },
        )?;
        assert_eq!((page.page, page.pageSize, page.total), (2., 1., 2));
        assert_eq!(page.items, [row(2, "b")]);
        {
            let tx = reldb.tx.begin()?;
            tx.crud().table(config)?.create(&row(3, "pending"))?;
            assert!(tx.crud().table(config)?.existsById(3)?);
            assert_eq!(people.findById(3), Err(Error::TRANSACTION_FAILED));
        }
        assert!(!people.existsById(3)?);
        let tx = reldb.tx.begin()?;
        tx.crud().table(config)?.updateById(2, &row(3, "changed"))?;
        tx.commit()?;
        assert_eq!(people.findById(2)?, Some(row(2, "changed")));
        people.createOrUpdate(&row(2, "stored"))?;
        assert_eq!(people.getById(2)?, row(2, "stored"));
        assert_eq!(people.findAll(query)?.len(), 2);
        assert_eq!(people.deleteById(2)?.changes, 1);
        assert_eq!(reldb.tx.wrap(|_| 42)?, 42);
        reldb.ddl.dropTable("people", true)
    })
}

#[test]
fn dropped_manual_transaction_recovers_after_unwind() -> HaiResult<()> {
    isolated(|| {
        let result = std::panic::catch_unwind(|| {
            let tx = reldb.tx.begin().unwrap();
            tx.execute(INSERT, &[1_i64.into()]).unwrap();
            panic!("intentional callback unwind");
        });
        assert!(result.is_err());
        assert!(reldb.sql.get("SELECT id FROM items", &[])?.is_none());
        reldb.sql.execute(INSERT, &[1_i64.into()])?;
        Ok(())
    })
}
