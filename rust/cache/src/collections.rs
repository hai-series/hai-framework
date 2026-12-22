//! Hash、List、Set 与 KV 共享键空间和过期索引。每次调用只占用一次存储锁。
use crate::{
    CacheValue as Value, HaiCacheError as Error, cache,
    kv::{counter_value, safe_integer},
    providers::memory::{Data, Store},
};
use hai_core::HaiResult;
use serde_json::Map;
use std::collections::VecDeque;

type Fields = Map<String, Value>;
const INVALID: hai_core::HaiError = Error::OPERATION_FAILED;

/// Redis 区间包含右端点。负下标从末尾计数，越界区间截为合法空区间。
pub(crate) fn range(len: usize, start: i64, stop: i64) -> HaiResult<std::ops::Range<usize>> {
    let relative = |i| if i < 0 { len as i64 + i } else { i };
    let first = relative(safe_integer(start)?).clamp(0, len as i64);
    let end = (relative(safe_integer(stop)?) + 1).clamp(first, len as i64);
    Ok(first as usize..end as usize)
}

/// 哈希字段。所有值以 JSON 快照存储。
pub struct Hash;

#[allow(non_snake_case)]
impl Hash {
    fn access<T>(
        &self,
        key: &str,
        action: impl FnOnce(&mut Fields) -> HaiResult<T>,
    ) -> HaiResult<T> {
        cache.kv.access(|s, _| {
            s.collection(
                key,
                || Data::Hash(Fields::new()),
                |data| match data {
                    Data::Hash(fields) => action(fields),
                    _ => Err(INVALID),
                },
            )
        })
    }

    /// 读取字段，缺失为 None。
    pub fn hget(&self, key: &str, field: &str) -> HaiResult<Option<Value>> {
        self.access(key, |map| Ok(map.get(field).cloned()))
    }

    /// 写入一组字段并返回新增字段数。
    pub fn hset(&self, key: &str, fields: Fields) -> HaiResult<usize> {
        self.access(key, |map| {
            let old = map.len();
            map.extend(fields);
            Ok(map.len() - old)
        })
    }

    /// 返回实际删除数量。
    pub fn hdel(&self, key: &str, fields: &[&str]) -> HaiResult<usize> {
        self.access(key, |map| {
            Ok(fields
                .iter()
                .filter(|f| map.shift_remove(**f).is_some())
                .count())
        })
    }

    /// 判断字段是否存在，包含显式 null。
    pub fn hexists(&self, key: &str, field: &str) -> HaiResult<bool> {
        self.access(key, |map| Ok(map.contains_key(field)))
    }

    /// 独立的字段快照。
    pub fn hgetall(&self, key: &str) -> HaiResult<Fields> {
        self.access(key, |map| Ok(map.clone()))
    }

    /// 字段名列表。
    pub fn hkeys(&self, key: &str) -> HaiResult<Vec<String>> {
        self.access(key, |map| Ok(map.keys().cloned().collect()))
    }

    /// 值列表。
    pub fn hvals(&self, key: &str) -> HaiResult<Vec<Value>> {
        self.access(key, |map| Ok(map.values().cloned().collect()))
    }

    /// 字段数量。
    pub fn hlen(&self, key: &str) -> HaiResult<usize> {
        self.access(key, |map| Ok(map.len()))
    }

    /// 按字段顺序读取，保留空位。
    pub fn hmget(&self, key: &str, fields: &[&str]) -> HaiResult<Vec<Option<Value>>> {
        self.access(key, |map| {
            Ok(fields.iter().map(|f| map.get(*f).cloned()).collect())
        })
    }

    /// 原子累加安全整数。无效输入不改变快照或期限。
    pub fn hincrBy(&self, key: &str, field: &str, increment: i64) -> HaiResult<i64> {
        self.access(key, |map| {
            let current = match map.get(field) {
                None => 0,
                Some(Value::Number(n)) => counter_value(n)?,
                _ => return Err(INVALID),
            };
            let next = safe_integer(current + safe_integer(increment)?)?;
            map.insert(field.to_owned(), next.into());
            Ok(next)
        })
    }
}

/// 双端列表。内存提供方的阻塞读取仅检查本次已有的项目。
pub struct List;

impl List {
    fn access<T>(
        &self,
        key: &str,
        action: impl FnOnce(&mut VecDeque<Value>) -> HaiResult<T>,
    ) -> HaiResult<T> {
        cache.kv.access(|s, _| {
            s.collection(
                key,
                || Data::List(VecDeque::new()),
                |data| match data {
                    Data::List(list) => action(list),
                    _ => Err(INVALID),
                },
            )
        })
    }

    /// 依次放入队首，返回新长度。
    pub fn lpush(&self, key: &str, values: Vec<Value>) -> HaiResult<usize> {
        self.access(key, |list| {
            for item in values {
                list.push_front(item)
            }
            Ok(list.len())
        })
    }

    /// 依次放入队末，返回新长度。
    pub fn rpush(&self, key: &str, values: Vec<Value>) -> HaiResult<usize> {
        self.access(key, |list| {
            list.extend(values);
            Ok(list.len())
        })
    }

    /// 取出队首。
    pub fn lpop(&self, key: &str) -> HaiResult<Option<Value>> {
        self.access(key, |list| Ok(list.pop_front()))
    }

    /// 取出队末。
    pub fn rpop(&self, key: &str) -> HaiResult<Option<Value>> {
        self.access(key, |list| Ok(list.pop_back()))
    }

    /// 当前长度。
    pub fn llen(&self, key: &str) -> HaiResult<usize> {
        self.access(key, |list| Ok(list.len()))
    }

    /// 读取闭区间，支持负下标。
    pub fn lrange(&self, key: &str, start: i64, stop: i64) -> HaiResult<Vec<Value>> {
        self.access(key, |list| {
            Ok(list
                .range(range(list.len(), start, stop)?)
                .cloned()
                .collect())
        })
    }

    /// 按下标读取，越界返回 None。
    pub fn lindex(&self, key: &str, index: i64) -> HaiResult<Option<Value>> {
        self.access(key, |list| {
            Ok(list.range(range(list.len(), index, index)?).next().cloned())
        })
    }

    /// 替换指定位置。空键和下标越界使用不同的错误码。
    pub fn lset(&self, key: &str, index: i64, value: Value) -> HaiResult<()> {
        self.access(key, |list| {
            if list.is_empty() {
                return Err(Error::KEY_NOT_FOUND);
            }
            let indices = range(list.len(), index, index)?;
            *list.range_mut(indices).next().ok_or(INVALID)? = value;
            Ok(())
        })
    }

    /// 仅保留闭区间内的元素。
    pub fn ltrim(&self, key: &str, start: i64, stop: i64) -> HaiResult<()> {
        self.access(key, |list| {
            let keep = range(list.len(), start, stop)?;
            list.truncate(keep.end);
            list.drain(..keep.start);
            Ok(())
        })
    }

    fn first(&self, keys: &[&str], left: bool) -> HaiResult<Option<(String, Value)>> {
        cache.kv.access(|s, _| {
            for &key in keys {
                let item = s.collection(
                    key,
                    || Data::List(VecDeque::new()),
                    |value| match value {
                        Data::List(list) => Ok(if left {
                            list.pop_front()
                        } else {
                            list.pop_back()
                        }),
                        _ => Err(INVALID),
                    },
                )?;
                if let Some(item) = item {
                    return Ok(Some((key.to_owned(), item)));
                }
            }
            Ok(None)
        })
    }

    /// 顺序检查各键并取首个非空列表的队首，内存模式不等待。
    pub fn blpop(&self, _timeout: f64, keys: &[&str]) -> HaiResult<Option<(String, Value)>> {
        self.first(keys, true)
    }
    /// 顺序检查各键并取首个非空列表的队末，内存模式不等待。
    pub fn brpop(&self, _timeout: f64, keys: &[&str]) -> HaiResult<Option<(String, Value)>> {
        self.first(keys, false)
    }
}

/// JSON 快照集合，以保留属性顺序的序列化值判断成员是否相同。
pub struct Set;

impl Set {
    fn access<T>(
        &self,
        key: &str,
        action: impl FnOnce(&mut Fields) -> HaiResult<T>,
    ) -> HaiResult<T> {
        cache.kv.access(|s, _| {
            s.collection(
                key,
                || Data::Set(Fields::new()),
                |data| match data {
                    Data::Set(set) => action(set),
                    _ => Err(INVALID),
                },
            )
        })
    }
    /// 加入成员，返回新增数量。
    pub fn sadd(&self, key: &str, values: Vec<Value>) -> HaiResult<usize> {
        self.access(key, |set| {
            let old = set.len();
            for item in values {
                set.insert(item.to_string(), item);
            }
            Ok(set.len() - old)
        })
    }
    /// 删除成员，返回实际删除数量。
    pub fn srem(&self, key: &str, values: &[Value]) -> HaiResult<usize> {
        self.access(key, |set| {
            Ok(values
                .iter()
                .filter(|v| set.shift_remove(&v.to_string()).is_some())
                .count())
        })
    }
    /// 集合快照。
    pub fn smembers(&self, key: &str) -> HaiResult<Vec<Value>> {
        self.access(key, |set| Ok(set.values().cloned().collect()))
    }
    /// 是否包含成员。
    pub fn sismember(&self, key: &str, value: &Value) -> HaiResult<bool> {
        self.access(key, |set| Ok(set.contains_key(&value.to_string())))
    }
    /// 成员数量。
    pub fn scard(&self, key: &str) -> HaiResult<usize> {
        self.access(key, |set| Ok(set.len()))
    }

    fn members<'a>(store: &'a Store, key: &str) -> HaiResult<Option<&'a Fields>> {
        match store.values.get(key).map(|entry| &entry.value) {
            Some(Data::Set(set)) => Ok(Some(set)),
            None => Ok(None),
            _ => Err(INVALID),
        }
    }

    /// 所有集合的交集。
    pub fn sinter(&self, keys: &[&str]) -> HaiResult<Vec<Value>> {
        self.combine(keys, true)
    }
    /// 第一个集合去除后续集合包含的成员。
    pub fn sdiff(&self, keys: &[&str]) -> HaiResult<Vec<Value>> {
        self.combine(keys, false)
    }
    fn combine(&self, keys: &[&str], intersection: bool) -> HaiResult<Vec<Value>> {
        cache.kv.access(|s, _| {
            let sets = keys
                .iter()
                .map(|key| Self::members(s, key))
                .collect::<HaiResult<Vec<_>>>()?;
            let Some(Some(first)) = sets.first() else {
                return Ok(Vec::new());
            };
            Ok(first
                .iter()
                .filter(|(k, _)| {
                    sets[1..]
                        .iter()
                        .all(|set| set.is_some_and(|m| m.contains_key(k.as_str())) == intersection)
                })
                .map(|(_, v)| v.clone())
                .collect())
        })
    }

    /// 所有集合的并集。
    pub fn sunion(&self, keys: &[&str]) -> HaiResult<Vec<Value>> {
        cache.kv.access(|s, _| {
            let mut combined = Fields::new();
            for key in keys {
                if let Some(set) = Self::members(s, key)? {
                    combined.extend(set.clone());
                }
            }
            Ok(combined.into_values().collect())
        })
    }

    /// 随机抽取。负数允许重复，省略数量时仅返回一个值。
    pub fn srandmember(&self, key: &str, count: Option<i64>) -> HaiResult<Value> {
        self.draw(key, count, false)
    }

    /// 随机弹出成员。
    pub fn spop(&self, key: &str, count: Option<i64>) -> HaiResult<Value> {
        self.draw(key, count, true)
    }

    fn draw(&self, key: &str, count: Option<i64>, pop: bool) -> HaiResult<Value> {
        use std::hash::{BuildHasher, RandomState};
        let n = safe_integer(count.unwrap_or(1))?;
        if pop && n < 0 {
            return Err(INVALID);
        }
        // 只用于抽样顺序，锁凭据使用独立的安全随机源。
        let rng = RandomState::new();
        self.access(key, |set| {
            let mut items: Vec<_> = set.keys().cloned().collect();
            let mut result = Vec::new();
            let limit = if n < 0 && !items.is_empty() {
                // 负数允许重复抽样，不能让一个很小的集合触发无上限的响应分配。
                let samples = usize::try_from(-n).map_err(|_| INVALID)?;
                let max_bytes = items.iter().map(String::len).max().unwrap_or_default();
                let per_item = max_bytes.saturating_add(std::mem::size_of::<Value>());
                if samples > (64 * 1024 * 1024) / per_item {
                    return Err(INVALID);
                }
                samples
            } else {
                n.clamp(0, items.len() as i64) as usize
            };
            if result.try_reserve(limit).is_err() {
                return Err(INVALID);
            }
            for i in 0..limit {
                let index = rng.hash_one(i) as usize % items.len();
                let name = if n < 0 {
                    items[index].clone()
                } else {
                    items.swap_remove(index)
                };
                let item = if pop {
                    set.swap_remove(&name)
                } else {
                    set.get(&name).cloned()
                };
                result.push(item.ok_or(INVALID)?);
            }
            Ok(if count.is_none() {
                result.pop().unwrap_or(Value::Null)
            } else {
                Value::Array(result)
            })
        })
    }
}
