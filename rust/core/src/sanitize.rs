//! 结构化字段匹配。值、对象描述符和用户提供的匹配回调都留在宿主。
#![allow(non_snake_case)]

/// 凭据字段与对象键处理。
pub struct Sanitize;

fn suffix(key: &str, tail: &str) -> bool {
    key.strip_suffix(tail)
        .is_some_and(|prefix| prefix.is_empty() || prefix.ends_with('_'))
}

impl Sanitize {
    /// camelCase、空白、横线、连续下划线采用与应用一致的分词方式。
    pub fn normalizeKey(&self, key: &str) -> String {
        let mut result = String::with_capacity(key.len());
        let mut previous_lower = false;
        for c in key.chars() {
            if previous_lower && c.is_ascii_uppercase() {
                result.push('_');
            }
            if c == '-' || c == '_' || c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}') {
                if !result.ends_with('_') {
                    result.push('_');
                }
            } else {
                result.push(c);
            }
            previous_lower = c.is_ascii_lowercase() || c.is_ascii_digit();
        }
        result.to_lowercase()
    }

    /// 判断未标准化的字段名。
    pub fn isSensitiveKey(&self, key: &str) -> bool {
        self.matchesNormalized(&self.normalizeKey(key))
    }

    /// 默认匹配规则。外部可见的 RegExp 由 JS 桥提供，同步测试覆盖两者等价性。
    pub fn matchesNormalized(&self, key: &str) -> bool {
        if key == "apikey"
            || [
                "pass",
                "passwd",
                "passcode",
                "password",
                "password_hash",
                "secret",
                "secret_key",
                "authorization",
                "cookie",
                "otp",
                "captcha",
                "reauthentication",
                "ticket",
                "session",
                "sessionid",
                "session_id",
                "token",
                "private_key",
                "access_key",
                "access_key_id",
                "access_key_secret",
            ]
            .iter()
            .any(|tail| suffix(key, tail))
        {
            return true;
        }
        if let Some(prefix) = key.strip_suffix("_code") {
            return [
                "otp",
                "totp",
                "verification",
                "verify",
                "captcha",
                "sms",
                "email",
                "auth",
                "one_time",
                "two_factor",
            ]
            .iter()
            .any(|name| suffix(prefix, name));
        }
        if let Some(prefix) = key.strip_suffix("_key") {
            for part in prefix.rsplit('_') {
                if part == "api" {
                    return true;
                }
                if part.is_empty() || !part.bytes().all(|b| b.is_ascii_alphanumeric()) {
                    break;
                }
            }
        }
        if let Some(tail) = key
            .strip_prefix("x_amz")
            .or_else(|| key.strip_prefix("xamz"))
        {
            return matches!(
                tail.strip_prefix('_').unwrap_or(tail),
                "signature" | "credential" | "security_token" | "securitytoken"
            );
        }
        false
    }

    /// 含独立 URL、URI 或 endpoint 分段的字段使用 URL 解析器脱敏。
    pub fn isUrlKey(&self, normalized: &str) -> bool {
        normalized
            .split('_')
            .any(|part| matches!(part, "url" | "uri" | "endpoint"))
    }

    /// 递归复制数据时禁止原型键，日志还需避免触发自定义序列化。
    pub fn protectedKey(&self, key: &str, log: bool) -> bool {
        matches!(key, "__proto__" | "constructor" | "prototype") || (log && key == "toJSON")
    }
}

/// 共享日志级别顺序。
pub const LEVELS: [&str; 7] = ["trace", "debug", "info", "warn", "error", "fatal", "silent"];

impl Sanitize {
    /// 指定字段路径按点号、方括号或引号分隔。星号代表当前对象的全部字段。
    pub fn redactPath<'a>(&self, path: &'a str) -> Vec<&'a str> {
        let mut segments = Vec::new();
        for part in path
            .split(['.', '[', ']', '"', '\''])
            .filter(|s| !s.is_empty())
        {
            if !self.protectedKey(part, false) {
                segments.push(part)
            } else {
                return Vec::new();
            }
        }
        segments
    }
    /// 日志级别的顺序。未知值不得被解释为有效级别。
    pub fn logLevel(&self, level: &str) -> Option<usize> {
        LEVELS.iter().position(|v| *v == level)
    }
    /// 仅在缺少可选格式化器时允许使用标准日志输出。
    pub fn prettyUnavailable(&self, message: &str) -> bool {
        let msg = message.to_ascii_lowercase();
        msg.contains("pino-pretty")
            && [
                "cannot find module",
                "unable to determine transport target",
                "cannot load",
                "not found",
            ]
            .iter()
            .any(|part| msg.contains(part))
    }
    /// 限制嵌套 JSON、字符串输入及结构化错误诊断的处理深度。
    pub fn logLimit(&self, kind: u8) -> usize {
        match kind {
            0 => 32,
            1 => 65536,
            2 => 4,
            _ => 0,
        }
    }
}

impl Sanitize {
    /// 按 UTF-16 长度降序替换，忽略空串。等长时保留输入顺序。
    pub fn secretOrder(&self, lengths: &[u32]) -> Vec<u32> {
        let mut positions: Vec<_> = (0..lengths.len() as u32)
            .filter(|&i| lengths[i as usize] != 0)
            .collect();
        positions.sort_unstable_by_key(|&i| (std::cmp::Reverse(lengths[i as usize]), i));
        positions
    }

    /// 已覆盖的凭据可能被正则截断在右方括号之前，不能再次改写。
    pub fn maskedCredential(&self, text: &str) -> bool {
        text.contains("[REDACTED")
    }

    /// JSON 解码前检查容器深度。只扫描结构字符，转义引号和字符串内的括号不计入层数。
    /// 语法检查由各平台的 JSON 解析器完成，不复制用户对象。
    pub fn logJson(&self, input: &[u16], strings: usize) -> bool {
        if strings >= self.logLimit(2) || input.len() > self.logLimit(1) {
            return false;
        }
        let input = crate::string::trim(input);
        if !matches!(input, [123, .., 125] | [91, .., 93]) {
            return false;
        }
        let mut depth = 0usize;
        let mut quoted = false;
        let mut escaped = false;
        for &unit in input {
            match unit {
                _ if escaped => escaped = false,
                92 if quoted => escaped = true,
                34 => quoted = !quoted,
                _ if quoted => (),
                123 | 91 => {
                    depth += 1;
                    if depth > self.logLimit(0) {
                        return false;
                    }
                }
                125 | 93 if depth == 0 => return false,
                125 | 93 => depth -= 1,
                _ => (),
            }
        }
        depth == 0 && !quoted
    }
}
