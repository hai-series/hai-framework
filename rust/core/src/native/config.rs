//! YAML 和配置缓存。外部校验器和回调从不在持锁期间执行。
use crate::{
    Config, Core, EnvironmentError, EnvironmentInput, HaiCommonError, HaiConfigError as Error,
    HaiResult, core,
};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, LazyLock, Mutex, MutexGuard},
    time::Duration,
};

/// 环境覆盖使用输入结构，校验回调负责默认值、转换及业务约束。
#[derive(Clone)]
pub struct ConfigSchema {
    /// 输入 JSON Schema，可用 null 表示按当前值推断。
    pub shape: Value,
    /// 返回校验后的配置。
    pub parse: Arc<dyn Fn(Value) -> HaiResult<Value> + Send + Sync>,
}

/// 原生启动配置。
#[derive(Default)]
pub struct CoreOptions {
    /// 不指定目录时跳过配置加载。
    pub configDir: Option<PathBuf>,
    /// 自动监听成功加载的文件。
    pub watchConfig: bool,
    /// 显式日志级别配置优先于 core.yml。
    pub logging: Option<Value>,
    /// 按模块名选择校验器。
    pub configSchemas: BTreeMap<String, ConfigSchema>,
}

struct Entry {
    path: PathBuf,
    source: Value,
    data: Value,
    schema: Option<ConfigSchema>,
}
type Callback = Arc<dyn Fn(HaiResult<Value>) + Send + Sync>;
struct Watch {
    _active: Arc<()>,
    callbacks: Vec<Callback>,
}
#[derive(Default)]
struct State {
    entries: BTreeMap<String, Arc<Entry>>,
    watches: BTreeMap<String, Watch>,
}
static STATE: LazyLock<Mutex<State>> = LazyLock::new(Mutex::default);

fn state() -> MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

fn read(path: &Path) -> HaiResult<String> {
    fs::read_to_string(path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            Error::CONFIG_FILE_NOT_FOUND
        } else {
            Error::CONFIG_PARSE_ERROR
        }
    })
}
fn parse(name: &str, source: &Value, schema: Option<&ConfigSchema>) -> HaiResult<Value> {
    let keys: Vec<_> = std::env::vars_os()
        .filter_map(|(k, _)| k.into_string().ok())
        .collect();
    let environment = core
        .config
        .environmentKeys(name, Some(source), &keys)
        .into_iter()
        .filter_map(|k| {
            let v = std::env::var(&k).ok()?;
            Some((k, Value::String(v)))
        })
        .collect();
    let data = core
        .config
        .resolve(
            EnvironmentInput {
                name,
                value: Some(source),
                schema: schema.map_or(&Value::Null, |s| &s.shape),
                environment: &environment,
                missing_empty: false,
            },
            |s| serde_yaml_ng::from_str(s).unwrap_or_else(|_| Value::String(s.into())),
        )
        .map_err(|e| match e {
            EnvironmentError::Invalid(_) => Error::CONFIG_VALIDATION_ERROR,
            EnvironmentError::Missing(_) => Error::CONFIG_ENV_VAR_MISSING,
        })?
        .unwrap_or(Value::Null);
    match schema {
        Some(schema) => {
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| (schema.parse)(data)))
                .unwrap_or(Err(Error::CONFIG_VALIDATION_ERROR))
        }
        None => Ok(data),
    }
}

fn entry(name: &str) -> HaiResult<Arc<Entry>> {
    state()
        .entries
        .get(name)
        .cloned()
        .ok_or(Error::CONFIG_NOT_LOADED)
}

fn load(name: &str, path: &Path, schema: Option<ConfigSchema>) -> HaiResult<Entry> {
    let source = serde_yaml_ng::from_str(&read(path)?).map_err(|_| Error::CONFIG_PARSE_ERROR)?;
    let data = parse(name, &source, schema.as_ref())?;
    Ok(Entry {
        path: path.to_owned(),
        source,
        data,
        schema,
    })
}

impl Config {
    /// 读取四层环境文件；系统变量只覆盖声明过的键及 HAI_ 前缀的键。
    pub fn loadEnvFiles(
        &self,
        mode: &str,
        envDir: impl AsRef<Path>,
    ) -> HaiResult<BTreeMap<String, String>> {
        let files = self.envFiles(mode).ok_or(Error::CONFIG_VALIDATION_ERROR)?;
        let mut layers = Vec::new();
        for name in files {
            let path = envDir.as_ref().join(name);
            if path.try_exists().map_err(|_| Error::CONFIG_PARSE_ERROR)? {
                layers.push(
                    self.parseEnv(&read(&path)?)
                        .map_err(|_| Error::CONFIG_PARSE_ERROR)?,
                );
            }
        }
        let keys = self.declaredKeys(
            layers.iter().flat_map(|m| m.keys().cloned()).collect(),
            std::env::vars_os()
                .filter_map(|(k, _)| k.into_string().ok())
                .collect(),
        );
        layers.push(
            keys.into_iter()
                .filter_map(|k| Some((k.clone(), std::env::var(k).ok()?)))
                .collect(),
        );
        Ok(self.mergeEnv(layers))
    }
    /// 读取、解析并发布一个配置快照；失败保留旧值。
    pub fn load(
        &self,
        name: &str,
        filePath: impl AsRef<Path>,
        schema: Option<ConfigSchema>,
    ) -> HaiResult<Value> {
        let new = load(name, filePath.as_ref(), schema)?;
        let data = new.data.clone();
        state().entries.insert(name.into(), Arc::new(new));
        Ok(data)
    }
    /// 从原始 YAML 重新解析，防止重复转换已校验的值。
    pub fn validate(&self, name: &str, schema: ConfigSchema) -> HaiResult<Value> {
        let old = entry(name)?;
        let data = parse(name, &old.source, Some(&schema))?;
        let mut guard = state();
        if !guard
            .entries
            .get(name)
            .is_some_and(|v| Arc::ptr_eq(v, &old))
        {
            return Err(HaiCommonError::CONFLICT);
        }
        guard.entries.insert(
            name.into(),
            Arc::new(Entry {
                path: old.path.clone(),
                source: old.source.clone(),
                data: data.clone(),
                schema: Some(schema),
            }),
        );
        Ok(data)
    }
    /// 未加载时返回 None。
    pub fn get(&self, name: &str) -> Option<Value> {
        self.getOrThrow(name).ok()
    }
    /// Rust 用 Result 表达缺少必需配置。
    pub fn getOrThrow(&self, name: &str) -> HaiResult<Value> {
        Ok(entry(name)?.data.clone())
    }
    /// 配置是否已加载。
    pub fn has(&self, name: &str) -> bool {
        state().entries.contains_key(name)
    }
    /// 已加载的模块名。
    pub fn keys(&self) -> Vec<String> {
        state().entries.keys().cloned().collect()
    }
    /// 清除指定模块或全部模块，同时停止对应的监听。
    pub fn clear(&self, name: Option<&str>) {
        let mut guard = state();
        if let Some(name) = name {
            guard.entries.remove(name);
            guard.watches.remove(name);
        } else {
            *guard = State::default()
        }
    }
    /// 重新载入。若读取期间配置已被替换，不覆盖新版本。
    pub fn reload(&self, name: &str) -> HaiResult<Value> {
        let old = entry(name)?;
        let new = load(name, &old.path, old.schema.clone());
        let result = new.as_ref().map(|e| e.data.clone()).map_err(|e| *e);
        let callbacks = {
            let mut guard = state();
            if !guard
                .entries
                .get(name)
                .is_some_and(|v| Arc::ptr_eq(v, &old))
            {
                return Err(HaiCommonError::CONFLICT);
            }
            if let Ok(new) = new {
                guard.entries.insert(name.into(), Arc::new(new));
            }
            guard
                .watches
                .get(name)
                .map(|w| w.callbacks.clone())
                .unwrap_or_default()
        };
        for cb in callbacks {
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| cb(result.clone())));
        }
        result
    }
    /// 同一配置共用一个轮询线程，返回的闭包只取消本次订阅。
    pub fn watch<F: Fn(HaiResult<Value>) + Send + Sync + 'static>(
        &self,
        name: &str,
        callback: F,
    ) -> HaiResult<impl FnOnce() + use<F>> {
        let mut guard = state();
        let path = guard
            .entries
            .get(name)
            .ok_or(Error::CONFIG_NOT_LOADED)?
            .path
            .clone();
        let name = name.to_owned();
        let cb: Callback = Arc::new(callback);
        if !guard.watches.contains_key(&name) {
            let active = Arc::new(());
            let token = Arc::downgrade(&active);
            let key = name.clone();
            let mut stamp = modified(&path);
            let delay = Duration::from_millis(crate::dotenv::WATCH_INTERVAL_MS);
            std::thread::Builder::new()
                .name("hai-config".into())
                .spawn(move || {
                    loop {
                        std::thread::sleep(delay);
                        if token.strong_count() == 0 {
                            break;
                        }
                        let Ok(current) = entry(&key) else { break };
                        let latest = modified(&current.path);
                        if latest != stamp && token.strong_count() != 0 {
                            stamp = latest;
                            let _ = core.config.reload(&key);
                        }
                    }
                })
                .map_err(|_| HaiCommonError::SERVICE_UNAVAILABLE)?;
            guard.watches.insert(
                name.clone(),
                Watch {
                    _active: active,
                    callbacks: Vec::new(),
                },
            );
        }
        if let Some(w) = guard.watches.get_mut(&name) {
            w.callbacks.push(cb.clone());
        }
        Ok(move || {
            let mut guard = state();
            if let Some(w) = guard.watches.get_mut(&name) {
                w.callbacks.retain(|other| !Arc::ptr_eq(&cb, other));
                if w.callbacks.is_empty() {
                    guard.watches.remove(&name);
                }
            }
        })
    }
    /// 是否有活动订阅。
    pub fn isWatching(&self, name: &str) -> bool {
        state().watches.contains_key(name)
    }
    /// 停止指定配置或全部监听。
    pub fn unwatch(&self, name: Option<&str>) {
        let mut guard = state();
        if let Some(name) = name {
            guard.watches.remove(name);
        } else {
            guard.watches.clear()
        }
    }
}

fn modified(path: &Path) -> Option<(std::time::SystemTime, u64)> {
    let meta = fs::metadata(path).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}

impl Core {
    /// 各文件独立加载，单项失败不影响其他配置。返回逐项结果供调用方检查。
    pub fn init(&self, options: CoreOptions) -> HaiResult<BTreeMap<String, HaiResult<Value>>> {
        if let Some(logging) = &options.logging {
            self.logger.configure(logging)
        }
        let mut results = BTreeMap::new();
        let Some(dir) = options.configDir else {
            return Ok(results);
        };
        if !dir.exists() {
            return Ok(results);
        }
        let mut names = fs::read_dir(&dir)
            .map_err(|_| Error::CONFIG_FILE_NOT_FOUND)?
            .map(|item| item.map(|v| v.file_name().to_string_lossy().into_owned()))
            .collect::<std::io::Result<Vec<_>>>()
            .map_err(|_| Error::CONFIG_PARSE_ERROR)?;
        names.sort();
        for source in self.config.startupFiles(names, options.logging.is_some()) {
            let name = source.name;
            let result = self.config.load(
                &name,
                dir.join(source.file),
                options.configSchemas.get(&name).cloned(),
            );
            if let Err(e) = &result {
                self.logger.error(
                    "Config load failed",
                    &serde_json::json!({"module":name,"code":e.code}),
                )
            }
            if source.configureLogger
                && let Ok(data) = &result
            {
                self.logger.configure(&data["logging"])
            }
            if options.watchConfig && result.is_ok() {
                let key = name.clone();
                let _cancel = self.config.watch(&name, move |r| {
                    if let Err(e) = r {
                        core.logger.error(
                            "Config reload failed",
                            &serde_json::json!({"module":key,"code":e.code}),
                        )
                    }
                })?;
            }
            results.insert(name, result);
        }
        Ok(results)
    }
}
