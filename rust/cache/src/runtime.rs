use crate::{HaiCacheError, Kv, MemoryConfig, providers::memory::Store};
use crate::{Hash, List, Lock, Set, ZSet};
use hai_core::{Environment, HaiResult, core};

/// 进程内模块入口，所有线程共享该实例。
#[allow(non_upper_case_globals)]
pub static cache: Cache = Cache {
    kv: Kv::new(),
    hash: Hash,
    list: List,
    set_: Set,
    zset: ZSet,
    lock: Lock,
};

/// 仅供开发和显式测试使用，不能替代共享 Redis。
#[non_exhaustive]
pub struct Cache {
    /// JSON 键值操作。
    pub kv: Kv,
    /// 字段与整数计数器。
    pub hash: Hash,
    /// 双端列表操作。
    pub list: List,
    /// JSON 集合。
    pub set_: Set,
    /// 按分数和成员排列的集合。
    pub zset: ZSet,
    /// 可重入的本地锁。
    pub lock: Lock,
}

impl Cache {
    /// 内存配置重置进程级实例。Redis 配置返回拥有独立连接的句柄。
    pub fn init<C: crate::CacheConfig>(&self, config: C) -> HaiResult<C::Handle> {
        config.connect(self)
    }

    pub(crate) fn init_memory(&self, _: MemoryConfig) -> HaiResult<()> {
        if core.module.requiresSharedState(&Environment::current()) {
            return Err(HaiCacheError::CONFIG_ERROR);
        }
        *self
            .kv
            .0
            .try_lock()
            .map_err(|_| HaiCacheError::CONFIG_ERROR)? = Some(Store::default());
        Ok(())
    }

    /// 返回当前配置，不暴露外部连接信息。
    pub fn config(&self) -> Option<MemoryConfig> {
        self.isInitialized().then_some(MemoryConfig)
    }

    /// 与远程驱动返回相同的存活标志。
    pub fn ping(&self) -> HaiResult<&'static str> {
        self.isInitialized()
            .then_some("PONG")
            .ok_or(HaiCacheError::NOT_INITIALIZED)
    }
    /// 返回当前初始化状态。
    #[allow(non_snake_case)]
    pub fn isInitialized(&self) -> bool {
        self.kv.0.lock().is_ok_and(|store| store.is_some())
    }

    /// 清空缓存和过期索引，重复调用安全。
    pub fn close(&self) -> HaiResult<()> {
        *self
            .kv
            .0
            .lock()
            .map_err(|_| HaiCacheError::OPERATION_FAILED)? = None;
        Ok(())
    }
}
