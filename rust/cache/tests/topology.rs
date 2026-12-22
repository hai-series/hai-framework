//! 一次性三主集群与 Sentinel，所有凭据来自本次测试环境。
#![cfg(feature = "topology")]
use hai_cache::{
    HaiCacheError as Error, RedisClusterConfig, RedisSentinelConfig, ScanOptions, cache,
};
use hai_core::HaiResult;
use redis::{
    RedisConnectionInfo,
    cluster::ClusterClient,
    sentinel::{SentinelClient, SentinelNodeConnectionInfo, SentinelServerType},
};
use serde_json::json;

#[test]
#[ignore = "需要本地 Redis 集群与 Sentinel"]
fn topology() -> HaiResult<()> {
    let base: u16 = std::env::var("HAI_TEST_REDIS_BASE")
        .unwrap()
        .parse()
        .unwrap();
    let password = std::env::var("HAI_TEST_DB_PASSWORD").unwrap();
    let url = |i: u16| format!("redis://:{password}@127.0.0.1:{}/", base + i);
    let client = ClusterClient::builder((0..3).map(url))
        .retries(0)
        .build()
        .map_err(|_| Error::CONFIG_ERROR)?;
    let mut config = RedisClusterConfig::new(client);
    config.keyPrefix = "scope[*]:".into();
    let service = cache.init(config)?;
    assert_eq!(service.ping()?, "PONG");
    for key in ["a", "b", "c", "outside"] {
        assert!(service.kv.set(key, key, None)?);
    }
    assert_eq!(
        service.kv.mget(&["c", "b", "missing"])?,
        [Some(json!("c")), Some(json!("b")), None]
    );
    assert_eq!(service.kv.exists(&["b", "c"])?, 2);
    // 跨过两处分批边界，校验重复键计数、空值和输入顺序。
    let repeated: Vec<_> = ["b", "missing", "a"]
        .into_iter()
        .cycle()
        .take(131)
        .collect();
    assert_eq!(service.kv.exists(&repeated)?, 87);
    let page = service.kv.mget(&repeated)?;
    assert_eq!(page.len(), repeated.len());
    for (key, result) in repeated.into_iter().zip(page) {
        assert_eq!(result, (key != "missing").then(|| json!(key)));
    }
    let (next, _) = service.kv.scan("0", ScanOptions::default())?;
    assert_ne!(next, "0");
    assert_eq!(
        service.kv.scan(
            &next,
            ScanOptions {
                r#match: Some("a*"),
                count: None
            }
        ),
        Err(Error::SCAN_TOPOLOGY_CHANGED)
    );
    assert_eq!(
        service.kv.mset(vec![("a", json!(1)), ("b", json!(2))]),
        Err(Error::CROSS_SLOT)
    );
    assert_eq!(service.kv.get("a")?, Some(json!("a")));
    assert_eq!(service.set_.sunion(&["a", "b"]), Err(Error::CROSS_SLOT));
    service
        .kv
        .mset(vec![("{same}:1", json!(1)), ("{same}:2", json!(2))])?;
    assert_eq!(service.kv.get("{same}:2")?, Some(json!(2)));
    assert_eq!(service.kv.keys("?")?, ["a", "b", "c"]);
    assert_eq!(service.kv.del(&["a", "c"])?, 2);
    service.close()?;
    assert_eq!(service.ping(), Err(Error::NOT_INITIALIZED));
    let auth = RedisConnectionInfo::default().set_password(&password);
    let info = SentinelNodeConnectionInfo::default().set_redis_connection_info(auth);
    let client = SentinelClient::build(
        vec![url(4)],
        "pilot".into(),
        Some(info),
        SentinelServerType::Master,
    )
    .map_err(|_| Error::CONFIG_ERROR)?;
    let service = cache.init(RedisSentinelConfig::new(client))?;
    assert_eq!(service.ping()?, "PONG");
    assert!(service.kv.set("key", 12, None)?);
    assert_eq!(service.kv.get("key")?, Some(json!(12)));
    #[cfg(feature = "rate-limit")]
    {
        let store = hai_core::core
            .access
            .createCacheRateLimitStore(&service, "pilot", false)?;
        let mut limiter = hai_core::core.access.createRateLimiter(store, 60000, 1)?;
        let first = limiter.increment("client")?;
        assert!(first.retryAfter.is_none());
        let second = limiter.increment("client")?;
        assert_eq!(first.reset, second.reset);
        assert!(second.retryAfter.is_some());
    }
    service.close()
}
