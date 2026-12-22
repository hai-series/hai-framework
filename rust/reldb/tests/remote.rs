//! 由 rust/bindings/tests/drivers.mjs 提供一次性本机数据库。
#![cfg(all(feature = "postgres", feature = "mysql"))]

use hai_core::HaiResult;
use hai_reldb::{HaiReldbError as Error, SqlValue, Statement, reldb};

fn exercise() -> HaiResult<()> {
    // 测试库由容器夹具独占。信息模式不列出会话临时表。
    reldb.sql.execute(
        "CREATE TABLE hai_columns_demo (id INTEGER PRIMARY KEY, note VARCHAR(255))",
        &[],
    )?;
    let table = reldb.crud.table(hai_reldb::CrudConfig {
        table: "hai_columns_demo",
        ..Default::default()
    })?;
    let row = hai_reldb::QueryRow::from([
        ("id".to_owned(), 42.into()),
        ("note".to_owned(), "hello".into()),
    ]);
    table.create(&row)?;
    assert_eq!(table.getById(42)?, row);
    let tx = reldb.tx.begin()?;
    let page = tx.queryPage(hai_reldb::PaginationQueryOptions {
        sql: "SELECT id FROM hai_columns_demo WHERE id = ?",
        params: &[42.into()],
        ..Default::default()
    })?;
    assert_eq!(page.total, 1);
    assert_eq!(page.items[0]["id"], SqlValue::Integer(42));
    tx.rollback()?;
    let mut names = reldb.schemaColumns("hai_columns_demo")?;
    names.sort();
    assert_eq!(names, ["id", "note"]);
    reldb.sql.execute(
        "CREATE TEMPORARY TABLE hai_native_demo (id INTEGER PRIMARY KEY, note VARCHAR(255))",
        &[],
    )?;
    let insert = "INSERT INTO hai_native_demo (id, note) VALUES (?, ?)";
    let params = [42.into(), "O'Brien ? 中文".into()];
    assert_eq!(reldb.sql.execute(insert, &params)?.changes, 1);
    assert_eq!(
        reldb.sql.execute(insert, &params),
        Err(Error::DUPLICATE_ENTRY)
    );
    let item = reldb
        .sql
        .get(
            "SELECT id, note FROM hai_native_demo WHERE id = ?",
            &[42.into()],
        )?
        .unwrap();
    assert_eq!(item["id"], params[0]);
    assert_eq!(item["note"], params[1]);
    let result = reldb.tx.wrapResult(|tx| {
        tx.execute(insert, &[43.into(), SqlValue::Null])?;
        assert!(
            tx.get("SELECT id FROM hai_native_demo WHERE id = ?", &[43.into()])?
                .is_some()
        );
        Err::<(), _>(Error::CONFIG_ERROR)
    });
    assert_eq!(result, Err(Error::CONFIG_ERROR));
    assert!(
        reldb
            .sql
            .get("SELECT id FROM hai_native_demo WHERE id = ?", &[43.into()])?
            .is_none()
    );
    let records = [
        Statement {
            sql: insert,
            params: &[43.into(), "new".into()],
        },
        Statement {
            sql: insert,
            params: &params,
        },
    ];
    assert_eq!(reldb.sql.batch(&records), Err(Error::DUPLICATE_ENTRY));
    assert_eq!(
        reldb
            .sql
            .query("SELECT id FROM hai_native_demo", &[])?
            .len(),
        1
    );
    reldb.sql.batch(&records[..1])?;
    assert_eq!(
        reldb
            .sql
            .query("SELECT id FROM hai_native_demo", &[])?
            .len(),
        2
    );
    Ok(())
}

#[test]
#[ignore = "需要临时 PostgreSQL 和 MySQL 容器"]
fn real_databases() -> HaiResult<()> {
    let password = std::env::var("HAI_TEST_DB_PASSWORD").unwrap();
    let port = |name: &str| std::env::var(name).unwrap().parse::<u16>().unwrap();
    let pg = postgres::Config::new()
        .host("127.0.0.1")
        .port(port("HAI_TEST_PG"))
        .user("pilot")
        .password(&password)
        .dbname("pilot")
        .connect(postgres::NoTls)
        .map_err(|_| Error::CONNECTION_FAILED)?;
    reldb.init(pg)?;
    exercise()?;
    reldb.close()?;
    let opts = mysql::OptsBuilder::new()
        .ip_or_hostname(Some("127.0.0.1"))
        .tcp_port(port("HAI_TEST_MYSQL"))
        .user(Some("pilot"))
        .pass(Some(password))
        .db_name(Some("pilot"))
        .prefer_socket(false);
    reldb.init(mysql::Conn::new(opts).map_err(|_| Error::CONNECTION_FAILED)?)?;
    exercise()?;
    reldb.close()
}
