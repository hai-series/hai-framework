//! 日历运算按本地时区，无法表示的日期返回 None。
use crate::Time;
use chrono::{DateTime, Days, Duration, Local, NaiveDate, NaiveDateTime, TimeZone};

impl Time {
    /// Unix 毫秒时间戳。
    pub fn now(&self) -> i64 {
        Local::now().timestamp_millis()
    }
    /// Unix 秒时间戳。
    pub fn nowSeconds(&self) -> i64 {
        Local::now().timestamp()
    }
    /// 解析带时区的 ISO 8601、本地日期时间或仅日期的 UTC 零点。
    pub fn parseDate(&self, v: &str) -> Option<DateTime<Local>> {
        if let Ok(date) = DateTime::parse_from_rfc3339(v) {
            return Some(date.into());
        }
        if let Ok(date) = NaiveDate::parse_from_str(v, "%Y-%m-%d") {
            return Some(date.and_hms_opt(0, 0, 0)?.and_utc().into());
        }
        let date = NaiveDateTime::parse_from_str(v, "%Y-%m-%d %H:%M:%S%.f")
            .or_else(|_| NaiveDateTime::parse_from_str(v, "%Y-%m-%dT%H:%M:%S%.f"))
            .ok()?;
        Local.from_local_datetime(&date).earliest()
    }
    /// 是否可解析。
    pub fn isValidDate(&self, v: &str) -> bool {
        self.parseDate(v).is_some()
    }
    /// 按日历天加减。
    pub fn addDays(&self, d: DateTime<Local>, days: i64) -> Option<DateTime<Local>> {
        let count = Days::new(days.unsigned_abs());
        if days >= 0 {
            d.checked_add_days(count)
        } else {
            d.checked_sub_days(count)
        }
    }
    /// 加减小时。
    pub fn addHours(&self, d: DateTime<Local>, n: i64) -> Option<DateTime<Local>> {
        d.checked_add_signed(Duration::try_hours(n)?)
    }
    /// 本地日的起点。
    pub fn startOfDay(&self, d: DateTime<Local>) -> Option<DateTime<Local>> {
        Local
            .from_local_datetime(&d.date_naive().and_hms_opt(0, 0, 0)?)
            .earliest()
    }
    /// 本地日的最后一毫秒。
    pub fn endOfDay(&self, d: DateTime<Local>) -> Option<DateTime<Local>> {
        Local
            .from_local_datetime(&d.date_naive().and_hms_milli_opt(23, 59, 59, 999)?)
            .latest()
    }
}
