//! 结构化值在 Redis 中沿用 JSON 快照，字段名、键和数值参数原样绑定。
use super::snapshot::encode;
use super::{Cmd, Error, HaiResult, RedisHash, RedisList, RedisSet, State, Value, cmd, decode};
use serde_json::Map;

fn many(db: &State, request: &Cmd) -> HaiResult<Vec<Value>> {
    let raw: Vec<String> = db.run(request)?;
    Ok(raw.into_iter().map(decode).collect())
}
fn one(db: &State, request: &Cmd) -> HaiResult<Option<Value>> {
    let raw: Option<String> = db.run(request)?;
    Ok(raw.map(decode))
}
fn encoded(values: &[Value]) -> Vec<String> {
    values.iter().map(encode).collect()
}

impl RedisHash {
    /// 单字段读取。
    pub fn hget(&self, key: &str, field: &str) -> HaiResult<Option<Value>> {
        one(&self.0, cmd("HGET").arg(self.0.key(key)).arg(field))
    }
    /// 写入一个或多个字段。
    pub fn hset(&self, key: &str, entries: Map<String, Value>) -> HaiResult<usize> {
        if entries.is_empty() {
            return Ok(0);
        }
        let mut query = cmd("HSET");
        query.arg(self.0.key(key));
        for (k, v) in entries {
            query.arg(k).arg(encode(&v));
        }
        self.0.run(&query)
    }
    /// 删除字段。
    pub fn hdel(&self, key: &str, fields: &[&str]) -> HaiResult<usize> {
        self.0.run(cmd("HDEL").arg(self.0.key(key)).arg(fields))
    }
    /// 判断字段存在性。
    pub fn hexists(&self, key: &str, field: &str) -> HaiResult<bool> {
        self.0.run(cmd("HEXISTS").arg(self.0.key(key)).arg(field))
    }
    /// 读取全部字段。
    pub fn hgetall(&self, key: &str) -> HaiResult<Map<String, Value>> {
        let raw: Vec<(String, String)> = self.0.run(cmd("HGETALL").arg(self.0.key(key)))?;
        Ok(raw.into_iter().map(|(k, v)| (k, decode(v))).collect())
    }
    /// 所有字段名。
    pub fn hkeys(&self, key: &str) -> HaiResult<Vec<String>> {
        self.0.run(cmd("HKEYS").arg(self.0.key(key)))
    }
    /// 所有字段值。
    pub fn hvals(&self, key: &str) -> HaiResult<Vec<Value>> {
        many(&self.0, cmd("HVALS").arg(self.0.key(key)))
    }
    /// 字段个数。
    pub fn hlen(&self, key: &str) -> HaiResult<usize> {
        self.0.run(cmd("HLEN").arg(self.0.key(key)))
    }
    /// 批量读取，缺失项保留位置。
    pub fn hmget(&self, key: &str, fields: &[&str]) -> HaiResult<Vec<Option<Value>>> {
        let raw: Vec<Option<String>> = self.0.run(cmd("HMGET").arg(self.0.key(key)).arg(fields))?;
        Ok(raw.into_iter().map(|v| v.map(decode)).collect())
    }
    /// 整数字段计数。
    pub fn hincrBy(&self, key: &str, field: &str, n: i64) -> HaiResult<i64> {
        self.0
            .run(cmd("HINCRBY").arg(self.0.key(key)).arg(field).arg(n))
    }
}

impl RedisList {
    /// 从左侧写入。
    pub fn lpush(&self, key: &str, values: Vec<Value>) -> HaiResult<usize> {
        self.0
            .run(cmd("LPUSH").arg(self.0.key(key)).arg(encoded(&values)))
    }
    /// 从右侧写入。
    pub fn rpush(&self, key: &str, values: Vec<Value>) -> HaiResult<usize> {
        self.0
            .run(cmd("RPUSH").arg(self.0.key(key)).arg(encoded(&values)))
    }
    /// 从左侧弹出。
    pub fn lpop(&self, key: &str) -> HaiResult<Option<Value>> {
        one(&self.0, cmd("LPOP").arg(self.0.key(key)))
    }
    /// 从右侧弹出。
    pub fn rpop(&self, key: &str) -> HaiResult<Option<Value>> {
        one(&self.0, cmd("RPOP").arg(self.0.key(key)))
    }
    /// 列表长度。
    pub fn llen(&self, key: &str) -> HaiResult<usize> {
        self.0.run(cmd("LLEN").arg(self.0.key(key)))
    }
    /// 读取含首尾端点的区间。
    pub fn lrange(&self, key: &str, start: i64, stop: i64) -> HaiResult<Vec<Value>> {
        many(
            &self.0,
            cmd("LRANGE").arg(self.0.key(key)).arg(start).arg(stop),
        )
    }
    /// 按位置读取。
    pub fn lindex(&self, key: &str, index: i64) -> HaiResult<Option<Value>> {
        one(&self.0, cmd("LINDEX").arg(self.0.key(key)).arg(index))
    }
    /// 按位置写入。
    pub fn lset(&self, key: &str, index: i64, value: Value) -> HaiResult<()> {
        self.0.run(
            cmd("LSET")
                .arg(self.0.key(key))
                .arg(index)
                .arg(encode(&value)),
        )
    }
    /// 保留指定区间。
    pub fn ltrim(&self, key: &str, start: i64, stop: i64) -> HaiResult<()> {
        self.0
            .run(cmd("LTRIM").arg(self.0.key(key)).arg(start).arg(stop))
    }
    fn pop(&self, name: &str, timeout: f64, keys: &[&str]) -> HaiResult<Option<(String, Value)>> {
        if !timeout.is_finite() || timeout < 0.0 || keys.is_empty() {
            return Err(Error::OPERATION_FAILED);
        }
        if self
            .0
            .db
            .lock()
            .map_err(|_| Error::CONNECTION_FAILED)?
            .is_none()
        {
            return Err(Error::NOT_INITIALIZED);
        }
        // 阻塞调用独占短连接，保证同一实例中的生产者仍可写入。
        // 将无限阻塞拆成有界的服务端等待，只在确认超时且未消费时继续。
        // 连接失败的写操作结果未知，不能重放。关闭实例后最迟在本轮等待结束时退出。
        let names = self.0.atomic_keys(keys)?;
        let start = std::time::Instant::now();
        let interval = std::time::Duration::from_millis(250);
        let mut db = self.0.config.open(interval)?;
        loop {
            if self
                .0
                .db
                .lock()
                .map_err(|_| Error::CONNECTION_FAILED)?
                .is_none()
            {
                return Err(Error::NOT_INITIALIZED);
            }
            let remaining = timeout - start.elapsed().as_secs_f64();
            if timeout > 0.0 && remaining <= 0.0 {
                return Ok(None);
            }
            let wait = if timeout == 0.0 {
                interval.as_secs_f64()
            } else {
                remaining.min(interval.as_secs_f64())
            };
            let raw: Option<(String, String)> = cmd(name)
                .arg(&names)
                .arg(wait.max(0.001))
                .query(db.connection())
                .map_err(|_| Error::OPERATION_FAILED)?;
            if let Some((k, v)) = raw {
                return Ok(Some((
                    k.strip_prefix(&self.0.config.keyPrefix)
                        .unwrap_or(&k)
                        .to_owned(),
                    decode(v),
                )));
            }
        }
    }
    /// 阻塞等待左侧弹出。
    pub fn blpop(&self, timeout: f64, keys: &[&str]) -> HaiResult<Option<(String, Value)>> {
        self.pop("BLPOP", timeout, keys)
    }
    /// 阻塞等待右侧弹出。
    pub fn brpop(&self, timeout: f64, keys: &[&str]) -> HaiResult<Option<(String, Value)>> {
        self.pop("BRPOP", timeout, keys)
    }
}

impl RedisSet {
    /// 添加成员。
    pub fn sadd(&self, key: &str, values: Vec<Value>) -> HaiResult<usize> {
        self.0
            .run(cmd("SADD").arg(self.0.key(key)).arg(encoded(&values)))
    }
    /// 删除成员。
    pub fn srem(&self, key: &str, values: &[Value]) -> HaiResult<usize> {
        self.0
            .run(cmd("SREM").arg(self.0.key(key)).arg(encoded(values)))
    }
    /// 查询全部成员。
    pub fn smembers(&self, key: &str) -> HaiResult<Vec<Value>> {
        many(&self.0, cmd("SMEMBERS").arg(self.0.key(key)))
    }
    /// 判断成员存在性。
    pub fn sismember(&self, key: &str, value: &Value) -> HaiResult<bool> {
        self.0
            .run(cmd("SISMEMBER").arg(self.0.key(key)).arg(encode(value)))
    }
    /// 成员个数。
    pub fn scard(&self, key: &str) -> HaiResult<usize> {
        self.0.run(cmd("SCARD").arg(self.0.key(key)))
    }
    /// 交集。
    pub fn sinter(&self, keys: &[&str]) -> HaiResult<Vec<Value>> {
        many(&self.0, cmd("SINTER").arg(self.0.atomic_keys(keys)?))
    }
    /// 并集。
    pub fn sunion(&self, keys: &[&str]) -> HaiResult<Vec<Value>> {
        many(&self.0, cmd("SUNION").arg(self.0.atomic_keys(keys)?))
    }
    /// 差集。
    pub fn sdiff(&self, keys: &[&str]) -> HaiResult<Vec<Value>> {
        many(&self.0, cmd("SDIFF").arg(self.0.atomic_keys(keys)?))
    }
    fn draw(&self, name: &str, key: &str, count: Option<i64>) -> HaiResult<Value> {
        let mut query = cmd(name);
        query.arg(self.0.key(key));
        if let Some(n) = count {
            Ok(many(&self.0, query.arg(n))?.into())
        } else {
            Ok(one(&self.0, &query)?.unwrap_or(Value::Null))
        }
    }
    /// 读取随机成员。
    pub fn srandmember(&self, key: &str, count: Option<i64>) -> HaiResult<Value> {
        self.draw("SRANDMEMBER", key, count)
    }
    /// 随机弹出。
    pub fn spop(&self, key: &str, count: Option<i64>) -> HaiResult<Value> {
        self.draw("SPOP", key, count)
    }
}
