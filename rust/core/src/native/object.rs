//! 原生对象使用 serde_json::Value，未定义值表示为 None。
use crate::core;
use serde_json::{Map, Value, json};
/// JSON 对象工具。
pub struct Object;
/// JSON 类型检查。
pub struct TypeUtils;

impl Object {
    /// 深拷贝。
    pub fn deepClone<T: Clone>(&self, v: &T) -> T {
        v.clone()
    }
    /// 同名对象递归合并，数组及标量整体覆盖。
    pub fn deepMerge(&self, objects: &[Value]) -> Value {
        fn merge(into: &mut Value, src: &Value) {
            if let Some(map) = src.as_object() {
                if !into.is_object() {
                    *into = json!({})
                }
                for (k, v) in map {
                    if !core.sanitize.protectedKey(k, false) {
                        merge(&mut into[k], v)
                    }
                }
            } else {
                *into = src.clone()
            }
        }
        let mut out = json!({});
        for v in objects.iter().filter(|v| v.is_object()) {
            merge(&mut out, v)
        }
        out
    }
    /// 只保留指定字段。
    pub fn pick(&self, v: &Value, keys: &[&str]) -> Value {
        Value::Object(
            keys.iter()
                .filter_map(|k| Some((k.to_string(), v.get(k)?.clone())))
                .collect(),
        )
    }
    /// 移除指定字段。
    pub fn omit(&self, v: &Value, keys: &[&str]) -> Value {
        Value::Object(
            self.entries(v)
                .into_iter()
                .filter(|(k, _)| !keys.contains(&k.as_str()))
                .collect(),
        )
    }
    /// 保持 JSON 对象字段顺序。
    pub fn keys<'a>(&self, v: &'a Value) -> Vec<&'a str> {
        v.as_object()
            .into_iter()
            .flat_map(|m| m.keys().map(String::as_str))
            .collect()
    }
    /// 值的引用。
    pub fn values<'a>(&self, v: &'a Value) -> Vec<&'a Value> {
        v.as_object().into_iter().flat_map(Map::values).collect()
    }
    /// 键值对。
    pub fn entries(&self, v: &Value) -> Vec<(String, Value)> {
        v.as_object()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .collect()
    }
    /// 从键值对创建对象。
    pub fn fromEntries(&self, items: impl IntoIterator<Item = (String, Value)>) -> Value {
        Value::Object(items.into_iter().collect())
    }
}
impl TypeUtils {
    /// 排除空值及缺失值。
    pub fn isDefined(&self, v: Option<&Value>) -> bool {
        v.is_some_and(|v| !v.is_null())
    }
    /// JSON 对象，不包括数组。
    pub fn isObject(&self, v: &Value) -> bool {
        v.is_object()
    }
    /// JSON 数组。
    pub fn isArray(&self, v: &Value) -> bool {
        v.is_array()
    }
    /// 文本。
    pub fn isString(&self, v: &Value) -> bool {
        v.is_string()
    }
    /// 数值。
    pub fn isNumber(&self, v: &Value) -> bool {
        v.is_number()
    }
    /// 布尔值。
    pub fn isBoolean(&self, v: &Value) -> bool {
        v.is_boolean()
    }
}
