//! 命令必须通过公开模块入口访问。独占进程内实例，避免不同场景互相重置状态。
#![cfg(feature = "memory")]

use hai_cache::{
    CacheValue as Value, CompareAndSwapOptions, HaiCacheError as Error, MemoryConfig, ScanOptions,
    SetOptions, cache,
};
use hai_core::HaiResult;
use serde_json::json;
use std::sync::{
    Mutex,
    atomic::{AtomicUsize, Ordering},
};

static GUARD: Mutex<()> = Mutex::new(());

fn isolated(test: impl FnOnce() -> HaiResult<()>) -> HaiResult<()> {
    let _guard = GUARD.lock().unwrap();
    cache.init(MemoryConfig)?;
    let outcome = test();
    cache.close()?;
    outcome
}

#[test]
fn lifecycle_and_snapshot() -> HaiResult<()> {
    let _guard = GUARD.lock().unwrap();
    assert_eq!(cache.kv.get("k"), Err(Error::NOT_INITIALIZED));
    cache.init(MemoryConfig)?;
    assert!(cache.isInitialized());
    let value = json!({"name":"Alice", "items":[1,2]});
    cache.kv.set("k", value.clone(), None)?;
    let mut copy = cache.kv.get("k")?.unwrap();
    copy["name"] = json!("Bob");
    assert_eq!(cache.kv.get("k")?, Some(value));
    cache.init(MemoryConfig)?;
    assert_eq!(cache.kv.get("k")?, None);
    cache.close()?;
    assert_eq!(cache.kv.ttl("k"), Err(Error::NOT_INITIALIZED));
    cache.close()
}

#[test]
fn conditions_and_expiry_are_checked_before_mutation() -> HaiResult<()> {
    isolated(|| {
        let nx = SetOptions {
            nx: true,
            ex: Some(60),
            ..Default::default()
        };
        let xx = SetOptions {
            xx: true,
            keepTtl: true,
            ..Default::default()
        };
        assert!(!cache.kv.set("k", 1, xx)?);
        assert!(cache.kv.set("k", 42, nx)?);
        assert!(!cache.kv.set("k", 7, nx)?);
        assert!(cache.kv.set("k", 42, xx)?);
        for invalid in [
            SetOptions { xx: true, ..nx },
            SetOptions {
                keepTtl: true,
                ..nx
            },
            SetOptions { px: Some(1), ..nx },
            SetOptions { ex: Some(0), ..nx },
            SetOptions {
                exat: Some(-1),
                ..Default::default()
            },
            SetOptions {
                pxat: Some(i64::MAX),
                ..Default::default()
            },
            SetOptions {
                ex: Some(9_007_199_254_741),
                ..nx
            },
        ] {
            assert_eq!(
                cache.kv.set("k", 99, invalid).unwrap_err().code,
                "hai:cache:016"
            );
            assert_eq!(cache.kv.get("k")?, Some(42.into()));
            assert!((1..=60).contains(&cache.kv.ttl("k")?));
        }
        assert!(cache.kv.persist("k")?);
        assert!(!cache.kv.persist("k")?);
        assert_eq!(cache.kv.ttl("k")?, -1);
        assert!(cache.kv.expire("k", 30)?);
        assert!(cache.kv.expireAt("k", 1)?);
        assert_eq!(cache.kv.ttl("k")?, -2);
        assert!(cache.kv.set(
            "k",
            42,
            SetOptions {
                pxat: Some(1),
                ..Default::default()
            }
        )?);
        assert_eq!(cache.kv.get("k")?, None);
        Ok(())
    })
}

#[test]
fn cas_distinguishes_missing_null_order_and_delete() -> HaiResult<()> {
    isolated(|| {
        let original = json!({"a":1,"b":2});
        let px = CompareAndSwapOptions {
            px: Some(60_000),
            keepTtl: false,
        };
        assert!(cache.kv.compareAndSwap("k", None, Some(Value::Null), px)?);
        assert!(!cache.kv.compareAndSwap("k", None, Some(1.into()), None)?);
        assert!(cache.kv.compareAndSwap(
            "k",
            Some(&Value::Null),
            Some(original.clone()),
            CompareAndSwapOptions {
                px: None,
                keepTtl: true
            }
        )?);
        assert!(
            !cache
                .kv
                .compareAndSwap("k", Some(&json!({"b":2,"a":1})), None, None)?
        );
        assert_eq!(
            cache.kv.compareAndSwap(
                "k",
                Some(&original),
                None,
                CompareAndSwapOptions {
                    keepTtl: true,
                    ..px
                }
            ),
            Err(Error::OPERATION_FAILED)
        );
        assert!(cache.kv.ttl("k")? > 0);
        assert!(cache.kv.compareAndSwap("k", Some(&original), None, None)?);
        assert_eq!(cache.kv.ttl("k")?, -2);
        Ok(())
    })
}

#[test]
fn json_numbers_follow_js_safe_integer_rules() -> HaiResult<()> {
    isolated(|| {
        cache.kv.set("n", 42.0, None)?;
        assert!(
            cache
                .kv
                .compareAndSwap("n", Some(&json!(42)), Some(json!(1.0)), None)?
        );
        assert_eq!(cache.kv.incr("n")?, 2);
        for value in [
            json!(1.1),
            json!(9_007_199_254_740_992_u64),
            json!(u64::MAX),
            json!(null),
        ] {
            cache.kv.set("n", value.clone(), None)?;
            assert_eq!(cache.kv.incr("n"), Err(Error::OPERATION_FAILED));
            assert_eq!(cache.kv.get("n")?, Some(value));
        }
        Ok(())
    })
}

#[test]
fn concurrent_cas_and_counters_are_atomic() -> HaiResult<()> {
    isolated(|| {
        let won = AtomicUsize::new(0);
        std::thread::scope(|scope| {
            for _ in 0..16 {
                scope.spawn(|| {
                    if cache
                        .kv
                        .compareAndSwap("claim", None, Some(true.into()), None)
                        .unwrap()
                    {
                        won.fetch_add(1, Ordering::Relaxed);
                    }
                    for _ in 0..50 {
                        cache.kv.incr("n").unwrap();
                    }
                });
            }
        });
        assert_eq!(won.load(Ordering::Relaxed), 1);
        assert_eq!(cache.kv.decr("n")?, 799);
        assert_eq!(cache.kv.decrBy("n", 800)?, -1);
        cache.kv.set("n", "9007199254740991", None)?;
        assert_eq!(cache.kv.incr("n"), Err(Error::OPERATION_FAILED));
        assert_eq!(cache.kv.get("n")?, Some("9007199254740991".into()));
        Ok(())
    })
}

#[test]
fn batch_scan_and_glob() -> HaiResult<()> {
    isolated(|| {
        cache.kv.mset(vec![
            ("item:1", 1.into()),
            ("item:2", 2.into()),
            ("item:😀", 3.into()),
            ("other", true.into()),
        ])?;
        assert_eq!(
            cache.kv.mget(&["item:2", "missing", "item:1"])?,
            [Some(2.into()), None, Some(1.into())]
        );
        assert_eq!(cache.kv.r#type("item:1")?, "string");
        assert_eq!(cache.kv.keys("item:??")?, ["item:😀"]);
        let options = || ScanOptions {
            r#match: Some("item:?"),
            count: Some(1),
        };
        let (cursor, keys) = cache.kv.scan("0", options())?;
        assert_eq!(keys, ["item:1"]);
        let (cursor, keys) = cache.kv.scan(&cursor, options())?;
        assert_eq!(cursor, "0");
        assert_eq!(keys, ["item:2"]);
        for bad in ["", "-1", "18446744073709551616", "000000000000000000000"] {
            assert_eq!(cache.kv.scan(bad, options()), Err(Error::INVALID_SCAN));
        }
        assert_eq!(cache.kv.exists(&["other", "other"])?, 2);
        assert_eq!(cache.kv.del(&["other", "other"])?, 1);
        Ok(())
    })
}

#[test]
fn collections_share_types_ttl_and_delete_empty_keys() -> HaiResult<()> {
    isolated(|| {
        let fields = json!({"a": 5, "b": "text"});
        assert_eq!(
            cache.hash.hset("h", fields.as_object().unwrap().clone())?,
            2
        );
        assert_eq!(cache.kv.get("h"), Err(Error::OPERATION_FAILED));
        assert_eq!(cache.kv.mget(&["h"])?, vec![None]);
        assert!(cache.kv.expire("h", 60)?);
        assert_eq!(cache.hash.hincrBy("h", "a", 2)?, 7);
        assert_eq!(
            cache.hash.hincrBy("h", "b", 2),
            Err(Error::OPERATION_FAILED)
        );
        assert!(cache.kv.ttl("h")? > 0);
        assert_eq!(cache.hash.hdel("h", &["a", "b"])?, 2);
        assert_eq!(cache.kv.r#type("h")?, "none");
        assert_eq!(cache.list.rpush("l", vec![json!(1), json!(2)])?, 2);
        assert_eq!(cache.list.lrange("l", -1, -1)?, vec![json!(2)]);
        cache.list.ltrim("l", 0, -4)?;
        assert_eq!(cache.kv.exists(&["l"])?, 0);
        assert_eq!(cache.set_.sadd("s", vec![json!(1), json!(1), json!(2)])?, 2);
        assert!(cache.set_.srandmember("s", Some(-4_294_967_295)).is_err());
        assert_eq!(
            cache
                .set_
                .srandmember("s", Some(4_294_967_296))?
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert_eq!(cache.set_.spop("s", Some(2))?.as_array().unwrap().len(), 2);
        assert_eq!(cache.kv.r#type("s")?, "none");
        Ok(())
    })
}

#[test]
fn score_order_and_validation_are_atomic() -> HaiResult<()> {
    use hai_cache::{ScoreRange, ZMember};
    isolated(|| {
        let item = |member: &str, score| ZMember {
            member: member.to_owned(),
            score,
        };
        cache
            .zset
            .zadd("board", vec![item("z", 1.0), item("a", 1.0)])?;
        assert_eq!(cache.zset.zrank("board", "a")?, Some(0));
        assert_eq!(
            cache
                .zset
                .zadd("board", vec![item("a", 2.0), item("bad", f64::NAN)]),
            Err(Error::OPERATION_FAILED)
        );
        assert_eq!(
            cache.zset.zcount("board", ScoreRange::new("(1", "+inf")?)?,
            0
        );
        assert_eq!(cache.zset.zremRangeByRank("board", 0, -1)?, 2);
        assert_eq!(cache.kv.exists(&["board"])?, 0);
        Ok(())
    })
}

#[test]
fn lock_requires_current_owner_for_each_release() -> HaiResult<()> {
    use hai_cache::LockOptions;
    isolated(|| {
        let owner = cache.lock.acquire("task", LockOptions::default())?.unwrap();
        assert_eq!(cache.lock.acquire("task", LockOptions::default())?, None);
        assert_eq!(
            cache
                .lock
                .acquire(
                    "task",
                    LockOptions {
                        owner: Some(&owner),
                        ttl: None
                    }
                )?
                .as_deref(),
            Some(owner.as_str())
        );
        assert!(!cache.lock.extend("task", 1, "invalid")?);
        assert!(cache.lock.release("task", &owner)?);
        assert!(cache.lock.isLocked("task")?);
        assert!(cache.lock.release("task", &owner)?);
        assert!(!cache.lock.isLocked("task")?);
        Ok(())
    })
}

#[test]
fn redis_set_uses_server_clock_and_validated_arguments() -> HaiResult<()> {
    let relative = SetOptions {
        nx: true,
        ex: Some(5),
        ..Default::default()
    };
    assert_eq!(relative.expiresAt(17)?, Some(5017));
    assert_eq!(
        relative.redisArguments(17)?.collect::<Vec<_>>(),
        [("EX", Some(5)), ("NX", None)]
    );
    let kept = SetOptions {
        xx: true,
        keepTtl: true,
        ..Default::default()
    };
    assert_eq!(
        kept.redisArguments(0)?.collect::<Vec<_>>(),
        [("XX", None), ("KEEPTTL", None)]
    );
    assert!(
        SetOptions {
            px: Some(20),
            ..kept
        }
        .redisArguments(0)
        .is_err()
    );
    Ok(())
}
