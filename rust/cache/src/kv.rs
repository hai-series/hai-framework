use crate::{
    CacheValue as Value, HaiCacheError as Error, SetOptions,
    options::MAX_SAFE,
    providers::memory::{Data, Store, now},
};
use hai_core::HaiResult;
use serde_json::Number;
use std::sync::Mutex;

/// 条件替换的期限，默认成功替换后永久保存。
#[derive(Default, Debug, Clone, Copy)]
#[allow(non_snake_case)]
pub struct CompareAndSwapOptions {
    /// 新值存续的正整数毫秒数。
    pub px: Option<i64>,
    /// 保留已有期限，与 px 互斥。
    pub keepTtl: bool,
}

/// 单个进程中的 KV 存储，访问通过 cache.kv。
pub struct Kv(pub(crate) Mutex<Option<Store>>);

// JSON 快照比较保留对象属性顺序，不能直接用忽略顺序的 Map 相等判断。
fn same_snapshot(left: &Value, right: &Value) -> bool {
    match (left, right) {
        (Value::Object(a), Value::Object(b)) => {
            a.len() == b.len()
                && a.iter()
                    .zip(b)
                    .all(|((k, x), (l, y))| k == l && same_snapshot(x, y))
        }
        (Value::Array(a), Value::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(x, y)| same_snapshot(x, y))
        }
        // JS 序列化 1.0 和 1 得到同一表示。只在安全整数范围内跨类型比较。
        (Value::Number(a), Value::Number(b)) if a.is_f64() != b.is_f64() => {
            counter_value(a).is_ok_and(|value| counter_value(b) == Ok(value))
        }
        _ => left == right,
    }
}

pub(crate) fn counter_value(number: &Number) -> HaiResult<i64> {
    if let Some(value) = number.as_i64() {
        return safe_integer(value);
    }
    let value = number.as_f64().ok_or(Error::OPERATION_FAILED)?;
    if value.fract() != 0.0 {
        return Err(Error::OPERATION_FAILED);
    }
    safe_integer(value as i64)
}

pub(crate) fn safe_integer(value: i64) -> HaiResult<i64> {
    if (-MAX_SAFE..=MAX_SAFE).contains(&value) {
        Ok(value)
    } else {
        Err(Error::OPERATION_FAILED)
    }
}

#[allow(non_snake_case)]
impl Kv {
    pub(crate) const fn new() -> Self {
        Self(Mutex::new(None))
    }

    pub(crate) fn access<T>(
        &self,
        action: impl FnOnce(&mut Store, i64) -> HaiResult<T>,
    ) -> HaiResult<T> {
        let mut slot = self.0.lock().map_err(|_| Error::OPERATION_FAILED)?;
        let store = slot.as_mut().ok_or(Error::NOT_INITIALIZED)?;
        let now = now()?;
        store.purge(now);
        action(store, now)
    }

    /// 返回独立快照。None 表示缺失，Some(Null) 表示实际保存的 JSON null。
    pub fn get(&self, key: &str) -> HaiResult<Option<Value>> {
        self.access(|store, _| {
            store
                .values
                .get(key)
                .map(|entry| entry.string().cloned())
                .transpose()
        })
    }

    /// 写入值。条件未命中时返回 Ok(false)，不改变旧值和期限。
    pub fn set(
        &self,
        key: &str,
        value: impl Into<Value>,
        options: impl Into<Option<SetOptions>>,
    ) -> HaiResult<bool> {
        self.write(
            key,
            Data::String(value.into()),
            options.into().unwrap_or_default(),
        )
    }

    /// WASM 宿主已序列化的不可变 JSON。复制一次，之后复用原始字节。
    #[cfg(target_arch = "wasm32")]
    pub fn setSnapshot(&self, key: &str, bytes: &[u8], options: SetOptions) -> HaiResult<bool> {
        self.write(
            key,
            Data::Snapshot(bytes.into(), Default::default()),
            options,
        )
    }

    /// 同步读取快照，闭包返回后不泄露可变存储的借用。
    #[cfg(target_arch = "wasm32")]
    pub fn readSnapshot<T>(
        &self,
        key: &str,
        raw: impl FnOnce(&[u8]) -> T,
        typed: impl FnOnce(Option<&Value>) -> T,
    ) -> HaiResult<T> {
        self.access(|store, _| match store.values.get(key) {
            None => Ok(typed(None)),
            Some(entry) => match &entry.value {
                Data::Snapshot(bytes, _) => Ok(raw(bytes)),
                _ => Ok(typed(Some(entry.string()?))),
            },
        })
    }

    fn write(&self, key: &str, value: Data, opts: SetOptions) -> HaiResult<bool> {
        self.access(|store, now| {
            let mut end = opts.expiresAt(now)?;
            let old = store.values.get(key);
            if (opts.nx && old.is_some()) || (opts.xx && old.is_none()) {
                return Ok(false);
            }
            if opts.keepTtl {
                end = old.and_then(|entry| entry.expiry);
            }
            store.put_data(key, value, end, now);
            Ok(true)
        })
    }

    /// 匹配快照后原子替换。期望 None 表示必须缺失，新值 None 表示删除。
    pub fn compareAndSwap(
        &self,
        key: &str,
        expected: Option<&Value>,
        value: Option<Value>,
        options: impl Into<Option<CompareAndSwapOptions>>,
    ) -> HaiResult<bool> {
        let opts = options.into().unwrap_or_default();
        self.access(|store, now| {
            let old = store.values.get(key);
            let end = match opts.px {
                Some(ms) if opts.keepTtl || !(1..=MAX_SAFE).contains(&ms) => {
                    return Err(Error::OPERATION_FAILED);
                }
                Some(ms) => Some(now.checked_add(ms).ok_or(Error::OPERATION_FAILED)?),
                None if opts.keepTtl => old.and_then(|entry| entry.expiry),
                None => None,
            };
            let current = old.map(|entry| entry.string()).transpose()?;
            match (current, expected) {
                (None, None) => (),
                (Some(entry), Some(snapshot)) if same_snapshot(entry, snapshot) => (),
                _ => return Ok(false),
            }
            if let Some(new_value) = value {
                store.put(key, new_value, end, now);
            } else {
                store.remove(key);
            }
            Ok(true)
        })
    }

    /// 删除并返回实际删除的键数。
    pub fn del(&self, keys: &[&str]) -> HaiResult<usize> {
        self.access(|store, _| Ok(keys.iter().filter(|key| store.remove(key)).count()))
    }

    /// 统计存在的输入项，重复键按出现次数计数。
    pub fn exists(&self, keys: &[&str]) -> HaiResult<usize> {
        self.access(|store, _| {
            Ok(keys
                .iter()
                .filter(|key| store.values.contains_key(**key))
                .count())
        })
    }

    /// 设置从当前时刻起的秒数，非正值立即过期。
    pub fn expire(&self, key: &str, seconds: i64) -> HaiResult<bool> {
        self.set_seconds(key, seconds, true)
    }

    /// 设置 Unix 秒级时间点。
    pub fn expireAt(&self, key: &str, timestamp: i64) -> HaiResult<bool> {
        self.set_seconds(key, timestamp, false)
    }

    fn set_seconds(&self, key: &str, seconds: i64, relative: bool) -> HaiResult<bool> {
        self.access(|store, now| {
            let end = seconds
                .checked_mul(1000)
                .and_then(|ms| ms.checked_add(if relative { now } else { 0 }))
                .ok_or(Error::OPERATION_FAILED)?;
            Ok(store.set_expiry(key, Some(safe_integer(end)?), now))
        })
    }

    /// 剩余秒数向上取整。永久键为 -1，缺失为 -2。
    pub fn ttl(&self, key: &str) -> HaiResult<i64> {
        self.access(|store, now| {
            Ok(match store.values.get(key) {
                None => -2,
                Some(entry) => entry.expiry.map_or(-1, |end| (end - now + 999) / 1000),
            })
        })
    }

    /// 仅实际移除期限时返回 true。
    pub fn persist(&self, key: &str) -> HaiResult<bool> {
        self.access(|store, now| Ok(store.set_expiry(key, None, now)))
    }

    /// 加一并返回新值。
    pub fn incr(&self, key: &str) -> HaiResult<i64> {
        self.incrBy(key, 1)
    }

    /// 减一并返回新值。
    pub fn decr(&self, key: &str) -> HaiResult<i64> {
        self.decrBy(key, 1)
    }

    /// 减去指定安全整数。
    pub fn decrBy(&self, key: &str, decrement: i64) -> HaiResult<i64> {
        self.incrBy(key, decrement.saturating_neg())
    }

    /// 原子增加安全整数，保留原期限，缺失从零开始。
    pub fn incrBy(&self, key: &str, increment: i64) -> HaiResult<i64> {
        self.access(|store, now| {
            let current = match store
                .values
                .get(key)
                .map(|entry| entry.string())
                .transpose()?
            {
                None => 0,
                Some(Value::String(s)) if !s.starts_with('+') => {
                    s.parse().map_err(|_| Error::OPERATION_FAILED)?
                }
                Some(Value::Number(n)) => counter_value(n)?,
                _ => return Err(Error::OPERATION_FAILED),
            };
            let new = safe_integer(safe_integer(current)? + safe_integer(increment)?)?;
            if let Some(entry) = store.values.get_mut(key) {
                entry.value = Data::String(new.into());
            } else {
                store.put(key, new.into(), None, now);
            }
            Ok(new)
        })
    }

    /// 一次加锁，按输入顺序返回独立快照。
    pub fn mget(&self, keys: &[&str]) -> HaiResult<Vec<Option<Value>>> {
        self.access(|store, _| {
            Ok(keys
                .iter()
                .map(|key| {
                    store
                        .values
                        .get(*key)
                        .and_then(|e| e.string().ok().cloned())
                })
                .collect())
        })
    }

    /// 一次性写入已经构造好的 JSON 值，移除旧期限。
    pub fn mset(&self, entries: Vec<(&str, Value)>) -> HaiResult<()> {
        self.access(|store, now| {
            for (key, value) in entries {
                store.put(key, value, None, now);
            }
            Ok(())
        })
    }

    /// 对应 JS 的 type。Rust 关键字用 r# 前缀。
    pub fn r#type(&self, key: &str) -> HaiResult<&'static str> {
        self.access(|store, _| {
            Ok(store
                .values
                .get(key)
                .map_or("none", |entry| entry.value.kind()))
        })
    }
}
