//! 固定窗口计数。容量耗尽时拒绝新键，不能通过驱逐现有主体重置其额度。
#![allow(non_snake_case)]
use crate::Access;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

const MAX: i64 = (1 << 53) - 1;
/// 窗口快照。
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct RateLimitEntry {
    /// 已发起的请求数。
    pub count: i64,
    /// 窗口结束时刻，Unix 毫秒。
    pub resetAt: i64,
}

/// 可直接映射到 HTTP 响应头的窗口判定，时间单位均为秒。
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct RateLimitDecision {
    /// 当前窗口剩余额度。
    pub remaining: i64,
    /// 窗口结束的 Unix 时间，向上取整。
    pub reset: i64,
    /// 仅超额后提供，客户端至少等待一秒。
    pub retryAfter: Option<i64>,
}

/// 开发与测试使用的有界内存窗口。
#[derive(Default)]
pub struct MemoryRateLimitStore {
    entries: HashMap<String, RateLimitEntry>,
    expiry: BTreeSet<(i64, String)>,
}

impl Access {
    /// 严格校验外部计数器的返回值。错误时由宿主返回服务不可用。
    pub fn rateLimitDecision(
        &self,
        entry: RateLimitEntry,
        limit: i64,
        now: i64,
    ) -> Result<RateLimitDecision, &'static str> {
        if !(1..=MAX).contains(&limit)
            || !(1..=MAX).contains(&entry.count)
            || !(-MAX..=MAX).contains(&entry.resetAt)
            || !(-MAX..=MAX).contains(&now)
        {
            return Err("state");
        }
        let seconds = |ms: i64| -(-ms).div_euclid(1000);
        Ok(RateLimitDecision {
            remaining: (limit - entry.count).max(0),
            reset: seconds(entry.resetAt),
            retryAfter: (entry.count > limit).then(|| seconds(entry.resetAt - now).max(1)),
        })
    }

    /// 仅允许在显式启用且不要求共享状态时使用内存替身。零表示拒绝该后端。
    pub fn cacheRateLimitAttempts(&self, backend: &str, allow_memory: bool, shared: bool) -> u32 {
        match backend {
            "redis" => 64,
            "memory" if allow_memory && !shared => 64,
            _ => 0,
        }
    }

    /// 创建独立的进程内计数器，生产环境使用共享原子存储。
    pub fn createMemoryRateLimitStore(&self) -> Result<MemoryRateLimitStore, &'static str> {
        if crate::core
            .module
            .requiresSharedState(&crate::Environment::current())
        {
            return Err("memory");
        }
        Ok(MemoryRateLimitStore::default())
    }

    /// 共享计数器只在存储返回缺失时开启新窗口，是否到期由存储时钟决定。
    pub fn nextWindow(
        &self,
        old: Option<RateLimitEntry>,
        window_ms: i64,
        now: i64,
    ) -> Result<RateLimitEntry, &'static str> {
        if !(1..=2147483647).contains(&window_ms) {
            return Err("window");
        }
        match old {
            Some(old) if (1..MAX).contains(&old.count) && (-MAX..=MAX).contains(&old.resetAt) => {
                Ok(RateLimitEntry {
                    count: old.count + 1,
                    ..old
                })
            }
            Some(_) => Err("state"),
            None => Ok(RateLimitEntry {
                count: 1,
                resetAt: now.checked_add(window_ms).ok_or("window")?,
            }),
        }
    }
}

impl MemoryRateLimitStore {
    /// 在一次写入内清理最多 64 个到期键，返回独立快照。
    pub fn increment(
        &mut self,
        key: &str,
        window_ms: i64,
        now: i64,
    ) -> Result<RateLimitEntry, &'static str> {
        if !(1..=2147483647).contains(&window_ms) {
            return Err("window");
        }
        for _ in 0..64 {
            if self.expiry.first().is_none_or(|(end, _)| *end > now) {
                break;
            }
            if let Some((_, k)) = self.expiry.pop_first() {
                self.entries.remove(&k);
            }
        }
        let mut current = self.entries.get(key).copied();
        if let Some(entry) = current
            && entry.resetAt <= now
        {
            self.expiry.remove(&(entry.resetAt, key.into()));
            current = None;
        }
        if current.is_none() && !self.entries.contains_key(key) && self.entries.len() >= 10000 {
            return Err("capacity");
        }
        let next = Access.nextWindow(current, window_ms, now)?;
        if current.is_none() {
            self.expiry.insert((next.resetAt, key.into()));
        }
        self.entries.insert(key.into(), next);
        Ok(next)
    }
}

impl Access {
    /// 限流命名空间使用 JS 相同的 UTF-16 长度。
    pub fn validNamespace(&self, name: &str) -> bool {
        (1..=128).contains(&name.encode_utf16().count())
    }
    /// 使用 Redis hash tag，使每个窗口固定在同一槽内。
    pub fn rateLimitKey(&self, digest: &str) -> String {
        format!("hai:kit:ratelimit:{{{digest}}}")
    }
}
impl RateLimitDecision {
    /// 通用 HTTP 响应头。超限时一并返回重试时间。
    pub fn headers(&self, limit: i64) -> std::collections::BTreeMap<&'static str, String> {
        let mut result = std::collections::BTreeMap::from([
            ("X-RateLimit-Limit", limit.to_string()),
            ("X-RateLimit-Remaining", self.remaining.to_string()),
            ("X-RateLimit-Reset", self.reset.to_string()),
        ]);
        if let Some(v) = self.retryAfter {
            result.insert("Retry-After", v.to_string());
        }
        result
    }
}
