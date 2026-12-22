use crate::{HaiCacheError as Error, Kv, options::MAX_SAFE};
use hai_core::HaiResult;

/// 扫描参数。默认每页 10 项，不筛选。
#[derive(Default)]
pub struct ScanOptions<'a> {
    /// 与 JS 的 match 对应，支持 * 和 ?。
    pub r#match: Option<&'a str>,
    /// 每次返回的最多键数。
    pub count: Option<usize>,
}

// 与 JS 非 Unicode 模式的点号匹配一致，按 UTF-16 码元处理，通配符不跨行。
fn matches(pattern: &[u16], key: &str) -> bool {
    const STAR: u16 = b'*' as u16;
    const ONE: u16 = b'?' as u16;
    let key: Vec<_> = key.encode_utf16().collect();
    let (mut p, mut k) = (0, 0);
    let mut retry = None;
    while k < key.len() {
        if pattern.get(p) == Some(&STAR) {
            p += 1;
            retry = Some((p, k));
        } else if pattern.get(p).is_some_and(|&ch| {
            if ch == ONE {
                !matches!(key[k], 10 | 13 | 0x2028 | 0x2029)
            } else {
                ch == key[k]
            }
        }) {
            k += 1;
            p += 1;
        } else if let Some((after_star, next)) = retry {
            if matches!(key[next], 10 | 13 | 0x2028 | 0x2029) {
                return false;
            }
            p = after_star;
            k = next + 1;
            retry = Some((p, k));
        } else {
            return false;
        }
    }
    pattern[p..].iter().all(|&ch| ch == STAR)
}

impl Kv {
    /// 返回所有匹配的键。先取快照，匹配时不占用写锁。
    pub fn keys(&self, pattern: &str) -> HaiResult<Vec<String>> {
        self.matching(Some(pattern))
    }

    fn matching(&self, pattern: Option<&str>) -> HaiResult<Vec<String>> {
        let mut keys =
            self.access(|store, _| Ok(store.values.keys().cloned().collect::<Vec<_>>()))?;
        if let Some(pattern) = pattern {
            let units = pattern.encode_utf16().collect::<Vec<_>>();
            keys.retain(|key| matches(&units, key));
        }
        keys.sort_unstable();
        Ok(keys)
    }

    /// 从 "0" 开始扫描，返回下一游标和本页。写入期间不保证快照一致性。
    pub fn scan(&self, cursor: &str, options: ScanOptions<'_>) -> HaiResult<(String, Vec<String>)> {
        let count = options.count.unwrap_or(10);
        if cursor.len() > 20
            || !cursor.bytes().all(|b| b.is_ascii_digit())
            || count == 0
            || count as u64 > MAX_SAFE as u64
        {
            return Err(Error::INVALID_SCAN);
        }
        let start = cursor.parse::<u64>().map_err(|_| Error::INVALID_SCAN)?;
        let keys = self.matching(options.r#match.filter(|p| !p.is_empty()))?;
        let start = start.min(keys.len() as u64) as usize;
        let end = start.saturating_add(count).min(keys.len());
        let next = if end == keys.len() {
            "0".to_owned()
        } else {
            end.to_string()
        };
        Ok((next, keys.into_iter().skip(start).take(count).collect()))
    }
}

/// 生成实际的 Redis MATCH 模式。前缀始终是字面量，只有调用者的 match 保留通配语义。
pub fn redis_pattern(prefix: &str, pattern: &str) -> String {
    let mut output = String::with_capacity(prefix.len() + pattern.len());
    for ch in prefix.chars() {
        if matches!(ch, '\\' | '*' | '?' | '[' | ']') {
            output.push('\\');
        }
        output.push(ch);
    }
    output.push_str(pattern);
    output
}

/// 只暴露当前键空间中的逻辑键。
pub fn redis_keys(prefix: &str, keys: &[&str]) -> Vec<String> {
    keys.iter()
        .filter_map(|key| key.strip_prefix(prefix).map(str::to_owned))
        .collect()
}

/// 验证当前集群位置，只有当前节点遍历结束后才移至下一主节点。
pub fn cluster_position(
    node: usize,
    masters: usize,
    topology_matches: bool,
    position: &str,
    advance: bool,
) -> HaiResult<Option<usize>> {
    if node >= masters || !topology_matches {
        return Err(Error::SCAN_TOPOLOGY_CHANGED);
    }
    if !crate::valid_cursor(position.as_bytes()) {
        return Err(Error::INVALID_SCAN);
    }
    let index = node + usize::from(advance && position == "0");
    Ok((index < masters).then_some(index))
}
