//! 原生 Redis 后端。连接显式归属于返回句柄，命令失败不自动重放。
#![allow(non_snake_case)]
use crate::{Cache, CacheConfig, HaiCacheError as Error, valid_replay};
use hai_core::HaiResult;
use redis::{Cmd, FromRedisValue, cmd};
use serde_json::Value;
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

mod collections;
mod kv;
mod lock;
mod snapshot;
mod zset;

mod connection;
pub use connection::RedisConfig;
use connection::{Config, Driver};
#[cfg(feature = "topology")]
mod topology;
#[cfg(feature = "topology")]
pub use connection::{RedisClusterConfig, RedisSentinelConfig};

struct State {
    config: Config,
    db: Mutex<Option<Driver>>,
}

impl State {
    fn key(&self, key: &str) -> String {
        format!("{}{key}", self.config.keyPrefix)
    }
    fn keys(&self, keys: &[&str]) -> Vec<String> {
        keys.iter().map(|s| self.key(s)).collect()
    }
    // Redis Cluster 的批量写入及集合运算必须在单槽内完成，禁止驱动拆分原子操作。
    fn atomic_keys(&self, keys: &[&str]) -> HaiResult<Vec<String>> {
        let actual = self.keys(keys);
        #[cfg(feature = "topology")]
        if self.config.clustered()
            && let Some((first, tail)) = actual.split_first()
        {
            use redis::cluster_routing::Slot;
            let slot = Slot::for_key(first);
            if tail.iter().any(|key| Slot::for_key(key) != slot) {
                return Err(Error::CROSS_SLOT);
            }
        }
        Ok(actual)
    }
    fn run<T: FromRedisValue>(&self, query: &Cmd) -> HaiResult<T> {
        let mut slot = self.db.lock().map_err(|_| Error::CONNECTION_FAILED)?;
        let db = slot.as_mut().ok_or(Error::NOT_INITIALIZED)?;
        query
            .query(db.connection())
            .map_err(|error| match error.code() {
                Some("CROSSSLOT") => Error::CROSS_SLOT,
                _ => Error::OPERATION_FAILED,
            })
    }
}

fn decode(raw: String) -> Value {
    serde_json::from_str(&raw).unwrap_or(Value::String(raw))
}

macro_rules! operations {
    ($($name:ident,$description:literal);+) => {$(
        #[doc=$description]
        pub struct $name(Arc<State>);
    )+};
}
operations!(
    RedisKv,"Redis 键值操作。";
    RedisHash,"Redis 哈希操作。";
    RedisList,"Redis 列表操作。";
    RedisSet,"Redis 集合操作。";
    RedisZSet,"Redis 有序集合操作。";
    RedisLock,"Redis 租约操作。"
);

/// 通过 cache.init(RedisConfig) 获取，关闭后所有操作均拒绝继续执行。
pub struct RedisCache {
    /// 键值。
    pub kv: RedisKv,
    /// 哈希。
    pub hash: RedisHash,
    /// 列表。
    pub list: RedisList,
    /// 集合。
    pub set_: RedisSet,
    /// 有序集合。
    pub zset: RedisZSet,
    /// 锁。
    pub lock: RedisLock,
}

impl RedisCache {
    fn connect(config: Config) -> HaiResult<RedisCache> {
        if config.timeout.is_zero() {
            return Err(Error::CONFIG_ERROR);
        }
        let db = config.open(Duration::ZERO)?;
        let state = Arc::new(State {
            config,
            db: Mutex::new(Some(db)),
        });
        let _: String = state.run(&cmd("PING"))?;
        Ok(RedisCache {
            kv: RedisKv(state.clone()),
            hash: RedisHash(state.clone()),
            list: RedisList(state.clone()),
            set_: RedisSet(state.clone()),
            zset: RedisZSet(state.clone()),
            lock: RedisLock(state),
        })
    }
}
impl RedisCache {
    /// 返回不含凭据的连接设置。
    pub fn config(&self) -> Option<(&str, Duration)> {
        let config = &self.kv.0.config;
        self.isInitialized()
            .then_some((&config.keyPrefix, config.timeout))
    }
    /// 查询服务器状态。
    pub fn ping(&self) -> HaiResult<String> {
        self.kv.0.run(&cmd("PING"))
    }
    /// 模块是否仍持有当前连接。
    pub fn isInitialized(&self) -> bool {
        self.kv.0.db.lock().is_ok_and(|db| db.is_some())
    }
    /// 释放连接，重复调用安全。
    pub fn close(&self) -> HaiResult<()> {
        self.kv
            .0
            .db
            .lock()
            .map_err(|_| Error::CONNECTION_FAILED)?
            .take();
        Ok(())
    }
    /// 为顺序文本重放指定过期时间与保留长度。
    pub fn createRedisReplay(&self, ttl_ms: i64, max_length: i64) -> HaiResult<RedisReplay> {
        if !valid_replay(ttl_ms, max_length) {
            return Err(Error::CONFIG_ERROR);
        }
        Ok(RedisReplay {
            state: self.kv.0.clone(),
            ttl_ms,
            max_length,
        })
    }
}

/// Redis Streams 重放。脚本与 Node 共用，重复序号保留首次写入。
pub struct RedisReplay {
    state: Arc<State>,
    ttl_ms: i64,
    max_length: i64,
}

impl RedisReplay {
    /// 原子追加一项并更新 TTL。
    pub fn append(&self, key: &str, sequence: i64, text: &str) -> HaiResult<bool> {
        self.state.run(
            cmd("EVAL")
                .arg(include_str!("append.lua"))
                .arg(1)
                .arg(self.state.key(key))
                .arg(sequence)
                .arg(self.max_length)
                .arg(self.ttl_ms)
                .arg(text),
        )
    }
    /// 读取指定序号之后的内容。历史丢失返回 None。
    pub fn read(&self, key: &str, after: i64, limit: i64) -> HaiResult<Option<Vec<(i64, String)>>> {
        self.state.run(
            cmd("EVAL")
                .arg(include_str!("read.lua"))
                .arg(1)
                .arg(self.state.key(key))
                .arg(after)
                .arg(limit),
        )
    }
}
