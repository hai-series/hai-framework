//! 原生文本和 JSON 脱敏。正则由构建脚本与 JS RegExp 共享，编译结果在进程内复用。
use crate::Sanitize;
use regex::{Captures, Regex, RegexBuilder};
use serde_json::Value;
use std::sync::LazyLock;
use url::{Url, form_urlencoded};

const MASK: &str = "[REDACTED]";
fn compile(pattern: &str) -> Regex {
    RegexBuilder::new(pattern.trim())
        .case_insensitive(true)
        .build()
        .expect("Invalid built-in redaction rule")
}
static CREDENTIAL: LazyLock<Regex> = LazyLock::new(|| compile(include_str!("../credential.regex")));
static URL: LazyLock<Regex> = LazyLock::new(|| compile(include_str!("../url.regex")));

impl Sanitize {
    /// 先匹配最长的明文秘密，再清理 URI 和凭据片段。
    pub fn sanitizeText(&self, text: &str, secretValues: &[&str]) -> String {
        let mut result = text.to_string();
        if !secretValues.is_empty() {
            let mut seen = std::collections::HashSet::new();
            let lengths: Vec<_> = secretValues
                .iter()
                .map(|key| {
                    if seen.insert(key) {
                        key.encode_utf16().count() as u32
                    } else {
                        0
                    }
                })
                .collect();
            for i in self.secretOrder(&lengths) {
                result = result.replace(secretValues[i as usize], MASK);
            }
        }
        let text = URL.replace_all(&result, |m: &Captures| self.sanitizeUrl(&m[0]));
        CREDENTIAL
            .replace_all(&text, |m: &Captures| {
                if self.maskedCredential(&m[0]) {
                    m[0].to_owned()
                } else {
                    MASK.to_owned()
                }
            })
            .into_owned()
    }

    /// 用户信息、查询参数及片段参数使用相同的敏感字段规则。
    pub fn sanitizeUrl(&self, text: &str) -> String {
        let Ok(mut url) = Url::parse(text) else {
            return "(invalid url)".into();
        };
        if !url.username().is_empty() {
            let _ = url.set_username(MASK);
        }
        if url.password().is_some_and(|p| !p.is_empty()) {
            let _ = url.set_password(Some(MASK));
        }
        let params = |s: &str| {
            let mut out = form_urlencoded::Serializer::new(String::new());
            for (k, v) in form_urlencoded::parse(s.as_bytes()) {
                out.append_pair(&k, if self.isSensitiveKey(&k) { MASK } else { &v });
            }
            out.finish()
        };
        if let Some(query) = url.query() {
            url.set_query(Some(&params(query)))
        }
        if let Some(hash) = url.fragment().filter(|s| s.contains('=')) {
            url.set_fragment(Some(&params(hash)))
        }
        url.as_str().replace("%5BREDACTED%5D", MASK)
    }
    fn visit(&self, value: &Value, key: Option<&str>, logs: bool, depth: u8, strings: u8) -> Value {
        if usize::from(depth) >= self.logLimit(0) {
            return "[MaxDepth]".into();
        }
        if let Some(key) = key {
            let normalized = self.normalizeKey(key);
            if let Some(text) = value.as_str()
                && self.isUrlKey(&normalized)
            {
                let url = self.sanitizeUrl(text);
                return Value::String(if logs {
                    self.sanitizeText(&url, &[])
                } else {
                    url
                });
            }
            if !value.is_object() && self.matchesNormalized(&normalized) {
                return MASK.into();
            }
        }
        match value {
            Value::Object(map) => Value::Object(
                map.iter()
                    .filter(|(k, _)| !self.protectedKey(k, true))
                    .map(|(k, v)| {
                        (
                            k.to_owned(),
                            self.visit(v, Some(k), logs, depth + 1, strings),
                        )
                    })
                    .collect(),
            ),
            Value::Array(items) => Value::Array(
                items
                    .iter()
                    .map(|v| self.visit(v, None, logs, depth + 1, strings))
                    .collect(),
            ),
            Value::String(v) if logs => {
                if v.len() <= 3 * self.logLimit(1)
                    && self.logJson(&v.encode_utf16().collect::<Vec<_>>(), usize::from(strings))
                    && let Ok(parsed) = serde_json::from_str::<Value>(v.trim())
                {
                    return self.visit(&parsed, None, true, depth + 1, strings + 1);
                }
                Value::String(self.sanitizeText(v, &[]))
            }
            _ => value.clone(),
        }
    }
    /// 单字段脱敏。
    pub fn sanitizeSensitiveValue(&self, value: &Value, key: &str) -> Value {
        self.visit(value, Some(key), false, 0, 0)
    }
    /// 复制并递归脱敏，移除危险属性。
    pub fn sanitizeSensitiveFields(&self, value: &Value) -> Value {
        self.visit(value, None, false, 0, 0)
    }
    /// 日志上下文额外识别嵌套 JSON 和文本凭据。
    pub fn sanitizeLogContext(&self, value: &Value) -> Value {
        self.visit(value, None, true, 0, 0)
    }
}
