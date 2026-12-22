//! 一次编译跨域策略，按请求计算响应头。请求体、响应体不进入策略。
#![allow(non_snake_case)]
use crate::{Access, http};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// 原生调用方提供经过 URL 解析器规范化的来源。
#[derive(Deserialize)]
#[serde(default)]
pub struct HttpCorsOptions {
    /// 显式来源列表，通配符不能与凭据或其他 Web 来源同时使用。
    pub origin: Vec<String>,
    /// 允许的原生 WebView 来源。
    pub nativeOrigins: Vec<String>,
    /// 路径范围，缺省匹配全部路径。
    pub paths: Option<Vec<String>>,
    /// 允许的 HTTP 方法。
    pub methods: Vec<String>,
    /// 允许的头名，缺省使用预检请求头。
    pub allowedHeaders: Option<Vec<String>>,
    /// 供浏览器读取的响应头。
    pub exposedHeaders: Vec<String>,
    /// 是否允许凭据。
    pub credentials: bool,
    /// 预检缓存秒数。
    pub maxAge: u64,
}

impl Default for HttpCorsOptions {
    fn default() -> Self {
        Self {
            origin: vec!["*".into()],
            nativeOrigins: vec![],
            paths: None,
            methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"]
                .map(String::from)
                .to_vec(),
            allowedHeaders: None,
            exposedHeaders: vec![],
            credentials: false,
            maxAge: 86400,
        }
    }
}

/// 供 Fetch 或其他 HTTP 宿主写回的响应头。
#[derive(Serialize)]
pub struct CorsDecision {
    /// 是否为真正的预检请求。
    pub preflight: bool,
    /// Vary 和允许返回的跨域头。
    pub headers: BTreeMap<&'static str, String>,
}

/// 已验证并预编译的跨域策略。
pub struct Cors {
    origins: BTreeSet<String>,
    paths: Option<Vec<String>>,
    wildcard: bool,
    credentials: bool,
    methods: String,
    allowed: Option<String>,
    exposed: String,
    max_age: String,
}

impl Access {
    /// 编译完整来源、路径和响应头。
    pub fn createCors(&self, config: HttpCorsOptions) -> Result<Cors, &'static str> {
        let wildcard = config.origin.iter().any(|s| s == "*");
        if wildcard && (config.credentials || config.origin.len() != 1) {
            return Err("Wildcard CORS cannot be combined with credentials or other origins");
        }
        if config.nativeOrigins.iter().any(|s| !http::origin(s)) {
            return Err("CORS requires complete native origins");
        }
        if !wildcard && config.origin.iter().any(|s| !http::origin(s)) {
            return Err("CORS requires complete, explicit origins");
        }
        if config.maxAge > (1 << 53) - 1 {
            return Err("CORS maxAge must be a non-negative integer");
        }
        if config
            .paths
            .iter()
            .flatten()
            .any(|s| s != "/" && !http::endpoint(s))
        {
            return Err("CORS paths must be complete absolute request paths");
        }
        if config
            .methods
            .iter()
            .chain(&config.exposedHeaders)
            .chain(config.allowedHeaders.iter().flatten())
            .any(|s| !http::token(s))
        {
            return Err("Invalid CORS header name or HTTP method");
        }
        let mut exposed = vec!["X-Request-Id".to_string(), "X-Trace-Id".to_string()];
        for item in config.exposedHeaders {
            if !exposed.contains(&item) {
                exposed.push(item);
            }
        }
        Ok(Cors {
            origins: config
                .origin
                .into_iter()
                .chain(config.nativeOrigins)
                .collect(),
            paths: config.paths,
            wildcard,
            credentials: config.credentials,
            methods: config.methods.join(", "),
            allowed: config
                .allowedHeaders
                .map(|items| items.join(", ").to_ascii_lowercase()),
            exposed: exposed.join(", "),
            max_age: config.maxAge.to_string(),
        })
    }
    /// 普通 OPTIONS 继续由路由处理。
    pub fn isCorsPreflight(&self, method: &str, origin: &str, requested_method: &str) -> bool {
        method == "OPTIONS" && !origin.is_empty() && !requested_method.is_empty()
    }
    /// Vary 去重保留插入顺序，保留现有通配值。
    pub fn mergeVary(&self, current: &str, additional: &str) -> String {
        if current.split(',').any(|v| v.trim() == "*") {
            return current.into();
        }
        let mut fields: Vec<&str> = Vec::new();
        for field in current
            .split(',')
            .chain(additional.split(','))
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if let Some(entry) = fields.iter_mut().find(|s| s.eq_ignore_ascii_case(field)) {
                *entry = field;
            } else {
                fields.push(field)
            }
        }
        fields.join(", ")
    }
}
impl Cors {
    /// 按路径段匹配，避免相似前缀之间串用策略。
    pub fn matchesPath(&self, path: &str) -> bool {
        self.paths.as_ref().is_none_or(|paths| {
            paths.iter().any(|p| {
                p == "/"
                    || path == p
                    || path
                        .strip_prefix(p)
                        .is_some_and(|rest| rest.starts_with('/'))
            })
        })
    }
    /// 计算给定请求的响应头。callback_allowed 是宿主动态检查已规范化来源的结果。
    pub fn check(
        &self,
        path: &str,
        method: &str,
        origin: &str,
        requested_method: &str,
        requested_headers: Option<&str>,
        callback_allowed: bool,
    ) -> Option<CorsDecision> {
        if !self.matchesPath(path) {
            return None;
        }
        let preflight = Access.isCorsPreflight(method, origin, requested_method);
        let mut vary = String::from("Origin");
        if method == "OPTIONS" {
            vary.push_str(", Access-Control-Request-Method");
        }
        if preflight && self.allowed.is_none() {
            vary.push_str(", Access-Control-Request-Headers");
        }
        let mut headers = BTreeMap::from([("Vary", vary)]);
        if !origin.is_empty()
            && (self.wildcard
                || self.origins.contains(origin)
                || (callback_allowed && http::origin(origin)))
        {
            headers.insert(
                "Access-Control-Allow-Origin",
                if self.wildcard { "*" } else { origin }.into(),
            );
            if self.credentials {
                headers.insert("Access-Control-Allow-Credentials", "true".into());
            }
            headers.insert("Access-Control-Expose-Headers", self.exposed.clone());
            if preflight {
                let accepted = self.allowed.as_deref().or(requested_headers).unwrap_or(
                    "Authorization, Content-Type, X-Requested-With, X-Hai-Reauthentication, X-Hai-Terminal",
                );
                if !accepted.is_empty() {
                    headers.insert("Access-Control-Allow-Headers", accepted.into());
                }
                headers.insert("Access-Control-Allow-Methods", self.methods.clone());
                headers.insert("Access-Control-Max-Age", self.max_age.clone());
            }
        }
        Some(CorsDecision { preflight, headers })
    }
}

impl Access {
    /// 策略负责的响应头，不继承调用方遗留的跨域授权。
    pub fn corsHeaders(&self) -> [&'static str; 6] {
        [
            "Access-Control-Allow-Origin",
            "Access-Control-Allow-Credentials",
            "Access-Control-Allow-Headers",
            "Access-Control-Allow-Methods",
            "Access-Control-Expose-Headers",
            "Access-Control-Max-Age",
        ]
    }
    /// 合并跨域响应，Vary 使用大小写不敏感的去重策略。
    pub fn applyCorsHeaders(
        &self,
        headers: &mut BTreeMap<String, String>,
        additional: &CorsDecision,
    ) {
        let protected = self.corsHeaders();
        headers.retain(|k, _| !protected.iter().any(|p| p.eq_ignore_ascii_case(k)));
        for (&k, v) in &additional.headers {
            if k.eq_ignore_ascii_case("vary") {
                let name = headers
                    .keys()
                    .find(|key| key.eq_ignore_ascii_case(k))
                    .cloned()
                    .unwrap_or_else(|| k.into());
                let merged = self.mergeVary(headers.get(&name).map_or("", String::as_str), v);
                headers.insert(name, merged);
            } else {
                headers.insert(k.into(), v.clone());
            }
        }
    }
}
