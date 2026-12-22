use crate::HaiCacheError;
use hai_core::HaiResult;

pub(crate) const MAX_SAFE: i64 = (1 << 53) - 1;

/// 与 Node 的 SET 选项同名。期限互斥，相对期限基于当前时刻。
#[derive(Clone, Copy, Debug, Default)]
#[allow(non_snake_case)]
pub struct SetOptions {
    /// 仅当键不存在时写入。
    pub nx: bool,
    /// 仅当键存在时写入。
    pub xx: bool,
    /// 保留原期限，不能和显式期限同时使用。
    pub keepTtl: bool,
    /// 相对秒数。
    pub ex: Option<i64>,
    /// 相对毫秒数。
    pub px: Option<i64>,
    /// Unix 秒。
    pub exat: Option<i64>,
    /// Unix 毫秒。
    pub pxat: Option<i64>,
}

impl SetOptions {
    /// 先验证整个选项组，再按 Redis 协议顺序发出参数。相对期限留给服务端计算。
    #[allow(non_snake_case)]
    pub fn redisArguments(
        &self,
        now: i64,
    ) -> HaiResult<impl Iterator<Item = (&'static str, Option<i64>)>> {
        self.expiresAt(now)?;
        let expiry = [
            ("EX", self.ex),
            ("PX", self.px),
            ("EXAT", self.exat),
            ("PXAT", self.pxat),
        ];
        let flags = [("NX", self.nx), ("XX", self.xx), ("KEEPTTL", self.keepTtl)];
        Ok(expiry
            .into_iter()
            .filter(|(_, value)| value.is_some())
            .chain(
                flags
                    .into_iter()
                    .filter_map(|(name, enabled)| enabled.then_some((name, None))),
            ))
    }

    /// 校验全部互斥条件，返回可由 JS 精确表示的绝对毫秒值。
    #[allow(non_snake_case)]
    pub fn expiresAt(&self, now: i64) -> HaiResult<Option<i64>> {
        let invalid = HaiCacheError::INVALID_SET_OPTIONS;
        if self.nx && self.xx {
            return Err(invalid);
        }
        let mut deadline = None;
        for (value, unit, base) in [
            (self.ex, 1000, now),
            (self.px, 1, now),
            (self.exat, 1000, 0),
            (self.pxat, 1, 0),
        ] {
            let Some(value) = value else { continue };
            if self.keepTtl || deadline.is_some() || !(1..=MAX_SAFE).contains(&value) {
                return Err(invalid);
            }
            let end = value
                .checked_mul(unit)
                .and_then(|ms| ms.checked_add(base))
                .filter(|ms| (1..=MAX_SAFE).contains(ms))
                .ok_or(invalid)?;
            deadline = Some(end);
        }
        Ok(deadline)
    }
}

/// 仅接受与锁存储相同的小写 UUID 表示。实际授权由原子脚本或持锁内存操作确定。
pub fn valid_owner(owner: &[u8]) -> bool {
    owner.len() == 36
        && owner.iter().enumerate().all(|(i, &b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_digit() || (b'a'..=b'f').contains(&b)
            }
        })
}

/// 解析比较替换脚本的期限模式。
pub fn cas_policy(keep: bool, px: Option<i64>) -> HaiResult<&'static str> {
    match (keep, px) {
        (false, None) => Ok("none"),
        (true, None) => Ok("keep"),
        (false, Some(1..=MAX_SAFE)) => Ok("px"),
        _ => Err(HaiCacheError::OPERATION_FAILED),
    }
}

/// 校验单节点 Redis 的十进制游标。
pub fn valid_cursor(value: &[u8]) -> bool {
    value.len() <= 20
        && value.iter().all(u8::is_ascii_digit)
        && std::str::from_utf8(value).is_ok_and(|s| s.parse::<u64>().is_ok())
}

/// Redis 重放的 TTL 和保留长度必须是正安全整数。
pub fn valid_replay(ttl: i64, length: i64) -> bool {
    (1..=MAX_SAFE).contains(&ttl) && (1..=MAX_SAFE).contains(&length)
}

/// ioredis 的线性重连间隔。超过最大尝试次数后停止重连。
pub fn retry_delay(times: f64, limit: f64, delay: f64) -> Option<f64> {
    (times <= limit).then_some(delay * times)
}

/// 初次加锁时的租期和重入凭据互斥。返回 None 表示重入。
pub fn lock_ttl(owner: bool, ttl: Option<i64>, now: i64) -> HaiResult<Option<i64>> {
    let error = HaiCacheError::OPERATION_FAILED;
    if owner {
        return ttl.is_none().then_some(None).ok_or(error);
    }
    let seconds = ttl.unwrap_or(30);
    SetOptions {
        ex: Some(seconds),
        ..Default::default()
    }
    .expiresAt(now)
    .map_err(|_| error)?;
    Ok(Some(seconds))
}
/// 内存与 Redis 的锁键使用同一保留前缀。
pub fn lock_key(key: &str) -> String {
    let prefix = include_str!("lock_prefix.txt").trim_end();
    format!("{prefix}{key}")
}

/// 独立键按原顺序分批。单节点交给一次原生命令，集群每批最多并发 64 个键。
/// 仅供 DEL、EXISTS 和 MGET 使用，不能拆分要求原子执行的写入。
pub fn independent_batch(remaining: usize, cluster: bool) -> usize {
    if cluster {
        remaining.min(64)
    } else {
        remaining
    }
}
