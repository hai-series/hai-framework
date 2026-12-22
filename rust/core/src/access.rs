//! 访问策略。先编译网段、路径和方法集合，请求期间只访问精确节点及其祖先。
#![allow(non_snake_case)]
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, net::IpAddr};

/// 访问控制和限流工厂。
pub struct Access;

#[derive(Clone, Copy)]
struct Network {
    prefix: u128,
    bits: u32,
}
fn address(value: &str) -> Option<IpAddr> {
    value.trim().parse::<IpAddr>().ok()
}
fn numeric(ip: IpAddr) -> u128 {
    u128::from(match ip {
        IpAddr::V4(ip) => ip.to_ipv6_mapped(),
        IpAddr::V6(ip) => ip,
    })
}
fn head(value: u128, bits: u32) -> u128 {
    value.checked_shr(128 - bits).unwrap_or_default()
}

impl Network {
    fn parse(raw: &str) -> Result<Self, &'static str> {
        let (host, width) = raw
            .split_once('/')
            .map_or((raw, None), |(h, w)| (h, Some(w)));
        let ip = host
            .parse::<IpAddr>()
            .map_err(|_| "Expected an IP address or CIDR")?;
        let extra = if ip.is_ipv4() { 96 } else { 0 };
        let bits = match width {
            None => 128,
            Some(value) => {
                value
                    .parse::<u32>()
                    .ok()
                    .filter(|n| value.bytes().all(|b| b.is_ascii_digit()) && *n <= 128 - extra)
                    .ok_or("Invalid CIDR prefix")?
                    + extra
            }
        };
        Ok(Self {
            prefix: head(numeric(ip), bits),
            bits,
        })
    }
    fn matches(&self, ip: IpAddr) -> bool {
        head(numeric(ip), self.bits) == self.prefix
    }
}

fn networks(values: &[String]) -> Result<Vec<Network>, &'static str> {
    values.iter().map(|s| Network::parse(s)).collect()
}

/// 可信代理列表。只从可信直连端开始向左读取。
pub struct ProxyList(Vec<Network>);

impl Access {
    /// 保留有效原文，IPv4 映射的点分地址使用 IPv4 表示。
    pub fn normalizeClientIp<'a>(&self, input: &'a str) -> Option<&'a str> {
        let raw = input.trim();
        address(raw)?;
        if raw
            .get(..7)
            .is_some_and(|p| p.eq_ignore_ascii_case("::ffff:"))
            && raw[7..].contains('.')
        {
            Some(&raw[7..])
        } else {
            Some(raw)
        }
    }
    /// 限流使用标准化地址，等价的 IPv6 或映射地址共享额度。
    pub fn clientKey(&self, input: &str) -> String {
        input
            .parse::<IpAddr>()
            .map_or_else(|_| "unknown".into(), |ip| ip.to_canonical().to_string())
    }
    /// 在创建解析器时一次性校验全部网段。
    pub fn createClientIpResolver(&self, entries: &[String]) -> Result<ProxyList, &'static str> {
        Ok(ProxyList(networks(entries)?))
    }
}

impl ProxyList {
    fn trusted(&self, value: &str) -> bool {
        address(value).is_some_and(|ip| self.0.iter().any(|net| net.matches(ip)))
    }
    /// 无有效来源、链过长或链中地址无效时返回 None。
    pub fn resolve<'a>(
        &self,
        remote: &'a str,
        forwarded: Option<&'a str>,
        real: Option<&'a str>,
    ) -> Option<&'a str> {
        let mut peer = Access.normalizeClientIp(remote)?;
        if !self.trusted(peer) {
            return Some(peer);
        }
        let Some(chain) = forwarded else {
            return Access.normalizeClientIp(real.unwrap_or(peer));
        };
        if chain.encode_utf16().count() > 2048 || chain.split(',').count() > 32 {
            return None;
        }
        for entry in chain.rsplit(',') {
            if !self.trusted(peer) {
                break;
            }
            peer = Access.normalizeClientIp(entry)?;
        }
        Some(peer)
    }
}

/// 宿主根据策略时区提供的星期和分钟。
#[derive(Deserialize, Debug)]
pub struct LocalMinute {
    /// 周一为 1。
    pub day: u8,
    /// 当地时刻 HH:mm。
    pub time: String,
}

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct Window {
    days: Vec<u8>,
    start: String,
    end: String,
}
impl Window {
    fn contains(&self, now: &LocalMinute) -> bool {
        if self.start < self.end {
            self.days.contains(&now.day) && self.start <= now.time && now.time < self.end
        } else {
            let prev = if now.day <= 1 { 7 } else { now.day - 1 };
            (self.days.contains(&now.day) && now.time >= self.start)
                || (self.days.contains(&prev) && now.time < self.end)
        }
    }
}

#[derive(Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
struct Rule {
    id: Option<String>,
    allowIps: Vec<String>,
    denyIps: Vec<String>,
    timezone: Option<String>,
    windows: Vec<Window>,
    paths: Vec<String>,
    methods: Vec<String>,
    encryption: Option<String>,
}

/// 请求策略，可从与 Node 一致的已验证配置反序列化。
#[derive(Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct RequestPolicy {
    global: Option<Rule>,
    rules: Vec<Rule>,
}

/// 命中拒绝条件时，保留规则编号和失败维度。
#[derive(Serialize, Debug, PartialEq)]
pub struct AccessDecision<'a> {
    /// 是否通过全部条件。
    pub allowed: bool,
    /// 失败维度。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<&'static str>,
    /// 触发拒绝的规则。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ruleId: Option<&'a str>,
}

fn method_bit(method: &str) -> u16 {
    match method {
        "GET" => 1,
        "HEAD" => 2,
        "POST" => 4,
        "PUT" => 8,
        "PATCH" => 16,
        "DELETE" => 32,
        "OPTIONS" => 64,
        "CONNECT" => 128,
        "TRACE" => 256,
        _ => 512,
    }
}

struct Condition {
    methods: u16,
    id: Option<String>,
    allow: Vec<Network>,
    deny: Vec<Network>,
    windows: Vec<Window>,
    zone: usize,
}

impl Condition {
    fn build(rule: Rule, clocks: &mut Vec<String>) -> Result<Self, &'static str> {
        let hhmm = |s: &str| {
            matches!(
                s.as_bytes(),
                [b'0'..=b'1', b'0'..=b'9', b':', b'0'..=b'5', b'0'..=b'9']
                    | [b'2', b'0'..=b'3', b':', b'0'..=b'5', b'0'..=b'9']
            )
        };
        if rule.allowIps.len() > 1000
            || rule.denyIps.len() > 1000
            || rule.methods.len() > 9
            || rule.windows.len() > 100
            || rule.windows.iter().any(|w| {
                !(1..=7).contains(&w.days.len())
                    || w.days.iter().any(|n| !(1..=7).contains(n))
                    || !hhmm(&w.start)
                    || !hhmm(&w.end)
                    || w.start == w.end
            })
        {
            return Err("Invalid request condition");
        }
        // Node 在配置入口用 Intl 检查时区，原生调用方即使没有窗口也需要同样的校验。
        #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
        if rule
            .timezone
            .as_ref()
            .is_some_and(|tz| tz.parse::<chrono_tz::Tz>().is_err())
        {
            return Err("Invalid IANA timezone");
        }
        let mut zone = 0;
        if !rule.windows.is_empty() {
            let name = rule.timezone.unwrap_or_else(|| "UTC".into());
            zone = clocks.iter().position(|s| s == &name).unwrap_or_else(|| {
                clocks.push(name);
                clocks.len() - 1
            });
        }
        let mut methods = if rule.methods.is_empty() { u16::MAX } else { 0 };
        for method in rule.methods {
            let bit = method_bit(&method);
            if bit == 512 {
                return Err("Invalid HTTP method");
            }
            methods |= bit;
        }
        Ok(Self {
            id: rule.id,
            methods,
            allow: networks(&rule.allowIps)?,
            deny: networks(&rule.denyIps)?,
            windows: rule.windows,
            zone,
        })
    }
    fn denied(&self, ip: Option<IpAddr>, times: &[LocalMinute]) -> Option<AccessDecision<'_>> {
        let deny = |reason| {
            Some(AccessDecision {
                allowed: false,
                reason: Some(reason),
                ruleId: self.id.as_deref(),
            })
        };
        if !self.allow.is_empty() || !self.deny.is_empty() {
            let Some(ip) = ip else {
                return deny("address");
            };
            if self.deny.iter().any(|net| net.matches(ip))
                || (!self.allow.is_empty() && !self.allow.iter().any(|net| net.matches(ip)))
            {
                return deny("address");
            }
        }
        if !self.windows.is_empty()
            && !times
                .get(self.zone)
                .is_some_and(|now| self.windows.iter().any(|w| w.contains(now)))
        {
            return deny("time");
        }
        None
    }
}

#[derive(Default)]
struct Node {
    children: BTreeMap<String, usize>,
    exact: Vec<usize>,
    prefix: Vec<usize>,
    exact_modes: [u16; 2],
    prefix_modes: [u16; 2],
    subtree_modes: [u16; 2],
}

/// 扁平索引避免长路径递归，编译成功后只读。
#[derive(Default)]
pub struct RequestCheck {
    nodes: Vec<Node>,
    rules: Vec<Condition>,
    global: Option<Condition>,
    /// 有时间窗口的时区。检查时按此顺序提供本地时间。
    pub timezones: Vec<String>,
    /// 是否至少有一条规则需要应用层加密。
    pub requiresEncryption: bool,
}

fn path(input: &str) -> Option<String> {
    if input.encode_utf16().count() > 8192 {
        return None;
    }
    let mut raw = input.bytes();
    let mut bytes = Vec::with_capacity(input.len());
    while let Some(b) = raw.next() {
        let ch = if b == b'%' {
            let hi = char::from(raw.next()?).to_digit(16)?;
            let lo = char::from(raw.next()?).to_digit(16)?;
            let decoded = (hi * 16 + lo) as u8;
            if decoded == b'/' {
                return None;
            }
            decoded
        } else {
            b
        };
        if matches!(ch, 0..=32 | 127 | b'\\' | b'%' | b'?' | b'#') {
            return None;
        }
        bytes.push(ch);
    }
    let value = String::from_utf8(bytes).ok()?;
    if !value.starts_with('/')
        || value.contains("//")
        || value.split('/').any(|s| matches!(s, "." | ".."))
    {
        return None;
    }
    Some(value)
}

impl Access {
    /// 建立精确路径与子路径索引，拒绝同一 HTTP 方法下的冲突设置。
    pub fn createRequestCheck(&self, policy: RequestPolicy) -> Result<RequestCheck, String> {
        if policy.rules.len() > 1000
            || policy.global.as_ref().is_some_and(|r| {
                r.id.is_some()
                    || !r.paths.is_empty()
                    || !r.methods.is_empty()
                    || r.encryption.is_some()
            })
        {
            return Err("Invalid request policy".into());
        }
        let mut names = std::collections::BTreeSet::new();
        for rule in &policy.rules {
            // WASM 只接收 RequestAccessPolicySchema 已校验的入参，原生可直接反序列化。
            #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
            if rule.id.is_none() || rule.paths.iter().any(String::is_empty) {
                return Err("Missing request rule id or path".into());
            }
            if rule.paths.len() > 100
                || rule.paths.iter().any(|p| {
                    p.encode_utf16().count() > 2048
                        || p.contains('%')
                        || p.strip_suffix("/**").unwrap_or(p).contains('*')
                })
            {
                return Err("Invalid request path".into());
            }
            if let Some(id) = &rule.id
                && (id.is_empty()
                    || id.len() > 64
                    || !id
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
                    || !names.insert(id.clone()))
            {
                return Err("Invalid request rule id".into());
            }
        }
        let mut result = RequestCheck::default();
        result.nodes.push(Node::default());
        result.global = policy
            .global
            .map(|rule| Condition::build(rule, &mut result.timezones))
            .transpose()?;
        for mut rule in policy.rules {
            let paths = std::mem::take(&mut rule.paths);
            if paths.is_empty() {
                return Err("Request access path is required".into());
            }
            let mode = match rule.encryption.as_deref() {
                Some("required") => Some(0),
                Some("disabled") => Some(1),
                Some(_) => return Err("Invalid request encryption mode".into()),
                None => None,
            };
            let compiled = Condition::build(rule, &mut result.timezones)?;
            let index = result.rules.len();
            let methods = compiled.methods;
            result.rules.push(compiled);
            for pattern in paths {
                let prefix = pattern.ends_with("/**");
                let base = pattern.strip_suffix("/**").unwrap_or(&pattern);
                let path =
                    path(if base.is_empty() { "/" } else { base }).ok_or("Invalid request path")?;
                let mut chain = vec![0usize];
                let mut node = 0;
                for part in path.split('/').filter(|p| !p.is_empty()) {
                    node = if let Some(child) = result.nodes[node].children.get(part) {
                        *child
                    } else {
                        let next = result.nodes.len();
                        result.nodes.push(Node::default());
                        result.nodes[node].children.insert(part.to_owned(), next);
                        next
                    };
                    chain.push(node);
                }
                if let Some(mode) = mode {
                    let opposite = 1 - mode;
                    let leaf = &result.nodes[node];
                    let overlap = if prefix {
                        leaf.subtree_modes[opposite]
                    } else {
                        leaf.exact_modes[opposite]
                    };
                    if overlap & methods != 0
                        || chain
                            .iter()
                            .any(|&n| result.nodes[n].prefix_modes[opposite] & methods != 0)
                    {
                        return Err(format!(
                            "Request access encryption conflicts at rule {}",
                            result.rules[index].id.as_deref().unwrap_or_default()
                        ));
                    }
                    result.requiresEncryption |= mode == 0;
                    for n in chain {
                        result.nodes[n].subtree_modes[mode] |= methods;
                    }
                    if prefix {
                        result.nodes[node].prefix_modes[mode] |= methods;
                    } else {
                        result.nodes[node].exact_modes[mode] |= methods;
                    }
                }
                let leaf = &mut result.nodes[node];
                if prefix {
                    leaf.prefix.push(index);
                } else {
                    leaf.exact.push(index);
                }
            }
        }
        Ok(result)
    }
}

impl RequestCheck {
    fn matching(&self, input: &str) -> Option<(Vec<&Node>, Option<&Node>)> {
        let path = path(input)?;
        let mut node = self.nodes.first()?;
        let mut chain = vec![node];
        for segment in path.split('/').filter(|s| !s.is_empty()) {
            let Some(&child) = node.children.get(segment) else {
                return Some((chain, None));
            };
            node = &self.nodes[child];
            chain.push(node);
        }
        Some((chain, Some(node)))
    }
    /// 先检查全局限制、再检查精确规则和祖先规则。任一拒绝即止。
    pub fn check(
        &self,
        pathname: &str,
        method: &str,
        ip: Option<&str>,
        times: &[LocalMinute],
    ) -> AccessDecision<'_> {
        let ip = ip.and_then(address);
        if let Some(denied) = self.global.as_ref().and_then(|rule| rule.denied(ip, times)) {
            return denied;
        }
        let Some((chain, leaf)) = self.matching(pathname) else {
            return AccessDecision {
                allowed: false,
                reason: Some("path"),
                ruleId: None,
            };
        };
        let bit = method_bit(method);
        for &index in leaf
            .into_iter()
            .flat_map(|n| &n.exact)
            .chain(chain.into_iter().flat_map(|n| &n.prefix))
        {
            let rule = &self.rules[index];
            if rule.methods & bit != 0
                && let Some(denied) = rule.denied(ip, times)
            {
                return denied;
            }
        }
        AccessDecision {
            allowed: true,
            reason: None,
            ruleId: None,
        }
    }
    /// 未配置时保留宿主默认传输方式。
    pub fn encryption(&self, pathname: &str, method: &str) -> Option<&'static str> {
        let (chain, leaf) = self.matching(pathname)?;
        let bit = method_bit(method);
        for modes in chain
            .iter()
            .map(|n| n.prefix_modes)
            .chain(leaf.map(|n| n.exact_modes))
        {
            if modes[0] & bit != 0 {
                return Some("required");
            }
            if modes[1] & bit != 0 {
                return Some("disabled");
            }
        }
        None
    }
}

impl Access {
    /// 策略文件最大字节数。
    pub fn policyFileLimit(&self) -> u64 {
        1024 * 1024
    }
}
