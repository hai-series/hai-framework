//! 集群按主节点依次执行 SCAN，续扫前重新核对槽分配。
use super::{Driver, Error, HaiResult, State, cmd};
use redis::{
    Value,
    cluster_routing::{RoutingInfo, SingleNodeRoutingInfo as Route},
    from_redis_value,
};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

type Node = (String, u16);
struct Topology {
    nodes: Vec<Node>,
    digest: String,
}
impl Topology {
    fn from_slots(raw: Value, prefix: &str, pattern: &str) -> HaiResult<Self> {
        let invalid = Error::SCAN_TOPOLOGY_CHANGED;
        let Value::Array(rows) = raw else {
            return Err(invalid);
        };
        let mut addresses = BTreeMap::new();
        let mut slots = vec![None; 16384];
        for row in rows {
            let Value::Array(values) = row else {
                return Err(invalid);
            };
            let [Value::Int(start), Value::Int(end), Value::Array(master), ..] = values.as_slice()
            else {
                return Err(invalid);
            };
            let [host, port, ..] = master.as_slice() else {
                return Err(invalid);
            };
            let host: String = from_redis_value(host.clone()).map_err(|_| invalid)?;
            let port: u16 = from_redis_value(port.clone()).map_err(|_| invalid)?;
            if host.is_empty() || *start < 0 || end < start || *end >= 16384 {
                return Err(invalid);
            }
            let name = format!("{host}:{port}");
            addresses.insert(name.clone(), (host, port));
            for slot in &mut slots[*start as usize..=*end as usize] {
                if slot.is_some() {
                    return Err(invalid);
                }
                *slot = Some(name.clone());
            }
        }
        let keys: Vec<_> = addresses.keys().cloned().collect();
        let nodes: Vec<_> = crate::master_order(&keys)
            .into_iter()
            .map(|index| addresses[&keys[index]].clone())
            .collect();
        let material =
            serde_json::json!({"nodes":nodes,"slots":slots,"prefix":prefix,"match":pattern});
        let digest = format!("{:x}", Sha256::digest(material.to_string().as_bytes()));
        Ok(Self { nodes, digest })
    }
}

impl State {
    pub(super) fn cluster_scan(
        &self,
        cursor: &str,
        pattern: &str,
        count: usize,
    ) -> HaiResult<(String, Vec<String>)> {
        let mut slot = self.db.lock().map_err(|_| Error::CONNECTION_FAILED)?;
        let Some(Driver::Cluster(db)) = slot.as_mut() else {
            return Err(Error::NOT_INITIALIZED);
        };
        let prefix = &self.config.keyPrefix;
        let slots = db
            .route_command(
                cmd("CLUSTER").arg("SLOTS"),
                RoutingInfo::SingleNode(Route::RandomPrimary),
            )
            .map_err(|_| Error::OPERATION_FAILED)?;
        let topology = Topology::from_slots(slots, prefix, pattern)?;
        let masters = topology.nodes.len();
        let (node, position) = crate::cluster_cursor(cursor, &topology.digest, masters)?;
        let (host, port) = topology.nodes[node].clone();
        let result = db
            .route_command(
                cmd("SCAN")
                    .arg(position)
                    .arg("MATCH")
                    .arg(crate::redis_pattern(prefix, pattern))
                    .arg("COUNT")
                    .arg(count),
                RoutingInfo::SingleNode(Route::ByAddress { host, port }),
            )
            .map_err(|_| Error::OPERATION_FAILED)?;
        let (next, keys): (String, Vec<String>) =
            from_redis_value(result).map_err(|_| Error::OPERATION_FAILED)?;
        let cursor = crate::next_cursor(&topology.digest, node, masters, &next)?;
        Ok((
            cursor,
            crate::redis_keys(prefix, &keys.iter().map(String::as_str).collect::<Vec<_>>()),
        ))
    }
}
