//! 原生日志输出。观察者收到的是已脱敏快照，且回调不会占用注册表的锁。
use crate::{core, sanitize::LEVELS};
use serde_json::{Value, json};
use std::sync::atomic::{AtomicU8, Ordering};
use std::{
    io::Write,
    sync::{Arc, Mutex},
};

type Observer = Arc<dyn Fn(&Value) + Send + Sync>;
static OBSERVERS: Mutex<Vec<Observer>> = Mutex::new(Vec::new());
static LEVEL: AtomicU8 = AtomicU8::new(2);
#[derive(Default, Clone)]
struct Settings {
    context: Value,
    redact: Vec<String>,
}
static SETTINGS: std::sync::LazyLock<Mutex<Settings>> = std::sync::LazyLock::new(Mutex::default);

fn redact(value: &mut Value, keys: &[&str]) {
    let Some((key, rest)) = keys.split_first() else {
        *value = "[REDACTED]".into();
        return;
    };
    if *key == "*" {
        match value {
            Value::Array(v) => v.iter_mut().for_each(|item| redact(item, rest)),
            Value::Object(v) => v.values_mut().for_each(|item| redact(item, rest)),
            _ => {}
        }
    } else if let Some(v) = match value {
        Value::Array(v) => key.parse::<usize>().ok().and_then(|i| v.get_mut(i)),
        Value::Object(v) => v.get_mut(*key),
        _ => None,
    } {
        redact(v, rest)
    }
}

/// 创建子日志时只保存该实例附加的字段。
pub struct Logger(pub(crate) Value);
macro_rules! log_methods{
    ($($name:ident),*)=>{$(
        #[doc=concat!("按 ",stringify!($name)," 级别写入结构化日志。")]
        pub fn $name(&self,message:&str,context:&Value){self.write(stringify!($name),message,context)}
    )*}
}
impl Logger {
    log_methods!(trace, debug, info, warn, error, fatal);
    /// 返回继承固定字段的子日志器。
    pub fn child(&self, context: &Value) -> Logger {
        Logger(core.object.deepMerge(&[self.0.clone(), context.clone()]))
    }
    /// 从独立上下文创建日志器。
    pub fn create(&self, context: &Value) -> Logger {
        Logger(context.clone())
    }
    /// 更改默认级别、附加字段和脱敏路径。
    pub fn configure(&self, options: &Value) {
        if let Some(v) = options["level"].as_str() {
            self.setLevel(v);
        }
        let mut settings = SETTINGS.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(context) = options.get("context") {
            settings.context = core
                .object
                .deepMerge(&[settings.context.clone(), context.clone()]);
        }
        if let Some(paths) = options["redact"].as_array() {
            settings.redact = paths
                .iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect();
        }
    }
    /// 未知级别返回 false。
    pub fn setLevel(&self, level: &str) -> bool {
        if let Some(i) = core.sanitize.logLevel(level) {
            LEVEL.store(i as u8, Ordering::Relaxed);
            true
        } else {
            false
        }
    }
    /// 获取当前级别。
    pub fn getLevel(&self) -> &'static str {
        LEVELS[LEVEL.load(Ordering::Relaxed) as usize]
    }
    /// 订阅脱敏记录，返回取消函数。
    pub fn observe<F: Fn(&Value) + Send + Sync + 'static>(
        &self,
        observer: F,
    ) -> impl FnOnce() + use<F> {
        let cb: Observer = Arc::new(observer);
        OBSERVERS
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push(cb.clone());
        move || {
            OBSERVERS
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .retain(|v| !Arc::ptr_eq(v, &cb))
        }
    }
    fn write(&self, level: &str, message: &str, context: &Value) {
        if core.sanitize.logLevel(level).unwrap_or_default()
            < LEVEL.load(Ordering::Relaxed) as usize
        {
            return;
        }
        let request = core.context.get();
        let suppress = request["suppressLogObservers"] == true;
        let settings = SETTINGS.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let fields =
            core.object
                .deepMerge(&[settings.context, self.0.clone(), context.clone(), request]);
        let mut fields = core.sanitize.sanitizeLogContext(&fields);
        if fields["traceId"].is_null()
            && let Some(id) = fields.get("requestId")
        {
            fields["traceId"] = id.clone();
        }
        for path in &settings.redact {
            let parts = core.sanitize.redactPath(path);
            if !parts.is_empty() {
                redact(&mut fields, &parts);
            }
        }
        let data = json!({"timestamp":core.time.now(),"level":level,"message":core.sanitize.sanitizeText(message,&[]),"context":fields});
        let _ = writeln!(std::io::stderr().lock(), "{data}");
        if !suppress {
            let observers = OBSERVERS.lock().unwrap_or_else(|e| e.into_inner()).clone();
            core.context.run(&json!({"suppressLogObservers":true}), || {
                for observer in observers {
                    let _ =
                        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| observer(&data)));
                }
            });
        }
    }
}
