//! 在同一临界区完成过期判断、条件检查与写入。期限索引每键至多一条。

use crate::{CacheValue, HaiCacheError as Error};
use hai_core::HaiResult;
use serde_json::Map;
use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};

#[cfg(target_arch = "wasm32")]
thread_local! {
    static CLOCK: std::cell::Cell<i64> = const { std::cell::Cell::new(0) };
}

/// 宿主在同步操作前提供时间，避免异步回调重入持锁的存储。
#[cfg(target_arch = "wasm32")]
pub fn set_clock(milliseconds: i64) {
    CLOCK.set(milliseconds);
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn now() -> HaiResult<i64> {
    Ok(CLOCK.get())
}

#[cfg(not(target_arch = "wasm32"))]
use std::time::{SystemTime, UNIX_EPOCH};

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn now() -> HaiResult<i64> {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| Error::OPERATION_FAILED)?
        .as_millis();
    i64::try_from(ms).map_err(|_| Error::OPERATION_FAILED)
}

/// 一个键只持有一种值。所有类型共享过期、删除和条件写入。
pub(crate) enum Data {
    String(CacheValue),
    // 桥接写入已由 JSON.stringify 拍快照，只有计数和 CAS 等结构化操作需要解析。
    #[cfg(target_arch = "wasm32")]
    Snapshot(Box<[u8]>, std::sync::OnceLock<Option<CacheValue>>),
    Hash(Map<String, CacheValue>),
    List(VecDeque<CacheValue>),
    Set(Map<String, CacheValue>),
    Sorted(BTreeMap<String, f64>),
}

impl Data {
    pub fn kind(&self) -> &'static str {
        match self {
            Data::String(_) => "string",
            #[cfg(target_arch = "wasm32")]
            Data::Snapshot(..) => "string",
            Data::Hash(_) => "hash",
            Data::List(_) => "list",
            Data::Set(_) => "set",
            Data::Sorted(_) => "zset",
        }
    }

    fn empty(&self) -> bool {
        match self {
            Data::String(_) => false,
            #[cfg(target_arch = "wasm32")]
            Data::Snapshot(..) => false,
            Data::Hash(map) | Data::Set(map) => map.is_empty(),
            Data::List(list) => list.is_empty(),
            Data::Sorted(map) => map.is_empty(),
        }
    }
}

pub(crate) struct Entry {
    pub value: Data,
    pub expiry: Option<i64>,
}

#[derive(Default)]
pub(crate) struct Store {
    pub values: HashMap<String, Entry>,
    deadlines: BTreeSet<(i64, String)>,
}

impl Entry {
    pub fn string(&self) -> HaiResult<&CacheValue> {
        match &self.value {
            Data::String(value) => Ok(value),
            #[cfg(target_arch = "wasm32")]
            Data::Snapshot(bytes, parsed) => parsed
                .get_or_init(|| serde_json::from_slice(bytes).ok())
                .as_ref()
                .ok_or(Error::DESERIALIZATION_FAILED),
            _ => Err(Error::OPERATION_FAILED),
        }
    }
}

impl Store {
    /// 不为只读空结果创建键。删除最后一项时同时回收期限索引。
    pub fn collection<T>(
        &mut self,
        key: &str,
        empty: impl FnOnce() -> Data,
        action: impl FnOnce(&mut Data) -> HaiResult<T>,
    ) -> HaiResult<T> {
        if let Some(entry) = self.values.get_mut(key) {
            let result = action(&mut entry.value)?;
            if entry.value.empty() {
                self.remove(key);
            }
            Ok(result)
        } else {
            let mut value = empty();
            let result = action(&mut value)?;
            if !value.empty() {
                self.values.insert(
                    key.to_owned(),
                    Entry {
                        value,
                        expiry: None,
                    },
                );
            }
            Ok(result)
        }
    }

    pub fn purge(&mut self, now: i64) {
        while self.deadlines.first().is_some_and(|(end, _)| *end <= now) {
            if let Some((_, key)) = self.deadlines.pop_first() {
                self.values.remove(&key);
            }
        }
    }

    pub fn remove(&mut self, key: &str) -> bool {
        let Some((name, entry)) = self.values.remove_entry(key) else {
            return false;
        };
        if let Some(end) = entry.expiry {
            self.deadlines.remove(&(end, name));
        }
        true
    }

    pub fn put(&mut self, key: &str, value: CacheValue, expiry: Option<i64>, now: i64) {
        self.put_data(key, Data::String(value), expiry, now);
    }

    pub fn put_data(&mut self, key: &str, value: Data, expiry: Option<i64>, now: i64) {
        // 永久写入、保留期限或同一毫秒内的重复写入无须重建键和期限索引。
        if let Some(entry) = self.values.get_mut(key)
            && entry.expiry == expiry
        {
            entry.value = value;
            return;
        }
        self.remove(key);
        if let Some(end) = expiry {
            if end <= now {
                return;
            }
            self.deadlines.insert((end, key.to_owned()));
        }
        self.values.insert(key.to_owned(), Entry { value, expiry });
    }

    pub fn set_expiry(&mut self, key: &str, expiry: Option<i64>, now: i64) -> bool {
        if expiry.is_some_and(|t| t <= now) {
            return self.remove(key);
        }
        let Some(entry) = self.values.get_mut(key) else {
            return false;
        };
        if let Some(old) = entry.expiry {
            self.deadlines.remove(&(old, key.to_owned()));
        } else if expiry.is_none() {
            return false;
        }
        if let Some(end) = expiry {
            self.deadlines.insert((end, key.to_owned()));
        }
        entry.expiry = expiry;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overwrite_and_expiry_share_a_single_deadline() {
        let mut store = Store::default();
        for n in 1..=1000 {
            store.put("k", n.into(), Some(n), 0);
        }
        assert_eq!(store.deadlines.len(), 1);
        store.purge(999);
        assert_eq!(store.values["k"].string().unwrap(), &1000);
        store.purge(1000);
        assert!(store.values.is_empty() && store.deadlines.is_empty());
    }
}
