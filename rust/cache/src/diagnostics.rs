//! 只返回允许记录的 Redis 驱动元数据。错误正文、命令参数和连接地址不进入日志。

const NAMES: &[&str] = &[
    "Error",
    "TypeError",
    "RangeError",
    "ReplyError",
    "AbortError",
    "ParserError",
    "AggregateError",
    "ClusterAllFailedError",
    "MaxRetriesPerRequestError",
    "CacheSerializationError",
    "RedisScanError",
];

const CODES: &[&str] = &[
    "ASK",
    "BUSY",
    "CLUSTERDOWN",
    "CROSSSLOT",
    "ERR",
    "EXECABORT",
    "LOADING",
    "MASTERDOWN",
    "MISCONF",
    "MOVED",
    "NOAUTH",
    "NOPERM",
    "NOREPLICAS",
    "NOSCRIPT",
    "OOM",
    "READONLY",
    "TRYAGAIN",
    "WRONGPASS",
    "WRONGTYPE",
    "EAI_AGAIN",
    "ECONNREFUSED",
    "ECONNRESET",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "ENOTFOUND",
    "EPIPE",
    "ETIMEDOUT",
    "CERT_HAS_EXPIRED",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "ERR_TLS_CERT_ALTNAME_INVALID",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
];

/// 按来源选择白名单。消息只可提取第一个完整的单词。
pub enum RedisDiagnostic {
    /// 异常类名。
    Name,
    /// 驱动提供的独立错误码。
    Code,
    /// 驱动消息首段。
    Message,
    /// 请求或追踪编号。
    Trace,
}

impl RedisDiagnostic {
    /// 输出总是原文的 ASCII 前缀。拒绝未知标识与超长追踪编号。
    pub fn filter<'a>(&self, source: &'a str) -> Option<&'a str> {
        let value = match self {
            Self::Message => source
                .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
                .next()?,
            _ => source,
        };
        let accepted = match self {
            Self::Name => NAMES.contains(&value),
            Self::Code | Self::Message => CODES.contains(&value),
            Self::Trace => {
                (1..=128).contains(&value.len())
                    && value.bytes().all(|b| {
                        b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b':')
                    })
            }
        };
        accepted.then_some(value)
    }
}

#[cfg(test)]
mod tests {
    use super::RedisDiagnostic::*;

    #[test]
    fn diagnostics_reject_unknown_codes_and_private_context() {
        assert_eq!(Name.filter("ReplyError"), Some("ReplyError"));
        assert_eq!(Name.filter("ReplyError.user"), None);
        assert_eq!(Code.filter("CROSSSLOT detail"), None);
        assert_eq!(Message.filter("CROSSSLOT detail"), Some("CROSSSLOT"));
        assert_eq!(Message.filter("CROSSSLOTuser"), None);
        assert_eq!(Trace.filter("a-1.b:c_d"), Some("a-1.b:c_d"));
        assert_eq!(Trace.filter("user@example.com"), None);
        assert_eq!(Trace.filter(&"a".repeat(129)), None);
    }
}
