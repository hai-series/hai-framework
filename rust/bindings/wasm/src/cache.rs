use hai_cache::SetOptions;

// JS 的 undefined 映射为 NaN。其他非数字与非正安全整数都不能变成有效期限。
fn expiry(value: f64) -> Option<i64> {
    if value.is_nan() {
        None
    } else if value.fract() == 0.0 {
        Some(value as i64)
    } else {
        Some(0)
    }
}

/// 负数表示拒绝。内存返回 Unix 毫秒或零，Redis 返回指令长度。
/// Redis 只传固定命令名，期限值在同一次调用中使用输入快照。
#[unsafe(no_mangle)]
pub extern "C" fn deadline(
    nx: bool,
    xx: bool,
    keep: bool,
    ex: f64,
    px: f64,
    exat: f64,
    pxat: f64,
    now: f64,
    redis: bool,
) -> f64 {
    let options = SetOptions {
        nx,
        xx,
        keepTtl: keep,
        ex: expiry(ex),
        px: expiry(px),
        exat: expiry(exat),
        pxat: expiry(pxat),
    };
    if redis {
        let Ok(args) = options.redisArguments(now as i64) else {
            return -1.0;
        };
        // 只输出经校验的固定 ASCII 名称。最多一个期限、一个条件和 KEEPTTL。
        let mut len = 0;
        let mut valid = true;
        let written = crate::buffer::write(32, |out| {
            let mut slots = out.iter_mut();
            for (name, _) in args {
                for byte in std::iter::once(b' ').chain(name.bytes()) {
                    let Some(slot) = slots.next() else {
                        valid = false;
                        return;
                    };
                    *slot = byte;
                    len += 1;
                }
            }
        });
        return if written && valid { len as f64 } else { -1.0 };
    }
    match options.expiresAt(now as i64) {
        Ok(end) => end.unwrap_or_default() as f64,
        Err(_) => -1.0,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn valid_owner(len: usize) -> bool {
    crate::buffer::read(len, hai_cache::valid_owner)
}
#[unsafe(no_mangle)]
pub extern "C" fn cas_policy(keep: bool, px: f64) -> i32 {
    match hai_cache::cas_policy(keep, expiry(px)) {
        Ok("none") => 0,
        Ok("keep") => 1,
        Ok("px") => 2,
        _ => -1,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn valid_replay(ttl: f64, length: f64) -> bool {
    hai_cache::valid_replay(
        expiry(ttl).unwrap_or_default(),
        expiry(length).unwrap_or_default(),
    )
}

/// 只返回可用的 ASCII 前缀长度，不复制错误字符串。
#[unsafe(no_mangle)]
pub extern "C" fn diagnostic(kind: u8, len: usize) -> usize {
    use hai_cache::RedisDiagnostic::*;
    let rule = match kind {
        0 => Name,
        1 => Code,
        2 => Message,
        3 => Trace,
        _ => return 0,
    };
    let mut size = 0;
    crate::buffer::read(len, |input| {
        size = std::str::from_utf8(input)
            .ok()
            .and_then(|text| rule.filter(text))
            .map_or(0, str::len);
        true
    });
    size
}

#[unsafe(no_mangle)]
pub extern "C" fn retry_delay(times: f64, limit: f64, delay: f64) -> f64 {
    hai_cache::retry_delay(times, limit, delay).unwrap_or(f64::NAN)
}

/// 负值为互斥选项或无效期限，零代表重入，正数为首次加锁的秒数。
#[unsafe(no_mangle)]
pub extern "C" fn lock_ttl(owner: bool, ttl: f64, now: f64) -> f64 {
    match hai_cache::lock_ttl(owner, expiry(ttl), now as i64) {
        Ok(Some(n)) => n as f64,
        Ok(None) => 0.,
        Err(_) if owner => -2.,
        Err(_) => -1.,
    }
}

/// ioredis 集群驱动需要逐键发出命令，数量限制与原生集群一致。
#[unsafe(no_mangle)]
pub extern "C" fn cluster_batch(remaining: usize) -> usize {
    hai_cache::independent_batch(remaining, true)
}
