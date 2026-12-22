//! 首次获取使用 SET NX，所有后续操作使用同一份原子所有权检查。
use super::{Error, HaiResult, RedisLock, cmd};
use crate::{LockOptions, SetOptions, providers::memory::now, valid_owner};
use hai_core::core;

fn validate_ttl(ttl: i64) -> HaiResult<()> {
    SetOptions {
        ex: Some(ttl),
        ..Default::default()
    }
    .expiresAt(now()?)
    .map(|_| ())
    .map_err(|_| Error::OPERATION_FAILED)
}
impl RedisLock {
    fn key(&self, key: &str) -> String {
        self.0.key(&crate::lock_key(key))
    }
    fn update(&self, key: &str, owner: &str, operation: &str, ttl: Option<i64>) -> HaiResult<bool> {
        if !valid_owner(owner.as_bytes()) {
            return Ok(false);
        }
        let mut request = cmd("EVAL");
        request
            .arg(include_str!("lock.lua"))
            .arg(1)
            .arg(self.key(key))
            .arg(owner)
            .arg(operation);
        if let Some(ttl) = ttl {
            request.arg(ttl);
        }
        self.0.run(&request)
    }
    /// 首次获取或按当前凭据重入。重入不延长期限。
    pub fn acquire(&self, key: &str, options: LockOptions<'_>) -> HaiResult<Option<String>> {
        let ttl = crate::lock_ttl(options.owner.is_some(), options.ttl, now()?)?;
        if let Some(owner) = options.owner {
            return Ok(self
                .update(key, owner, "reenter", None)?
                .then(|| owner.to_owned()));
        }
        let ttl = ttl.ok_or(Error::OPERATION_FAILED)?;
        let owner = core.id.uuid();
        let result: Option<String> = self.0.run(
            cmd("SET")
                .arg(self.key(key))
                .arg(&owner)
                .arg("EX")
                .arg(ttl)
                .arg("NX"),
        )?;
        Ok((result.as_deref() == Some("OK")).then_some(owner))
    }
    /// 释放调用方持有的一层租约。
    pub fn release(&self, key: &str, owner: &str) -> HaiResult<bool> {
        self.update(key, owner, "release", None)
    }
    /// 仅匹配所有者时续期。
    pub fn extend(&self, key: &str, ttl: i64, owner: &str) -> HaiResult<bool> {
        validate_ttl(ttl)?;
        self.update(key, owner, "extend", Some(ttl))
    }
    /// 是否存在租约。
    pub fn isLocked(&self, key: &str) -> HaiResult<bool> {
        self.0.run(cmd("EXISTS").arg(self.key(key)))
    }
}
