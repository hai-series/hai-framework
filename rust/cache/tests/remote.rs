//! 只访问本机的一次性 Redis，命令和日志不得输出凭据。
#![cfg(feature = "redis")]
use hai_cache::{
    HaiCacheError as Error, LockOptions, RedisConfig, ScoreRange, SetOptions, ZMember, cache,
};
use hai_core::HaiResult;
use serde_json::json;

#[test]
#[ignore = "需要临时 Redis 容器"]
fn real_redis() -> HaiResult<()> {
    let password = std::env::var("HAI_TEST_DB_PASSWORD").unwrap();
    let port = std::env::var("HAI_TEST_REDIS").unwrap();
    let client = redis::Client::open(format!("redis://:{password}@127.0.0.1:{port}/"))
        .map_err(|_| Error::CONNECTION_FAILED)?;
    let mut config = RedisConfig::new(client.clone());
    config.keyPrefix = "hai:[prefix]:".into();
    let service = cache.init(config)?;
    assert_eq!(service.ping()?, "PONG");
    let nx = SetOptions {
        nx: true,
        ex: Some(30),
        ..Default::default()
    };
    let value = json!({"order":"a","data":[true,null]});
    assert!(service.kv.set("k", value.clone(), nx)?);
    assert!(!service.kv.set("k", 42, nx)?);
    let mut db = client
        .get_connection()
        .map_err(|_| Error::CONNECTION_FAILED)?;
    let stored: String = redis::cmd("GET")
        .arg("hai:[prefix]:k")
        .query(&mut db)
        .unwrap();
    assert_eq!(stored, r#"{"order":"a","data":[true,null]}"#);
    assert!(
        service
            .kv
            .compareAndSwap("k", Some(&value), Some(json!(41)), None)?
    );
    assert_eq!(service.kv.incr("k")?, 42);
    let js = r#"{"2":"first","10":"next","values":[1,0,0.000001,1e-7,1e+21]}"#;
    let _: String = redis::cmd("SET")
        .arg("hai:[prefix]:shared")
        .arg(js)
        .query(&mut db)
        .unwrap();
    let native = json!({"values":[1.0,-0.0,1e-6,1e-7,1e21],"10":"next","2":"first"});
    assert!(
        service
            .kv
            .compareAndSwap("shared", Some(&native), Some(native.clone()), None)?
    );
    let written: String = redis::cmd("GET")
        .arg("hai:[prefix]:shared")
        .query(&mut db)
        .unwrap();
    assert_eq!(written, js);
    assert_eq!(service.kv.del(&["shared"])?, 1);
    assert_eq!(service.set_.sadd("same", vec![json!(1.0), json!(1)])?, 1);
    assert_eq!(service.kv.del(&["same"])?, 1);
    assert_eq!(service.kv.keys("*")?, ["k"]);
    service
        .hash
        .hset("h", json!({"a":1}).as_object().unwrap().clone())?;
    assert_eq!(service.hash.hincrBy("h", "a", 2)?, 3);
    assert_eq!(service.hash.hgetall("h")?["a"], json!(3));
    service
        .list
        .rpush("queue", vec![json!("first"), json!("last")])?;
    assert_eq!(
        service.list.blpop(1.0, &["queue"])?,
        Some(("queue".into(), json!("first")))
    );
    assert_eq!(service.list.rpop("queue")?, Some(json!("last")));
    assert_eq!(
        service
            .set_
            .sadd("set", vec![json!(1), json!(1), json!(2)])?,
        2
    );
    assert_eq!(service.set_.scard("set")?, 2);
    service.zset.zadd(
        "board",
        vec![ZMember {
            member: "a".into(),
            score: 1.5,
        }],
    )?;
    assert_eq!(
        service
            .zset
            .zcount("board", ScoreRange::new("(1", "+inf")?)?,
        1
    );
    assert_eq!(service.zset.zrange("board", 0, -1)?[0].member, "a");
    let owner = service
        .lock
        .acquire("job", LockOptions::default())?
        .unwrap();
    assert!(!service.lock.release("job", "wrong")?);
    assert!(service.lock.extend("job", 60, &owner)?);
    assert!(service.lock.release("job", &owner)?);
    let replay = service.createRedisReplay(60000, 2)?;
    assert!(replay.append("stream", 1, "first")?);
    assert!(replay.append("stream", 1, "repeat")?);
    assert!(!replay.append("stream", 3, "gap")?);
    assert_eq!(
        replay.read("stream", 0, 10)?,
        Some(vec![(1, "first".into())])
    );
    assert_eq!(service.list.blpop(0.01, &["empty"])?, None);
    std::thread::scope(|scope| -> HaiResult<()> {
        let waiting = scope.spawn(|| service.list.brpop(0.0, &["empty"]));
        std::thread::sleep(std::time::Duration::from_millis(60));
        service.close()?;
        assert_eq!(waiting.join().unwrap(), Err(Error::NOT_INITIALIZED));
        Ok(())
    })?;
    assert_eq!(service.kv.get("k"), Err(Error::NOT_INITIALIZED));
    Ok(())
}
