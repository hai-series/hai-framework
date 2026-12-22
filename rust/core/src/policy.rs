//! 可同时用于浏览器、Node 和原生调用方的错误、语言及工作队列策略。
#![allow(non_snake_case)]

/// 公开错误的字段与诊断规则。
pub struct ErrorOps;
/// 应用语言。
pub struct I18n;
/// 工作线程工具。
pub struct Worker;

impl ErrorOps {
    /// 追踪号仅允许可见的 ASCII 标识符，禁止换行符进入日志。
    pub fn validTrace(&self, id: &str) -> bool {
        (1..=128).contains(&id.len())
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b':' | b'-'))
    }
    /// HTTP 状态不合法时按照内部错误处理。
    pub fn publicStatus(&self, status: f64) -> u16 {
        if status.fract() == 0. && (400.0..=599.0).contains(&status) {
            status as u16
        } else {
            500
        }
    }
    /// 公开响应只允许参数错误携带校验详情。
    pub fn validation(&self, status: u16) -> bool {
        matches!(status, 400 | 422)
    }
    /// 重复格式化不会附加第二个追踪号。
    pub fn formatMessage(&self, message: &str, id: &str) -> String {
        if self.validTrace(id) {
            let suffix = format!("(traceId: {id})");
            if !message.ends_with(&suffix) {
                return format!("{message} {suffix}");
            }
        }
        message.to_owned()
    }
    /// 错误码包含系统名与模块名。
    pub fn code(&self, system: &str, module: &str, number: &str) -> String {
        format!("{system}:{module}:{number}")
    }
}

impl I18n {
    /// 简写扩展为标准语言代码。保留应用自定义语言。
    pub fn normalizeLocale<'a>(&self, locale: &'a str) -> &'a str {
        match locale {
            "zh" => "zh-CN",
            "ja" => "ja-JP",
            "en" => "en-US",
            _ => locale,
        }
    }
    /// 当前字典只包含三种语言。
    pub fn supported(&self, locale: &str) -> &'static str {
        match self.normalizeLocale(locale) {
            "ja-JP" => "ja-JP",
            "en-US" => "en-US",
            _ => "zh-CN",
        }
    }
}

impl Worker {
    /// 并发、等待队列及可选闲置时长沿用 Node 安全整数边界。
    pub fn validOptions(&self, workers: f64, queued: f64, idle: Option<f64>) -> bool {
        crate::Async.workerCount(0, workers).is_some()
            && queued.fract() == 0.
            && (0.0..=9_007_199_254_740_991.).contains(&queued)
            && idle.is_none_or(|v| v.fract() == 0. && (1.0..=2147483647.).contains(&v))
    }
    /// 空闲线程优先于队列上限，零容量队列仍可立即执行任务。
    pub fn accepts(&self, busy: u64, max: u64, queued: u64, limit: u64) -> bool {
        busy < max || queued < limit
    }
}
