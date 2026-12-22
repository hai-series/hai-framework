//! 独立的原生消费者。与 Node 示例使用相同输入，输出可比较的业务结果。

use hai_cache::{MemoryConfig, SetOptions, cache};
use hai_core::{Environment, HaiResult, core};
use hai_reldb::{SqlValue, SqliteConfig, Statement, reldb};
use serde_json::{Value, json};

fn run() -> HaiResult<Value> {
    let value = core.ok(42)?;
    let row = reldb
        .sql
        .get("SELECT ? AS id", &[SqlValue::Integer(value)])?;
    let id = match row.as_ref().and_then(|item| item.get("id")) {
        Some(SqlValue::Integer(id)) => Some(*id),
        _ => None,
    };

    reldb
        .sql
        .execute("CREATE TABLE items(id INTEGER PRIMARY KEY)", &[])?;
    let rejected = reldb.tx.wrapResult(|tx| {
        tx.execute("INSERT INTO items VALUES (?)", &[value.into()])?;
        reldb.validateIdentifier("1bad")
    });
    let rows = reldb.sql.query("SELECT id FROM items", &[])?;
    let insert = || Statement {
        sql: "INSERT INTO items VALUES (?)",
        params: &[SqlValue::Integer(1)],
    };
    let duplicate = reldb.sql.batch(&[insert(), insert()]);
    let empty_after_batch = reldb.sql.get("SELECT id FROM items", &[])?.is_none();

    let options = SetOptions {
        nx: true,
        ex: Some(60),
        ..Default::default()
    };
    let first = cache.kv.set("k", value, options)?;
    let second = cache.kv.set("k", 7, options)?;
    let invalid = cache.kv.set(
        "k",
        99,
        SetOptions {
            xx: true,
            ..options
        },
    );
    let actual = cache.kv.get("k")?;
    let swapped = cache
        .kv
        .compareAndSwap("k", Some(&json!(42)), Some(json!(43)), None)?;
    let production = Environment {
        NODE_ENV: Some("production".into()),
        ..Default::default()
    };

    Ok(json!({
        "ok": value,
        "shared": core.module.requiresSharedState(&production),
        "identifiers": [
            core.id.isValidUUID("f47ac10b-58cc-4372-a567-0e02b2c3d479"),
            core.id.isValidNanoId("ab-_", 4),
            reldb.validateIdentifier("orders").is_ok()
        ],
        "id": id,
        "transactionError": rejected.err().map(|error| error.code),
        "remaining": rows.len(),
        "batchError": duplicate.err().map(|error| (error.code, error.httpStatus)),
        "emptyAfterBatch": empty_after_batch,
        "writes": [first, second],
        "invalidSet": invalid.err().map(|error| error.code),
        "stored": actual,
        "swapped": swapped,
        "ttl": cache.kv.ttl("k")?,
        "values": cache.kv.mget(&["k", "missing"])?,
        "final": cache.kv.get("k")?,
    }))
}

fn main() -> HaiResult<()> {
    reldb.init(SqliteConfig::new(":memory:"))?;
    let result = cache.init(MemoryConfig).and_then(|()| run());
    let cache_closed = cache.close();
    let db_closed = reldb.close();
    let report = result?;
    cache_closed?;
    db_closed?;
    println!("{report}");
    Ok(())
}
