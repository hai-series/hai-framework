//! 有序集合。先比较数值，再按成员的 UTF-8 字节排序，与 Redis 的同分规则一致。
use crate::{
    HaiCacheError as Error, cache, collections::range, kv::safe_integer, providers::memory::Data,
};
use hai_core::HaiResult;
use std::collections::BTreeMap;

/// 分数和成员组成一个写入或读取项。
#[derive(Clone, Debug, PartialEq)]
pub struct ZMember {
    /// 唯一成员。
    pub member: String,
    /// 允许正负无穷，拒绝 NaN。
    pub score: f64,
}

#[derive(Clone, Copy, Debug)]
struct Bound {
    score: f64,
    exclusive: bool,
}

impl Bound {
    fn parse(raw: &str) -> HaiResult<Self> {
        let exclusive = raw.starts_with('(');
        let text = raw.strip_prefix('(').unwrap_or(raw);
        let score = match text.to_ascii_lowercase().as_str() {
            "inf" | "+inf" | "infinity" | "+infinity" => f64::INFINITY,
            "-inf" | "-infinity" => f64::NEG_INFINITY,
            _ => text
                .parse::<f64>()
                .ok()
                .filter(|s| s.is_finite())
                .ok_or(Error::OPERATION_FAILED)?,
        };
        Ok(Self { score, exclusive })
    }
}

/// 按分数过滤的闭区间。用 ( 标记开端点。
#[derive(Clone, Copy, Debug)]
pub struct ScoreRange {
    lower: Bound,
    upper: Bound,
}

impl ScoreRange {
    #[cfg(feature = "redis")]
    pub(crate) fn redis(self) -> [String; 2] {
        [self.lower, self.upper]
            .map(|bound| format!("{}{}", if bound.exclusive { "(" } else { "" }, bound.score))
    }

    /// 解析 Redis 分数边界，如 (1 和 +inf。
    pub fn new(min: &str, max: &str) -> HaiResult<Self> {
        Ok(Self {
            lower: Bound::parse(min)?,
            upper: Bound::parse(max)?,
        })
    }
    fn contains(&self, n: f64) -> bool {
        (n > self.lower.score || !self.lower.exclusive && n == self.lower.score)
            && (n < self.upper.score || !self.upper.exclusive && n == self.upper.score)
    }
}

type Scores = BTreeMap<String, f64>;

/// 有序集合操作。
pub struct ZSet;

fn sorted(map: &Scores, reverse: bool) -> Vec<(&String, f64)> {
    let mut members: Vec<_> = map.iter().map(|(k, v)| (k, *v)).collect();
    members.sort_unstable_by(|(a, x), (b, y)| {
        x.partial_cmp(y)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.cmp(b))
    });
    if reverse {
        members.reverse();
    }
    members
}

#[allow(non_snake_case)]
impl ZSet {
    fn access<T>(
        &self,
        key: &str,
        action: impl FnOnce(&mut Scores) -> HaiResult<T>,
    ) -> HaiResult<T> {
        cache.kv.access(|s, _| {
            s.collection(
                key,
                || Data::Sorted(Scores::new()),
                |data| match data {
                    Data::Sorted(scores) => action(scores),
                    _ => Err(Error::OPERATION_FAILED),
                },
            )
        })
    }

    /// 原子写入所有成员，返回新增数量。
    pub fn zadd(&self, key: &str, members: Vec<ZMember>) -> HaiResult<usize> {
        self.access(key, |map| {
            if members.iter().any(|m| m.score.is_nan()) {
                return Err(Error::OPERATION_FAILED);
            }
            let old = map.len();
            for item in members {
                map.insert(item.member, item.score);
            }
            Ok(map.len() - old)
        })
    }

    /// 删除成员。
    pub fn zrem(&self, key: &str, members: &[&str]) -> HaiResult<usize> {
        self.access(key, |map| {
            Ok(members.iter().filter(|m| map.remove(**m).is_some()).count())
        })
    }

    /// 读取成员分数。
    pub fn zscore(&self, key: &str, member: &str) -> HaiResult<Option<f64>> {
        self.access(key, |map| Ok(map.get(member).copied()))
    }

    fn rank(&self, key: &str, member: &str, reverse: bool) -> HaiResult<Option<usize>> {
        self.access(key, |map| {
            Ok(sorted(map, reverse)
                .iter()
                .position(|(name, _)| *name == member))
        })
    }

    /// 升序下标。
    pub fn zrank(&self, key: &str, member: &str) -> HaiResult<Option<usize>> {
        self.rank(key, member, false)
    }
    /// 降序下标。
    pub fn zrevrank(&self, key: &str, member: &str) -> HaiResult<Option<usize>> {
        self.rank(key, member, true)
    }

    fn ranked(&self, key: &str, start: i64, stop: i64, reverse: bool) -> HaiResult<Vec<ZMember>> {
        self.access(key, |map| {
            let positions = range(map.len(), start, stop)?;
            Ok(sorted(map, reverse)[positions]
                .iter()
                .map(|(k, v)| ZMember {
                    member: (*k).clone(),
                    score: *v,
                })
                .collect())
        })
    }

    /// 按升序下标读取，原生返回带分数的成员。
    pub fn zrange(&self, key: &str, start: i64, stop: i64) -> HaiResult<Vec<ZMember>> {
        self.ranked(key, start, stop, false)
    }
    /// 按降序下标读取。
    pub fn zrevrange(&self, key: &str, start: i64, stop: i64) -> HaiResult<Vec<ZMember>> {
        self.ranked(key, start, stop, true)
    }
    /// 先按分数筛选，再应用偏移和数量。负 count 表示全部剩余项。
    pub fn zrangeByScore(
        &self,
        key: &str,
        bounds: ScoreRange,
        offset: i64,
        count: i64,
    ) -> HaiResult<Vec<ZMember>> {
        self.access(key, |map| {
            safe_integer(offset)?;
            safe_integer(count)?;
            if offset < 0 || count == 0 {
                return Ok(Vec::new());
            }
            let limit = usize::try_from(count).unwrap_or(usize::MAX);
            Ok(sorted(map, false)
                .into_iter()
                .filter(|(_, score)| bounds.contains(*score))
                .skip(usize::try_from(offset).unwrap_or(usize::MAX))
                .take(limit)
                .map(|(k, score)| ZMember {
                    member: k.clone(),
                    score,
                })
                .collect())
        })
    }

    /// 返回成员数量。
    pub fn zcard(&self, key: &str) -> HaiResult<usize> {
        self.access(key, |map| Ok(map.len()))
    }
    /// 返回分数区间内的成员数量。
    pub fn zcount(&self, key: &str, bounds: ScoreRange) -> HaiResult<usize> {
        self.access(key, |map| {
            Ok(map.values().filter(|s| bounds.contains(**s)).count())
        })
    }
    /// 增量和结果均不得是 NaN。
    pub fn zincrBy(&self, key: &str, by: f64, member: &str) -> HaiResult<f64> {
        self.access(key, |map| {
            let next = map.get(member).copied().unwrap_or(0.0) + by;
            if next.is_nan() {
                return Err(Error::OPERATION_FAILED);
            }
            map.insert(member.to_owned(), next);
            Ok(next)
        })
    }

    /// 删除下标范围内的成员。
    pub fn zremRangeByRank(&self, key: &str, start: i64, stop: i64) -> HaiResult<usize> {
        self.access(key, |map| {
            let positions = range(map.len(), start, stop)?;
            let keys: Vec<_> = sorted(map, false)[positions]
                .iter()
                .map(|(k, _)| (*k).clone())
                .collect();
            for k in &keys {
                map.remove(k);
            }
            Ok(keys.len())
        })
    }
    /// 删除分数区间内的成员。
    pub fn zremRangeByScore(&self, key: &str, bounds: ScoreRange) -> HaiResult<usize> {
        self.access(key, |map| {
            let old = map.len();
            map.retain(|_, v| !bounds.contains(*v));
            Ok(old - map.len())
        })
    }
}
