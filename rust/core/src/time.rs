//! 日历和时区由宿主决定，格式与相对时间分段由两端复用。

/// 时间工具。
pub struct Time;

/// 本地化相对时间单位。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum TimeUnit {
    /// 刚刚。
    Now,
    /// 秒。
    Second,
    /// 分钟。
    Minute,
    /// 小时。
    Hour,
    /// 天。
    Day,
    /// 周。
    Week,
    /// 月。
    Month,
    /// 年。
    Year,
}

#[allow(non_snake_case)]
impl Time {
    /// 按当前时间与目标时间的毫秒差选择本地化消息和数值。
    pub fn timeAgo(&self, elapsed_ms: f64) -> (TimeUnit, f64) {
        use TimeUnit::*;
        let seconds = (elapsed_ms / 1000.).floor();
        for (until, unit, divisor) in [
            (5, Now, 1),
            (60, Second, 1),
            (3600, Minute, 60),
            (86400, Hour, 3600),
            (604800, Day, 86400),
            (2592000, Week, 604800),
            (31536000, Month, 2592000),
        ] {
            if seconds < until as f64 {
                return (unit, (seconds / divisor as f64).floor());
            }
        }
        (Year, (seconds / 31536000.).floor())
    }
    /// 按年、月、日、小时、分、秒替换格式中的所有占位符。
    pub fn formatDate(&self, parts: [i32; 6], format: &str) -> String {
        let mut result = format.to_owned();
        for (i, key) in ["YYYY", "MM", "DD", "HH", "mm", "ss"].iter().enumerate() {
            let part = match parts[i] {
                i32::MIN => "NaN".to_owned(),
                year if i == 0 => year.to_string(),
                n => format!("{n:02}"),
            };
            result = result.replace(key, &part);
        }
        result
    }
}
