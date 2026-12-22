//! 内存 KV 与共享 SET 策略。关闭 memory 特性时不引入 JSON 或 KV 存储。

#[cfg(feature = "cursor")]
mod cursor;
#[cfg(feature = "cursor")]
pub use cursor::{cluster_cursor, master_order, next_cursor};
mod diagnostics;
pub use diagnostics::RedisDiagnostic;
mod options;
pub use options::{
    SetOptions, cas_policy, independent_batch, lock_key, lock_ttl, retry_delay, valid_cursor,
    valid_owner, valid_replay,
};
#[cfg(feature = "memory")]
mod kv;
#[cfg(feature = "memory")]
mod providers;
#[cfg(feature = "memory")]
mod scan;

#[cfg(feature = "memory")]
pub use kv::{CompareAndSwapOptions, Kv};
#[cfg(feature = "memory")]
pub use scan::{ScanOptions, cluster_position, redis_keys, redis_pattern};
#[cfg(feature = "memory")]
pub use serde_json::Value as CacheValue;

mod types;
pub use types::HaiCacheError;
#[cfg(feature = "memory")]
mod config;
#[cfg(feature = "memory")]
mod runtime;
#[cfg(feature = "memory")]
pub use config::{CacheConfig, MemoryConfig};
#[cfg(feature = "redis")]
pub use providers::redis::{
    RedisCache, RedisConfig, RedisHash, RedisKv, RedisList, RedisLock, RedisReplay, RedisSet,
    RedisZSet,
};
#[cfg(feature = "topology")]
pub use providers::redis::{RedisClusterConfig, RedisSentinelConfig};
#[cfg(feature = "memory")]
pub use runtime::{Cache, cache};

#[cfg(all(feature = "memory", target_arch = "wasm32"))]
pub use providers::memory::set_clock;
#[cfg(feature = "memory")]
mod collections;
#[cfg(feature = "memory")]
mod lock;
#[cfg(feature = "memory")]
mod zset;
#[cfg(feature = "memory")]
pub use collections::{Hash, List, Set};
#[cfg(feature = "memory")]
pub use lock::{Lock, LockOptions};
#[cfg(feature = "memory")]
pub use zset::{ScoreRange, ZMember, ZSet};

#[cfg(all(feature = "rate-limit", not(target_arch = "wasm32")))]
mod rate_limit;
