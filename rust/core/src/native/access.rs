//! 文件和时区在原生进程中处理。共享限流通过调用方提供的原子存储完成。
use crate::{
    Access, AccessDecision, Environment, HaiCommonError as Error, HaiConfigError as ConfigError,
    HaiResult, LocalMinute, MemoryRateLimitStore, RateLimitDecision, RateLimitEntry, RequestCheck,
    RequestPolicy, core,
};
use chrono::{Datelike, Utc};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{fs::OpenOptions, io::Read, path::Path};

impl Access {
    /// 读取单个常规策略文件。只允许 1 MiB 内的、无别名的 YAML。
    pub fn loadPolicy(&self, path: impl AsRef<Path>) -> HaiResult<RequestPolicy> {
        let mut options = OpenOptions::new();
        options.read(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.custom_flags(libc::O_NONBLOCK);
        }
        let failure = ConfigError::CONFIG_PARSE_ERROR;
        let file = options
            .open(path)
            .map_err(|_| ConfigError::CONFIG_FILE_NOT_FOUND)?;
        let meta = file.metadata().map_err(|_| failure)?;
        if !meta.is_file() || meta.len() > self.policyFileLimit() {
            return Err(failure);
        }
        let mut text = String::new();
        file.take(meta.len() + 1)
            .read_to_string(&mut text)
            .map_err(|_| failure)?;
        if text.len() as u64 != meta.len() {
            return Err(failure);
        }
        // 拒绝锚点和别名，避免在反序列化过程中展开共享节点。
        if text
            .split([' ', '\t', '\r', '\n', '[', '{', ',', ':'])
            .any(|word| word.starts_with(['&', '*']))
        {
            return Err(failure);
        }
        // 先让 YAML 映射按原格式检查重复键，直接读成 JSON 会覆盖前一个同名字段。
        let value: serde_yaml_ng::Value = serde_yaml_ng::from_str(&text).map_err(|_| failure)?;
        let policy: RequestPolicy =
            serde_yaml_ng::from_value(value).map_err(|_| ConfigError::CONFIG_VALIDATION_ERROR)?;
        self.createRequestCheck(policy.clone())
            .map_err(|_| ConfigError::CONFIG_VALIDATION_ERROR)?;
        Ok(policy)
    }
    /// 包装单个全局条件。
    pub fn createConditionCheck(&self, condition: Value) -> HaiResult<RequestCheck> {
        let policy = serde_json::from_value(json!({"global":condition}))
            .map_err(|_| ConfigError::CONFIG_VALIDATION_ERROR)?;
        self.createRequestCheck(policy)
            .map_err(|_| ConfigError::CONFIG_VALIDATION_ERROR)
    }
    /// 用共享 CAS 存储构造固定窗口计数器。
    pub fn createCacheRateLimitStore<'a>(
        &self,
        backend: &'a dyn RateLimitCache,
        namespace: &str,
        allowMemory: bool,
    ) -> HaiResult<CacheRateLimitStore<'a>> {
        if !self.validNamespace(namespace) {
            return Err(Error::VALIDATION_ERROR);
        }
        Ok(CacheRateLimitStore {
            backend,
            namespace: namespace.to_owned(),
            allowMemory,
        })
    }
    /// 验证配置并绑定计数器。自定义键直接传给 increment。
    pub fn createRateLimiter<S: RateLimitStore>(
        &self,
        store: S,
        windowMs: i64,
        maxRequests: i64,
    ) -> HaiResult<RateLimiter<S>> {
        if !(1..=2147483647).contains(&windowMs)
            || !(1..=9_007_199_254_740_991).contains(&maxRequests)
        {
            return Err(Error::VALIDATION_ERROR);
        }
        Ok(RateLimiter {
            store,
            windowMs,
            maxRequests,
        })
    }
}

impl RequestCheck {
    /// 使用服务器时钟，按策略的 IANA 时区计算本地时间。无效时区拒绝请求。
    pub fn handleRequest(
        &self,
        path: &str,
        method: &str,
        ip: Option<&str>,
    ) -> HaiResult<AccessDecision<'_>> {
        let now = Utc::now();
        let times = self
            .timezones
            .iter()
            .map(|name| {
                let zone = name
                    .parse::<chrono_tz::Tz>()
                    .map_err(|_| ConfigError::CONFIG_VALIDATION_ERROR)?;
                let time = now.with_timezone(&zone);
                Ok(LocalMinute {
                    day: time.weekday().number_from_monday() as u8,
                    time: time.format("%H:%M").to_string(),
                })
            })
            .collect::<HaiResult<Vec<_>>>()?;
        Ok(self.check(path, method, ip, &times))
    }
}

/// Cache 仅需提供快照读取和原子比较并交换，Core 不依赖具体后端。
pub trait RateLimitCache {
    /// 已连接的类型，未连接时返回空串。
    fn backend(&self) -> &str;
    /// 保留快照字段顺序。
    fn read(&self, key: &str) -> HaiResult<Option<Value>>;
    /// 仅新建窗口时设置期限，递增时保留原始 TTL。
    fn compareAndSwap(
        &self,
        key: &str,
        old: Option<&Value>,
        next: Value,
        px: Option<i64>,
    ) -> HaiResult<bool>;
}
/// 原子计数器。
pub trait RateLimitStore {
    /// 返回写入成功的快照。
    fn increment(&mut self, key: &str, window_ms: i64, now: i64) -> HaiResult<RateLimitEntry>;
}
impl RateLimitStore for MemoryRateLimitStore {
    fn increment(&mut self, key: &str, window_ms: i64, now: i64) -> HaiResult<RateLimitEntry> {
        if core.module.requiresSharedState(&Environment::current()) {
            return Err(Error::SERVICE_UNAVAILABLE);
        }
        self.increment(key, window_ms, now)
            .map_err(|_| Error::SERVICE_UNAVAILABLE)
    }
}
/// 借用缓存连接，关闭仍由缓存拥有者负责。
pub struct CacheRateLimitStore<'a> {
    backend: &'a dyn RateLimitCache,
    namespace: String,
    allowMemory: bool,
}
impl RateLimitStore for CacheRateLimitStore<'_> {
    fn increment(&mut self, key: &str, window_ms: i64, now: i64) -> HaiResult<RateLimitEntry> {
        let max = core.access.cacheRateLimitAttempts(
            self.backend.backend(),
            self.allowMemory,
            core.module.requiresSharedState(&Environment::current()),
        );
        let input = json!([self.namespace, window_ms, key]);
        let digest = Sha256::digest(input.to_string().as_bytes());
        let cache_key = core.access.rateLimitKey(&format!("{digest:x}"));
        let fail = Error::SERVICE_UNAVAILABLE;
        for _ in 0..max {
            let old = self.backend.read(&cache_key).map_err(|_| fail)?;
            let previous = old
                .clone()
                .map(serde_json::from_value)
                .transpose()
                .map_err(|_| fail)?;
            let next = core
                .access
                .nextWindow(previous, window_ms, now)
                .map_err(|_| fail)?;
            if self
                .backend
                .compareAndSwap(
                    &cache_key,
                    old.as_ref(),
                    json!(next),
                    old.is_none().then_some(window_ms),
                )
                .map_err(|_| fail)?
            {
                return Ok(next);
            }
        }
        Err(fail)
    }
}
/// 绑定窗口的限流器。
pub struct RateLimiter<S> {
    store: S,
    windowMs: i64,
    maxRequests: i64,
}
impl<S: RateLimitStore> RateLimiter<S> {
    /// 使用业务键计数，retryAfter 非空时返回 429。
    pub fn increment(&mut self, key: &str) -> HaiResult<RateLimitDecision> {
        let now = core.time.now();
        let state = self.store.increment(key, self.windowMs, now)?;
        core.access
            .rateLimitDecision(state, self.maxRequests, now)
            .map_err(|_| Error::SERVICE_UNAVAILABLE)
    }
    /// 默认按标准化客户端地址计数。
    pub fn handleRequest(&mut self, address: &str) -> HaiResult<RateLimitDecision> {
        self.increment(&core.access.clientKey(address))
    }
}
