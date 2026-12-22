//! 将 JS 传入的快照转换为 Cache 公开操作。所有键、期限和条件由 Rust 内存后端管理。
use crate::transfer::{read, reply};
use hai_cache::{
    CompareAndSwapOptions, HaiCacheError as Error, LockOptions, MemoryConfig, ScanOptions,
    ScoreRange, SetOptions, ZMember, cache,
};
use hai_core::{HaiError, HaiResult};
use serde_json::{Value, json};
const INVALID: HaiError = Error::OPERATION_FAILED;

fn set_time(_now: f64) {
    #[cfg(target_arch = "wasm32")]
    hai_cache::set_clock(_now as i64);
}

#[unsafe(no_mangle)]
pub extern "C" fn memory_connect() -> bool {
    cache.init(MemoryConfig).is_ok()
}

#[unsafe(no_mangle)]
pub extern "C" fn memory_close() -> bool {
    cache.close().is_ok()
}

// 热路径的数字直接经 WASM 数值参数传递。其余数据由 JS 在进入 Rust 前完成快照。
#[unsafe(no_mangle)]
pub extern "C" fn get(key_len: usize, now: f64) -> f64 {
    set_time(now);
    read(key_len, |bytes| {
        let Ok(key) = std::str::from_utf8(bytes) else {
            return f64::NEG_INFINITY;
        };
        let typed = |value: Option<&Value>| match value {
            None | Some(Value::Null) => f64::INFINITY,
            Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NEG_INFINITY),
            Some(value) => {
                reply(value);
                f64::NAN
            }
        };
        #[cfg(target_arch = "wasm32")]
        let result = cache.kv.readSnapshot(
            key,
            |bytes| {
                crate::transfer::reply_snapshot(bytes);
                f64::NAN
            },
            typed,
        );
        #[cfg(not(target_arch = "wasm32"))]
        let result = cache.kv.get(key).map(|value| typed(value.as_ref()));
        result.unwrap_or(f64::NEG_INFINITY)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn set(
    key_len: usize,
    len: usize,
    number: f64,
    nx: bool,
    xx: bool,
    keep: bool,
    end: f64,
    now: f64,
) -> i32 {
    set_time(now);
    read(len, |bytes| {
        let Some((name, snapshot)) = bytes.split_at_checked(key_len) else {
            return -1;
        };
        let Ok(key) = std::str::from_utf8(name) else {
            return -1;
        };
        let options = SetOptions {
            nx,
            xx,
            keepTtl: keep,
            pxat: (end != 0.0).then_some(end as i64),
            ..Default::default()
        };
        #[cfg(target_arch = "wasm32")]
        if !snapshot.is_empty() {
            return cache
                .kv
                .setSnapshot(key, snapshot, options)
                .map_or(-1, i32::from);
        }
        let value = if snapshot.is_empty() {
            if number.fract() == 0.0 && number.abs() <= 9_007_199_254_740_991.0 {
                Value::from(number as i64)
            } else {
                Value::from(number)
            }
        } else {
            let Ok(v) = serde_json::from_slice::<Value>(snapshot) else {
                return -3;
            };
            v
        };
        cache.kv.set(key, value, options).map_or(-1, i32::from)
    })
}

fn text(v: &Value) -> HaiResult<&str> {
    v.as_str().ok_or(INVALID)
}
fn strings(values: &[Value]) -> HaiResult<Vec<&str>> {
    values.iter().map(text).collect()
}
fn integer(v: &Value) -> HaiResult<i64> {
    v.as_i64().ok_or(INVALID)
}
fn optional(v: Option<&Value>) -> HaiResult<Option<i64>> {
    v.map(integer).transpose()
}
fn score(v: &Value) -> HaiResult<f64> {
    match v.as_str() {
        Some("+inf") => Ok(f64::INFINITY),
        Some("-inf") => Ok(f64::NEG_INFINITY),
        _ => v.as_f64().ok_or(INVALID),
    }
}
fn score_value(n: f64) -> Value {
    if n.is_finite() {
        Value::from(n)
    } else if n > 0.0 {
        "+inf".into()
    } else {
        "-inf".into()
    }
}
fn bound(v: &Value) -> HaiResult<String> {
    if v.is_number() {
        Ok(v.to_string())
    } else {
        Ok(text(v)?.to_owned())
    }
}
fn members(items: Vec<ZMember>, with_scores: bool) -> Value {
    Value::Array(
        items
            .into_iter()
            .map(|item| {
                if with_scores {
                    json!({"member":item.member,"score":score_value(item.score)})
                } else {
                    item.member.into()
                }
            })
            .collect(),
    )
}

fn dispatch(input: &Value) -> HaiResult<Value> {
    let args = input.as_array().ok_or(INVALID)?;
    let op = text(args.first().ok_or(INVALID)?)?;
    let tail = &args[1..];
    let arg = |i: usize| tail.get(i).ok_or(INVALID);
    let key = || text(arg(0)?);
    let field = || text(arg(1)?);
    let rest = || tail.get(1..).ok_or(INVALID);
    let bounds = || ScoreRange::new(&bound(arg(1)?)?, &bound(arg(2)?)?);
    let (kv, hash, list, set, z, lock) = (
        &cache.kv,
        &cache.hash,
        &cache.list,
        &cache.set_,
        &cache.zset,
        &cache.lock,
    );
    Ok(match op {
        "redisPattern" => {
            let count = integer(arg(2)?)?;
            if !(1..=9_007_199_254_740_991).contains(&count) || integer(arg(3)?)? > 1024 {
                return Err(Error::INVALID_SCAN);
            }
            hai_cache::redis_pattern(key()?, field()?).into()
        }
        "redisMasters" => {
            let nodes: Vec<String> =
                serde_json::from_value(arg(0)?.clone()).map_err(|_| Error::INVALID_SCAN)?;
            json!(hai_cache::master_order(&nodes))
        }
        "redisNode" => {
            let cursor = key()?;
            if let Some(digest) = arg(1)?.as_str() {
                json!(hai_cache::cluster_cursor(
                    cursor,
                    digest,
                    integer(arg(2)?)? as usize
                )?)
            } else if hai_cache::valid_cursor(cursor.as_bytes()) {
                json!([0, cursor])
            } else {
                return Err(Error::INVALID_SCAN);
            }
        }
        "redisPage" => {
            let keys = hai_cache::redis_keys(key()?, &strings(arg(1)?.as_array().ok_or(INVALID)?)?);
            let position = text(arg(4)?)?;
            let cursor = if let Some(digest) = arg(5)?.as_str() {
                hai_cache::next_cursor(
                    digest,
                    integer(arg(2)?)? as usize,
                    integer(arg(3)?)? as usize,
                    position,
                )?
            } else {
                position.to_owned()
            };
            json!([cursor, keys])
        }
        "compareAndSwap" => {
            let options = arg(3)?;
            let expected = arg(1)?.get(0);
            let next = arg(2)?.get(0).cloned();
            kv.compareAndSwap(
                key()?,
                expected,
                next,
                CompareAndSwapOptions {
                    px: optional(options.get("px"))?,
                    keepTtl: options["keepTtl"] == true,
                },
            )?
            .into()
        }
        "del" => kv.del(&strings(tail)?)?.into(),
        "exists" => kv.exists(&strings(tail)?)?.into(),
        "expire" => kv.expire(key()?, integer(arg(1)?)?)?.into(),
        "expireAt" => kv.expireAt(key()?, integer(arg(1)?)?)?.into(),
        "ttl" => kv.ttl(key()?)?.into(),
        "persist" => kv.persist(key()?)?.into(),
        "incr" => kv.incr(key()?)?.into(),
        "decr" => kv.decr(key()?)?.into(),
        "incrBy" => kv.incrBy(key()?, integer(arg(1)?)?)?.into(),
        "decrBy" => kv.decrBy(key()?, integer(arg(1)?)?)?.into(),
        "mget" => json!(kv.mget(&strings(tail)?)?),
        "mset" => {
            let pairs = arg(0)?
                .as_array()
                .ok_or(INVALID)?
                .iter()
                .map(|item| Ok((text(&item[0])?, item[1].clone())))
                .collect::<HaiResult<Vec<_>>>()?;
            kv.mset(pairs)?;
            Value::Null
        }
        "keys" => kv.keys(key()?)?.into(),
        "type" => kv.r#type(key()?)?.into(),
        "scan" => {
            let options = tail.get(1);
            let count = optional(options.and_then(|v| v.get("count")))
                .and_then(|n| {
                    n.map(|n| usize::try_from(n).map_err(|_| INVALID))
                        .transpose()
                })
                .map_err(|_| Error::INVALID_SCAN)?;
            json!(kv.scan(
                key().map_err(|_| Error::INVALID_SCAN)?,
                ScanOptions {
                    count,
                    r#match: options.and_then(|v| v.get("match")).and_then(Value::as_str)
                }
            )?)
        }
        "hget" => hash.hget(key()?, field()?)?.into(),
        "hset" => {
            let fields = if let Some(field) = arg(1)?.as_str() {
                let mut row = serde_json::Map::new();
                row.insert(field.to_owned(), arg(2)?.clone());
                row
            } else {
                arg(1)?.as_object().ok_or(INVALID)?.clone()
            };
            hash.hset(key()?, fields)?.into()
        }
        "hdel" => hash.hdel(key()?, &strings(rest()?)?)?.into(),
        "hexists" => hash.hexists(key()?, field()?)?.into(),
        "hgetall" => hash.hgetall(key()?)?.into(),
        "hkeys" => hash.hkeys(key()?)?.into(),
        "hvals" => hash.hvals(key()?)?.into(),
        "hlen" => hash.hlen(key()?)?.into(),
        "hmget" => json!(hash.hmget(key()?, &strings(rest()?)?)?),
        "hincrBy" => hash.hincrBy(key()?, field()?, integer(arg(2)?)?)?.into(),
        "lpush" => list.lpush(key()?, rest()?.to_vec())?.into(),
        "rpush" => list.rpush(key()?, rest()?.to_vec())?.into(),
        "lpop" => list.lpop(key()?)?.into(),
        "rpop" => list.rpop(key()?)?.into(),
        "llen" => list.llen(key()?)?.into(),
        "lrange" => list
            .lrange(key()?, integer(arg(1)?)?, integer(arg(2)?)?)?
            .into(),
        "lindex" => list.lindex(key()?, integer(arg(1)?)?)?.into(),
        "lset" => {
            list.lset(key()?, integer(arg(1)?)?, arg(2)?.clone())?;
            Value::Null
        }
        "ltrim" => {
            list.ltrim(key()?, integer(arg(1)?)?, integer(arg(2)?)?)?;
            Value::Null
        }
        "blpop" => json!(list.blpop(0.0, &strings(rest()?)?)?),
        "brpop" => json!(list.brpop(0.0, &strings(rest()?)?)?),
        "sadd" => set.sadd(key()?, rest()?.to_vec())?.into(),
        "srem" => set.srem(key()?, rest()?)?.into(),
        "smembers" => set.smembers(key()?)?.into(),
        "sismember" => set.sismember(key()?, arg(1)?)?.into(),
        "scard" => set.scard(key()?)?.into(),
        "spop" => set.spop(key()?, optional(tail.get(1))?)?,
        "srandmember" => set.srandmember(key()?, optional(tail.get(1))?)?,
        "sunion" => set.sunion(&strings(tail)?)?.into(),
        "sinter" => set.sinter(&strings(tail)?)?.into(),
        "sdiff" => set.sdiff(&strings(tail)?)?.into(),
        "zadd" => {
            let entries = rest()?
                .iter()
                .map(|v| {
                    Ok(ZMember {
                        member: text(&v["member"])?.to_owned(),
                        score: score(&v["score"])?,
                    })
                })
                .collect::<HaiResult<Vec<_>>>()?;
            z.zadd(key()?, entries)?.into()
        }
        "zrem" => z.zrem(key()?, &strings(rest()?)?)?.into(),
        "zscore" => z.zscore(key()?, field()?)?.map(score_value).into(),
        "zrank" => z.zrank(key()?, field()?)?.into(),
        "zrevrank" => z.zrevrank(key()?, field()?)?.into(),
        "zrange" | "zrevrange" => {
            let start = integer(arg(1)?)?;
            let stop = integer(arg(2)?)?;
            let page = if op == "zrange" {
                z.zrange(key()?, start, stop)?
            } else {
                z.zrevrange(key()?, start, stop)?
            };
            members(page, tail.get(3).is_some_and(|v| v == true))
        }
        "zrangeByScore" => {
            let options = tail.get(3).unwrap_or(&Value::Null);
            members(
                z.zrangeByScore(
                    key()?,
                    bounds()?,
                    optional(options.get("offset"))?.unwrap_or(0),
                    optional(options.get("count"))?.unwrap_or(-1),
                )?,
                options["withScores"] == true,
            )
        }
        "zcard" => z.zcard(key()?)?.into(),
        "zcount" => z.zcount(key()?, bounds()?)?.into(),
        "zincrBy" => score_value(z.zincrBy(key()?, score(arg(1)?)?, text(arg(2)?)?)?),
        "zremRangeByRank" => z
            .zremRangeByRank(key()?, integer(arg(1)?)?, integer(arg(2)?)?)?
            .into(),
        "zremRangeByScore" => z.zremRangeByScore(key()?, bounds()?)?.into(),
        "acquire" => {
            let options = arg(1)?;
            let owner = options.get("owner").map(|v| v.as_str().unwrap_or_default());
            lock.acquireWithToken(
                key()?,
                LockOptions {
                    owner,
                    ttl: optional(options.get("ttl"))?,
                },
                text(arg(2)?)?,
            )?
            .into()
        }
        "release" => lock
            .release(key()?, arg(1)?.as_str().unwrap_or_default())?
            .into(),
        "isLocked" => lock.isLocked(key()?)?.into(),
        "extend" => lock
            .extend(
                key()?,
                integer(arg(1)?)?,
                arg(2)?.as_str().unwrap_or_default(),
            )?
            .into(),
        _ => return Err(INVALID),
    })
}

/// 成功时响应区持有 JSON。业务错误只返回稳定的编号，由 JS 恢复本地化消息。
#[unsafe(no_mangle)]
pub extern "C" fn command(len: usize, now: f64) -> i32 {
    set_time(now);
    let result = read(len, |input| {
        serde_json::from_slice(input)
            .map_err(|_| INVALID)
            .and_then(|v| dispatch(&v))
    });
    match result {
        Ok(value) => {
            reply(&value);
            0
        }
        Err(e) if e == Error::SCAN_TOPOLOGY_CHANGED => 14,
        Err(e) if e == Error::INVALID_SCAN => 13,
        Err(e) if e == Error::KEY_NOT_FOUND => 5,
        Err(e) if e == Error::NOT_INITIALIZED => 10,
        Err(_) => 2,
    }
}
