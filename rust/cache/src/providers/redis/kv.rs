//! 原子条件写入和扫描，所有命令都只使用调用方配置的键空间。
use super::snapshot::encode;
use super::{Error, HaiResult, RedisKv, Value, cmd, decode};
use crate::{
    CompareAndSwapOptions, ScanOptions, SetOptions, cas_policy, providers::memory::now,
    valid_cursor,
};
use std::collections::BTreeSet;

impl RedisKv {
    fn batches<'a>(&self, keys: &'a [&'a str]) -> impl Iterator<Item = &'a [&'a str]> {
        let size = crate::independent_batch(keys.len(), self.0.config.clustered());
        keys.chunks(size.max(1))
    }
    fn count_keys(&self, command: &str, keys: &[&str]) -> HaiResult<usize> {
        let mut result = 0;
        for group in self.batches(keys) {
            let count: usize = self.0.run(cmd(command).arg(self.0.keys(group)))?;
            result += count;
        }
        Ok(result)
    }
    /// 缺失值和实际保存的 null 分开返回。
    pub fn get(&self, key: &str) -> HaiResult<Option<Value>> {
        let raw: Option<String> = self.0.run(cmd("GET").arg(self.0.key(key)))?;
        Ok(raw.map(decode))
    }
    /// Redis 以服务器时钟计算相对期限。
    pub fn set(
        &self,
        key: &str,
        value: impl Into<Value>,
        options: impl Into<Option<SetOptions>>,
    ) -> HaiResult<bool> {
        let opt = options.into().unwrap_or_default();
        let args = opt.redisArguments(now()?)?;
        let mut request = cmd("SET");
        request.arg(self.0.key(key)).arg(encode(&value.into()));
        for (name, value) in args {
            request.arg(name);
            if let Some(n) = value {
                request.arg(n);
            }
        }
        let reply: Option<String> = self.0.run(&request)?;
        match reply.as_deref() {
            Some("OK") => Ok(true),
            None => Ok(false),
            _ => Err(Error::OPERATION_FAILED),
        }
    }

    /// 单键比较并替换或删除。
    pub fn compareAndSwap(
        &self,
        key: &str,
        expected: Option<&Value>,
        next: Option<Value>,
        options: impl Into<Option<CompareAndSwapOptions>>,
    ) -> HaiResult<bool> {
        let opt = options.into().unwrap_or_default();
        let mode = cas_policy(opt.keepTtl, opt.px)?;
        self.0.run(
            cmd("EVAL")
                .arg(include_str!("cas.lua"))
                .arg(1)
                .arg(self.0.key(key))
                .arg(if expected.is_some() {
                    "value"
                } else {
                    "missing"
                })
                .arg(expected.map(encode).unwrap_or_default())
                .arg(if next.is_some() { "value" } else { "delete" })
                .arg(next.as_ref().map(encode).unwrap_or_default())
                .arg(mode)
                .arg(opt.px.unwrap_or(0)),
        )
    }
    /// 原子删除多键。
    pub fn del(&self, keys: &[&str]) -> HaiResult<usize> {
        self.count_keys("DEL", keys)
    }
    /// 返回已存在键的数量。
    pub fn exists(&self, keys: &[&str]) -> HaiResult<usize> {
        self.count_keys("EXISTS", keys)
    }
    /// 秒数期限。
    pub fn expire(&self, key: &str, seconds: i64) -> HaiResult<bool> {
        self.0.run(cmd("EXPIRE").arg(self.0.key(key)).arg(seconds))
    }
    /// Unix 秒期限。
    pub fn expireAt(&self, key: &str, timestamp: i64) -> HaiResult<bool> {
        self.0
            .run(cmd("EXPIREAT").arg(self.0.key(key)).arg(timestamp))
    }
    /// 剩余秒数，永久为 -1，缺失为 -2。
    pub fn ttl(&self, key: &str) -> HaiResult<i64> {
        self.0.run(cmd("TTL").arg(self.0.key(key)))
    }
    /// 删除过期时间。
    pub fn persist(&self, key: &str) -> HaiResult<bool> {
        self.0.run(cmd("PERSIST").arg(self.0.key(key)))
    }
    /// 键类型。
    pub fn r#type(&self, key: &str) -> HaiResult<String> {
        self.0.run(cmd("TYPE").arg(self.0.key(key)))
    }
    /// 加一。
    pub fn incr(&self, key: &str) -> HaiResult<i64> {
        self.incrBy(key, 1)
    }
    /// 减一。
    pub fn decr(&self, key: &str) -> HaiResult<i64> {
        self.decrBy(key, 1)
    }
    /// 增加整数。
    pub fn incrBy(&self, key: &str, n: i64) -> HaiResult<i64> {
        self.0.run(cmd("INCRBY").arg(self.0.key(key)).arg(n))
    }
    /// 减少整数。
    pub fn decrBy(&self, key: &str, n: i64) -> HaiResult<i64> {
        self.0.run(cmd("DECRBY").arg(self.0.key(key)).arg(n))
    }
    /// 保留顺序和缺失项。
    pub fn mget(&self, keys: &[&str]) -> HaiResult<Vec<Option<Value>>> {
        let mut values = Vec::with_capacity(keys.len());
        for group in self.batches(keys) {
            let raw: Vec<Option<String>> = self.0.run(cmd("MGET").arg(self.0.keys(group)))?;
            values.extend(raw.into_iter().map(|v| v.map(decode)));
        }
        Ok(values)
    }
    /// 在一条 Redis 命令中写入多个键。
    pub fn mset(&self, items: Vec<(&str, Value)>) -> HaiResult<()> {
        if items.is_empty() {
            return Ok(());
        }
        let mut request = cmd("MSET");
        let names = self
            .0
            .atomic_keys(&items.iter().map(|(k, _)| *k).collect::<Vec<_>>())?;
        for (key, (_, v)) in names.into_iter().zip(items) {
            request.arg(key).arg(encode(&v));
        }
        self.0.run(&request)
    }
    /// 按实际游标扫描，返回去除前缀的逻辑键。
    pub fn scan(&self, cursor: &str, options: ScanOptions<'_>) -> HaiResult<(String, Vec<String>)> {
        let count = options.count.unwrap_or(10);
        if (!self.0.config.clustered() && !valid_cursor(cursor.as_bytes()))
            || cursor.len() > 1024
            || count == 0
            || count as u64 > crate::options::MAX_SAFE as u64
        {
            return Err(Error::INVALID_SCAN);
        }
        #[cfg(feature = "topology")]
        if self.0.config.clustered() {
            return self
                .0
                .cluster_scan(cursor, options.r#match.unwrap_or("*"), count);
        }
        let prefix = &self.0.config.keyPrefix;
        let pattern = crate::redis_pattern(prefix, options.r#match.unwrap_or("*"));
        let (next, keys): (String, Vec<String>) = self.0.run(
            cmd("SCAN")
                .arg(cursor)
                .arg("MATCH")
                .arg(pattern)
                .arg("COUNT")
                .arg(count),
        )?;
        Ok((
            next,
            crate::redis_keys(prefix, &keys.iter().map(String::as_str).collect::<Vec<_>>()),
        ))
    }
    /// 遍历 SCAN 并去重。
    pub fn keys(&self, pattern: &str) -> HaiResult<Vec<String>> {
        let mut result = BTreeSet::new();
        let mut cursor = String::from("0");
        loop {
            let (next, keys) = self.scan(
                &cursor,
                ScanOptions {
                    count: Some(100),
                    r#match: Some(pattern),
                },
            )?;
            result.extend(keys);
            if next == "0" {
                break;
            }
            cursor = next;
        }
        Ok(result.into_iter().collect())
    }
}
