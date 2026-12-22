//! 与 Node 的 operations.mjs 使用相同的输入规模、预热轮数和统计方式。
use hai_cache::{MemoryConfig, SetOptions, cache};
use hai_core::core;
use hai_reldb::{SqliteConfig, reldb};
use std::{hint::black_box, time::Instant};

fn measure<T>(name: &str, count: usize, operation: impl Fn(usize) -> T) {
    let mut samples = Vec::with_capacity(13);
    for round in 0..16 {
        let start = Instant::now();
        for index in 0..count {
            black_box(operation(index & 255));
        }
        if round >= 3 {
            samples.push(start.elapsed().as_nanos() / count as u128);
        }
    }
    samples.sort_unstable();
    println!("{name} {} ns/op", samples[6]);
}

fn main() {
    let keys: Vec<_> = (0..256).map(|i| format!("pilot_key_{i}")).collect();
    let ids: Vec<_> = (0..256).map(|_| core.id.uuid()).collect();
    reldb.init(SqliteConfig::new(":memory:")).unwrap();
    cache.init(MemoryConfig).unwrap();
    let options = SetOptions {
        px: Some(60_000),
        ..Default::default()
    };
    measure("core.id.isValidUUID", 200_000, |i| {
        core.id.isValidUUID(&ids[i])
    });
    measure("reldb.validateIdentifier", 200_000, |i| {
        reldb.validateIdentifier(&keys[i]).unwrap()
    });
    measure("cache.kv.set(px)", 15_000, |i| {
        cache.kv.set(&keys[i], 42, options).unwrap()
    });
    measure("cache.kv.get", 15_000, |i| {
        cache.kv.get(&keys[i]).unwrap().unwrap()
    });
    measure("reldb.sql.get", 3_000, |_| {
        reldb
            .sql
            .get("SELECT ? AS id", &[42.into()])
            .unwrap()
            .unwrap()
    });
    cache.close().unwrap();
    reldb.close().unwrap();
}
