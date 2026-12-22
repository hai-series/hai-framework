//! 无状态集群游标，绑定主节点、槽位拓扑、键空间和匹配模式。
use crate::{HaiCacheError as Error, cluster_position, valid_cursor};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hai_core::HaiResult;
use serde_json::{Value, json};

/// 统一按 host:port 排序，保证不同进程中的节点序号一致。
pub fn master_order(nodes: &[String]) -> Vec<usize> {
    let mut order: Vec<_> = (0..nodes.len()).collect();
    order.sort_by(|a, b| nodes[*a].encode_utf16().cmp(nodes[*b].encode_utf16()));
    order
}
/// 只接受 c1 版本的有界游标。拓扑变化与非法输入分开返回。
pub fn cluster_cursor(cursor: &str, topology: &str, masters: usize) -> HaiResult<(usize, String)> {
    let invalid = Error::INVALID_SCAN;
    if cursor.len() > 1024 {
        return Err(invalid);
    }
    let (node, position, matches) = if cursor == "0" {
        (0, "0".to_owned(), true)
    } else {
        let bytes = URL_SAFE_NO_PAD
            .decode(cursor.strip_prefix("c1.").ok_or(invalid)?)
            .map_err(|_| invalid)?;
        let data: Value = serde_json::from_slice(&bytes).map_err(|_| invalid)?;
        let digest = data["topology"].as_str().ok_or(invalid)?;
        let position = data["position"].as_str().ok_or(invalid)?;
        let node = data["node"]
            .as_u64()
            .filter(|v| *v <= 9_007_199_254_740_991)
            .ok_or(invalid)?;
        if digest.len() != 64
            || !digest
                .bytes()
                .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
            || !valid_cursor(position.as_bytes())
        {
            return Err(invalid);
        }
        (
            usize::try_from(node).unwrap_or(usize::MAX),
            position.to_owned(),
            digest == topology,
        )
    };
    cluster_position(node, masters, matches, &position, false)?;
    Ok((node, position))
}
/// 跨节点时位置归零，全部完成后返回标准终止标志。
pub fn next_cursor(
    topology: &str,
    node: usize,
    masters: usize,
    position: &str,
) -> HaiResult<String> {
    let Some(node) = cluster_position(node, masters, true, position, true)? else {
        return Ok("0".into());
    };
    let data = json!({"topology":topology,"node":node,"position":position});
    Ok(format!("c1.{}", URL_SAFE_NO_PAD.encode(data.to_string())))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cursor_binds_to_topology() {
        let tag = "a".repeat(64);
        let cursor = next_cursor(&tag, 0, 2, "0").unwrap();
        assert_eq!(cluster_cursor(&cursor, &tag, 2).unwrap(), (1, "0".into()));
        assert_eq!(
            cluster_cursor(&cursor, &"b".repeat(64), 2),
            Err(Error::SCAN_TOPOLOGY_CHANGED)
        );
        assert_eq!(next_cursor(&tag, 1, 2, "0").unwrap(), "0");
        assert_eq!(cluster_cursor("c1.e30", &tag, 2), Err(Error::INVALID_SCAN));
        assert_eq!(master_order(&["b:2".into(), "a:1".into()]), vec![1, 0]);
    }
}
