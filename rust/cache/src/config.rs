/// 内存后端没有额外配置字段。
pub struct MemoryConfig;

/// 根据配置选择后端，连接的所有权由返回的句柄表示。
pub trait CacheConfig {
    /// 内存使用全局模块，远程连接返回独立实例。
    type Handle;
    /// 由 cache.init 调用。
    fn connect(self, module: &crate::Cache) -> hai_core::HaiResult<Self::Handle>;
}
impl CacheConfig for MemoryConfig {
    type Handle = ();
    fn connect(self, module: &crate::Cache) -> hai_core::HaiResult<()> {
        module.init_memory(self)
    }
}
