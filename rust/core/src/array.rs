//! 集合运算始终保留左侧输入的顺序。Node 桥使用临时编号表示对象身份。
#![allow(non_snake_case)]
use std::{
    collections::{HashMap, HashSet},
    hash::Hash,
};

/// 无状态数组操作。
pub struct ArrayOps;
impl ArrayOps {
    /// 宿主按首次出现顺序分配连续编号。在输入内写回首次出现的位置，无须额外位图。
    pub fn uniquePositions(&self, ids: &mut [u32]) -> Option<usize> {
        let mut count = 0;
        for i in 0..ids.len() {
            match (ids[i] as usize).cmp(&count) {
                std::cmp::Ordering::Greater => return None,
                std::cmp::Ordering::Equal => {
                    ids[count] = i as u32;
                    count += 1;
                }
                std::cmp::Ordering::Less => {}
            }
        }
        Some(count)
    }

    /// 保留首次出现的成员。
    pub fn unique<T: Eq + Hash + Clone>(&self, items: &[T]) -> Vec<T> {
        let mut seen = HashSet::with_capacity(items.len());
        items.iter().filter(|x| seen.insert(*x)).cloned().collect()
    }
    /// 分组顺序取决于键首次出现的顺序。
    pub fn groupBy<T: Clone, K: Hash + Eq + Clone>(
        &self,
        items: &[T],
        key: impl Fn(&T) -> K,
    ) -> Vec<(K, Vec<T>)> {
        let mut slots = HashMap::new();
        let mut groups = Vec::new();
        for item in items {
            let name = key(item);
            let index = *slots.entry(name.clone()).or_insert_with(|| {
                groups.push((name, Vec::new()));
                groups.len() - 1
            });
            groups[index].1.push(item.clone());
        }
        groups
    }
    /// 校验宿主数字后直接计算分块数，避免复制源数组。
    pub fn chunkCount(&self, len: usize, size: f64) -> usize {
        if size.fract() != 0. || !(1.0..=9007199254740991.0).contains(&size) {
            return 0;
        }
        len.div_ceil(size as usize)
    }
    /// 由宿主按对象身份分配稠密编号，返回左侧原始位置。保留 -0 等同键不同值。
    pub fn selectIndices(
        &self,
        left: &[u32],
        right: &[u32],
        intersection: Option<bool>,
    ) -> Option<Vec<u32>> {
        let mut present = vec![false; left.len().checked_add(right.len())?];
        for index in right {
            *present.get_mut(*index as usize)? = true;
        }
        let mut result = Vec::with_capacity(left.len());
        for (position, &index) in left.iter().enumerate() {
            let found = present.get_mut(index as usize)?;
            if *found == intersection.unwrap_or(false) {
                result.push(position as u32);
            }
            if intersection.is_none() {
                *found = true;
            }
        }
        Some(result)
    }
    /// 非正块大小对应空结果。
    pub fn chunk<'a, T>(&self, items: &'a [T], size: usize) -> Vec<&'a [T]> {
        if size == 0 {
            return vec![];
        }
        items.chunks(size).collect()
    }
    /// 首项。
    pub fn first<'a, T>(&self, items: &'a [T]) -> Option<&'a T> {
        items.first()
    }
    /// 末项。
    pub fn last<'a, T>(&self, items: &'a [T]) -> Option<&'a T> {
        items.last()
    }
    /// 展开一层。
    pub fn flatten<T: Clone>(&self, items: &[Vec<T>]) -> Vec<T> {
        items.concat()
    }
    /// 去除空值，保留 false 和 0。
    pub fn compact<T: Clone>(&self, items: &[Option<T>]) -> Vec<T> {
        items.iter().flatten().cloned().collect()
    }
    /// 不改变输入的随机排列。随机源由对应的宿主提供。
    pub fn shuffleWith<T: Clone>(&self, items: &[T], mut random: impl FnMut() -> u32) -> Vec<T> {
        let mut values = items.to_vec();
        for i in (1..values.len()).rev() {
            let j = ((u128::from(random()) * (i + 1) as u128) >> 32) as usize;
            values.swap(i, j);
        }
        values
    }
    /// 原生系统随机排列。
    #[cfg(not(target_arch = "wasm32"))]
    pub fn shuffle<T: Clone>(&self, items: &[T]) -> Vec<T> {
        self.shuffleWith(items, || {
            getrandom::u32().expect("OS random source unavailable")
        })
    }
    /// 交集，保留左侧的重复成员。
    pub fn intersection<T: Eq + Hash + Clone>(&self, left: &[T], right: &[T]) -> Vec<T> {
        let other: HashSet<_> = right.iter().collect();
        left.iter()
            .filter(|x| other.contains(*x))
            .cloned()
            .collect()
    }
    /// 差集，保留左侧的重复成员。
    pub fn difference<T: Eq + Hash + Clone>(&self, left: &[T], right: &[T]) -> Vec<T> {
        let other: HashSet<_> = right.iter().collect();
        left.iter()
            .filter(|x| !other.contains(*x))
            .cloned()
            .collect()
    }
}
