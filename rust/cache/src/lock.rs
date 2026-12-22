//! 内存锁与 KV 使用相同键空间。重入计数与租期变动都在单次加锁内完成。
use crate::{
    HaiCacheError as Error, SetOptions, cache, options::MAX_SAFE, providers::memory::Store,
};
use hai_core::HaiResult;

/// 内存锁的初次租期和重入凭据不能同时提供。
#[derive(Debug, Default)]
pub struct LockOptions<'a> {
    /// 正整数秒，省略为 30。
    pub ttl: Option<i64>,
    /// 先前获取的凭据，只有重入时传入。
    pub owner: Option<&'a str>,
}

/// 进程内锁操作。
pub struct Lock;

fn deadline(now: i64, ttl: i64) -> HaiResult<i64> {
    SetOptions {
        ex: Some(ttl),
        ..Default::default()
    }
    .expiresAt(now)
    .ok()
    .flatten()
    .ok_or(Error::OPERATION_FAILED)
}

fn depth(store: &Store, key: &str, owner: &str) -> Option<i64> {
    if !crate::valid_owner(owner.as_bytes()) {
        return None;
    }
    let record = store.values.get(key)?.string().ok()?.as_str()?;
    if record == owner {
        return Some(1);
    }
    let raw = record.strip_prefix(owner)?.strip_prefix('|')?;
    if raw.starts_with('0') || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    raw.parse::<i64>()
        .ok()
        .filter(|n| (2..=MAX_SAFE).contains(n))
}

#[allow(non_snake_case)]
impl Lock {
    /// 首次获取生成新凭据。凭据不匹配时不续期。
    #[cfg(not(target_arch = "wasm32"))]
    pub fn acquire(&self, key: &str, options: LockOptions<'_>) -> HaiResult<Option<String>> {
        self.acquireWithToken(key, options, &hai_core::core.id.uuid())
    }

    /// 跨端桥接使用宿主生成的安全 UUID，原生调用直接使用 acquire。
    #[doc(hidden)]
    pub fn acquireWithToken(
        &self,
        key: &str,
        options: LockOptions<'_>,
        token: &str,
    ) -> HaiResult<Option<String>> {
        let name = crate::lock_key(key);
        cache.kv.access(|s, now| {
            let ttl = crate::lock_ttl(options.owner.is_some(), options.ttl, now)?;
            if let Some(owner) = options.owner {
                let Some(n) = depth(s, &name, owner).filter(|n| *n < MAX_SAFE) else {
                    return Ok(None);
                };
                let end = s.values[&name].expiry;
                s.put(&name, format!("{owner}|{}", n + 1).into(), end, now);
                return Ok(Some(owner.to_owned()));
            }
            let end = deadline(now, ttl.ok_or(Error::OPERATION_FAILED)?)?;
            if s.values.contains_key(&name) {
                return Ok(None);
            }
            if !hai_core::core.id.isValidUUID(token) {
                return Err(Error::OPERATION_FAILED);
            }
            s.put(&name, token.into(), Some(end), now);
            Ok(Some(token.to_owned()))
        })
    }

    /// 每次释放一层，只有最后一层会删除锁键。
    pub fn release(&self, key: &str, owner: &str) -> HaiResult<bool> {
        let name = crate::lock_key(key);
        cache.kv.access(|s, now| {
            let Some(n) = depth(s, &name, owner) else {
                return Ok(false);
            };
            if n == 1 {
                s.remove(&name);
            } else {
                let record = if n == 2 {
                    owner.to_owned()
                } else {
                    format!("{owner}|{}", n - 1)
                };
                let end = s.values[&name].expiry;
                s.put(&name, record.into(), end, now);
            }
            Ok(true)
        })
    }
    /// 已过期的锁返回 false。
    pub fn isLocked(&self, key: &str) -> HaiResult<bool> {
        cache
            .kv
            .access(|s, _| Ok(s.values.contains_key(&crate::lock_key(key))))
    }
    /// 只有当前持有者可以修改租期。
    pub fn extend(&self, key: &str, ttl: i64, owner: &str) -> HaiResult<bool> {
        let name = crate::lock_key(key);
        cache.kv.access(|s, now| {
            let end = deadline(now, ttl)?;
            Ok(depth(s, &name, owner).is_some() && s.set_expiry(&name, Some(end), now))
        })
    }
}
