//! 线程局部的请求信息与语言。作用域退出或展开时都恢复上一层快照。
use crate::{I18n, core};
use serde_json::{Value, json};
use std::{
    cell::RefCell,
    sync::{LazyLock, RwLock},
};
thread_local! {
    static REQUEST:RefCell<Value>=RefCell::new(json!({}));
    static LANGUAGE:RefCell<Option<String>>=const{RefCell::new(None)};
}
static DEFAULT: RwLock<String> = RwLock::new(String::new());
static MESSAGES: LazyLock<Value> = LazyLock::new(|| {
    let read = |s: &str| serde_json::from_str::<Value>(s).expect("Invalid message catalog");
    json!({
        "zh-CN":read(include_str!("../../../../packages/core/messages/zh-CN.json")),
        "ja-JP":read(include_str!("../../../../packages/core/messages/ja-JP.json")),
        "en-US":read(include_str!("../../../../packages/core/messages/en-US.json"))
    })
});

/// 请求上下文。显式传入新线程，避免跨任务泄露。
pub struct Context;
impl Context {
    /// 读取当前请求快照。
    pub fn get(&self) -> Value {
        REQUEST.with_borrow(Clone::clone)
    }
    /// 仅继承允许传播的请求字段。
    pub fn run<T>(&self, value: &Value, operation: impl FnOnce() -> T) -> T {
        let mut next = self.get();
        for key in [
            "requestId",
            "traceId",
            "scopeId",
            "userId",
            "jobId",
            "suppressLogObservers",
        ] {
            if let Some(v) = value.get(key) {
                next[key] = v.clone()
            }
        }
        if value["traceId"].is_null()
            && let Some(id) = value.get("requestId")
        {
            next["traceId"] = id.clone()
        }
        struct Restore(Value);
        impl Drop for Restore {
            fn drop(&mut self) {
                REQUEST.set(self.0.take())
            }
        }
        let _restore = Restore(REQUEST.replace(next));
        operation()
    }
}

impl I18n {
    /// 优先使用请求内的语言。
    pub fn getGlobalLocale(&self) -> String {
        LANGUAGE.with_borrow(|v| v.clone()).unwrap_or_else(|| {
            let lang = DEFAULT.read().unwrap_or_else(|e| e.into_inner());
            if lang.is_empty() {
                "zh-CN".into()
            } else {
                lang.clone()
            }
        })
    }
    /// 作用域内设置只影响当前请求。
    pub fn setGlobalLocale(&self, locale: &str) {
        let lang = self.normalizeLocale(locale).to_owned();
        LANGUAGE.with_borrow_mut(|v| {
            if v.is_some() {
                *v = Some(lang)
            } else {
                *DEFAULT.write().unwrap_or_else(|e| e.into_inner()) = lang
            }
        })
    }
    /// 临时指定语言。
    pub fn runWithLocale<T>(&self, locale: &str, operation: impl FnOnce() -> T) -> T {
        struct Restore(Option<String>);
        impl Drop for Restore {
            fn drop(&mut self) {
                LANGUAGE.set(self.0.take())
            }
        }
        let _restore = Restore(LANGUAGE.replace(Some(self.normalizeLocale(locale).into())));
        operation()
    }
    /// 创建本地化消息读取器，保留未指定的占位符。
    pub fn createMessageGetter<'a>(
        &self,
        messages: &'a Value,
    ) -> impl Fn(&str, &Value, Option<&str>) -> String + 'a {
        move |key, params, locale| {
            let language = locale.map_or_else(|| core.i18n.getGlobalLocale(), str::to_string);
            let dictionary = messages
                .get(core.i18n.supported(&language))
                .unwrap_or(&messages["zh-CN"]);
            let Some(template) = dictionary
                .get(key)
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            else {
                return key.into();
            };
            static PLACEHOLDER: LazyLock<regex::Regex> = LazyLock::new(|| {
                regex::Regex::new(r"\{([a-zA-Z0-9_]+)\}").expect("Invalid message pattern")
            });
            PLACEHOLDER
                .replace_all(template, |m: &regex::Captures| match params.get(&m[1]) {
                    Some(Value::String(s)) => s.clone(),
                    Some(v) => v.to_string(),
                    None => m[0].to_string(),
                })
                .into_owned()
        }
    }
    /// 与 Node 共用中英日三套消息。
    pub fn coreM(&self, key: &str, params: &Value, locale: Option<&str>) -> String {
        self.createMessageGetter(&MESSAGES)(key, params, locale)
    }
}
