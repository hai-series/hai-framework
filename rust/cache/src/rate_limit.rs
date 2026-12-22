//! 以真实 Cache 快照实现 Core 的原子限流契约。
use crate::{Cache, CompareAndSwapOptions};
use hai_core::{HaiResult, RateLimitCache};
use serde_json::Value;

macro_rules! rate_limit_cache {
    ($ty:ty,$name:literal) => {
        impl RateLimitCache for $ty {
            fn backend(&self) -> &str {
                if self.isInitialized() { $name } else { "" }
            }
            fn read(&self, key: &str) -> HaiResult<Option<Value>> {
                self.kv.get(key)
            }
            fn compareAndSwap(
                &self,
                key: &str,
                old: Option<&Value>,
                next: Value,
                px: Option<i64>,
            ) -> HaiResult<bool> {
                self.kv.compareAndSwap(
                    key,
                    old,
                    Some(next),
                    CompareAndSwapOptions {
                        keepTtl: px.is_none(),
                        px,
                    },
                )
            }
        }
    };
}
rate_limit_cache!(Cache, "memory");
#[cfg(feature = "redis")]
rate_limit_cache!(crate::RedisCache, "redis");
