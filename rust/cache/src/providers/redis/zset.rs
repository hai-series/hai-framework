//! 有序集合区间在原生接口中统一带回分数。
use super::{Cmd, Error, HaiResult, RedisZSet, cmd};
use crate::{ScoreRange, ZMember};

impl RedisZSet {
    /// 写入或调整分数。
    pub fn zadd(&self, key: &str, members: Vec<ZMember>) -> HaiResult<usize> {
        let mut query = cmd("ZADD");
        query.arg(self.0.key(key));
        for item in members {
            if item.score.is_nan() {
                return Err(Error::OPERATION_FAILED);
            }
            query.arg(item.score).arg(item.member);
        }
        self.0.run(&query)
    }
    /// 删除成员。
    pub fn zrem(&self, key: &str, members: &[&str]) -> HaiResult<usize> {
        self.0.run(cmd("ZREM").arg(self.0.key(key)).arg(members))
    }
    /// 查询分数。
    pub fn zscore(&self, key: &str, member: &str) -> HaiResult<Option<f64>> {
        self.0.run(cmd("ZSCORE").arg(self.0.key(key)).arg(member))
    }
    /// 升序名次。
    pub fn zrank(&self, key: &str, member: &str) -> HaiResult<Option<usize>> {
        self.0.run(cmd("ZRANK").arg(self.0.key(key)).arg(member))
    }
    /// 降序名次。
    pub fn zrevrank(&self, key: &str, member: &str) -> HaiResult<Option<usize>> {
        self.0.run(cmd("ZREVRANK").arg(self.0.key(key)).arg(member))
    }
    fn page(&self, request: &Cmd) -> HaiResult<Vec<ZMember>> {
        let entries: Vec<(String, f64)> = self.0.run(request)?;
        Ok(entries
            .into_iter()
            .map(|(member, score)| ZMember { member, score })
            .collect())
    }
    /// 升序按名次分页。
    pub fn zrange(&self, key: &str, start: i64, stop: i64) -> HaiResult<Vec<ZMember>> {
        self.page(
            cmd("ZRANGE")
                .arg(self.0.key(key))
                .arg(start)
                .arg(stop)
                .arg("WITHSCORES"),
        )
    }
    /// 降序按名次分页。
    pub fn zrevrange(&self, key: &str, start: i64, stop: i64) -> HaiResult<Vec<ZMember>> {
        self.page(
            cmd("ZREVRANGE")
                .arg(self.0.key(key))
                .arg(start)
                .arg(stop)
                .arg("WITHSCORES"),
        )
    }
    /// 在分数范围内分页。
    pub fn zrangeByScore(
        &self,
        key: &str,
        bounds: ScoreRange,
        offset: i64,
        count: i64,
    ) -> HaiResult<Vec<ZMember>> {
        self.page(
            cmd("ZRANGEBYSCORE")
                .arg(self.0.key(key))
                .arg(bounds.redis().as_slice())
                .arg("WITHSCORES")
                .arg("LIMIT")
                .arg(offset)
                .arg(count),
        )
    }
    /// 成员个数。
    pub fn zcard(&self, key: &str) -> HaiResult<usize> {
        self.0.run(cmd("ZCARD").arg(self.0.key(key)))
    }
    /// 统计分数区间内成员。
    pub fn zcount(&self, key: &str, bounds: ScoreRange) -> HaiResult<usize> {
        self.0.run(
            cmd("ZCOUNT")
                .arg(self.0.key(key))
                .arg(bounds.redis().as_slice()),
        )
    }
    /// 增加分数。
    pub fn zincrBy(&self, key: &str, by: f64, member: &str) -> HaiResult<f64> {
        self.0
            .run(cmd("ZINCRBY").arg(self.0.key(key)).arg(by).arg(member))
    }
    /// 按名次移除。
    pub fn zremRangeByRank(&self, key: &str, start: i64, stop: i64) -> HaiResult<usize> {
        self.0.run(
            cmd("ZREMRANGEBYRANK")
                .arg(self.0.key(key))
                .arg(start)
                .arg(stop),
        )
    }
    /// 按分数移除。
    pub fn zremRangeByScore(&self, key: &str, bounds: ScoreRange) -> HaiResult<usize> {
        self.0.run(
            cmd("ZREMRANGEBYSCORE")
                .arg(self.0.key(key))
                .arg(bounds.redis().as_slice()),
        )
    }
}
