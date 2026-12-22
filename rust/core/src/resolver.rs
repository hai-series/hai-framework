//! 按声明和 JSON Schema 的输入结构分层解析配置。只在宿主需要时请求 YAML 标量转换。
#![allow(non_snake_case)]
use crate::Config;
use serde_json::{Map, Value};
use std::collections::BTreeSet;

type Object = Map<String, Value>;
type Result<T> = std::result::Result<T, EnvironmentError>;

/// 配置错误只携带变量名，不能携带实际值。
#[derive(Debug, PartialEq)]
pub enum EnvironmentError {
    /// 占位符缺少值且未提供默认值。
    Missing(String),
    /// 路径、数组索引、键名或深度不合法。
    Invalid(String),
}

fn obj(v: Option<&Value>) -> Option<&Object> {
    v.and_then(Value::as_object)
}
fn properties(v: &Value) -> Option<&Object> {
    obj(v.get("properties"))
}
fn branch_matches(node: &Value, input: Option<&Object>) -> bool {
    let (Some(input), Some(fields)) = (input, properties(node)) else {
        return true;
    };
    fields.iter().all(
        |(name, field)| match (input.get(name), field.get("const")) {
            (Some(got), Some(want)) => got == want,
            _ => true,
        },
    )
}

/// 引用和联合分支只读取 Schema 白名单字段，最大深度与配置遍历一致。
fn shapes<'a>(nodes: &[&'a Value], root: &'a Value, input: Option<&Object>) -> Vec<&'a Value> {
    fn collect<'a>(
        node: &'a Value,
        root: &'a Value,
        input: Option<&Object>,
        out: &mut Vec<&'a Value>,
        depth: usize,
    ) {
        if depth > 32 || !node.is_object() || out.iter().any(|v| std::ptr::eq(*v, node)) {
            return;
        }
        out.push(node);
        if let Some(path) = node["$ref"]
            .as_str()
            .and_then(|s| s.strip_prefix('#'))
            .filter(|s| s.starts_with('/'))
            && let Some(target) = root.pointer(path)
        {
            collect(target, root, input, out, depth + 1);
        }
        for name in ["anyOf", "oneOf", "allOf"] {
            for branch in node[name].as_array().into_iter().flatten() {
                if branch_matches(branch, input) {
                    collect(branch, root, input, out, depth + 1);
                }
            }
        }
    }
    let mut result = Vec::new();
    for &node in nodes {
        if nodes.len() == 1 || branch_matches(node, input) {
            collect(node, root, input, &mut result, 0);
        }
    }
    result
}

/// 只扫描一次，未闭合的长占位符按字面量保留。
fn expressions(text: &str, mut visit: impl FnMut(usize, usize, &str, Option<&str>)) {
    let mut search = 0;
    while let Some(offset) = text[search..].find("${") {
        let start = search + offset;
        search = start + 2;
        if text[search..].starts_with([':', '}']) {
            continue;
        }
        let Some(length) = text[search..].find('}') else {
            break;
        };
        let expression = &text[search..search + length];
        let (key, fallback) = expression
            .split_once(':')
            .map_or((expression, None), |(k, v)| (k, Some(v)));
        search += length + 1;
        visit(start, search, key, fallback);
    }
}

fn binding(name: &str, key: &str) -> String {
    format!("{name}_{}", Config.segment(key))
}

/// 配置解析输入。环境变量按原文传入，避免把带前导零的字符串变成数字。
pub struct EnvironmentInput<'a> {
    /// 模块名，无需 HAI_ 前缀。
    pub name: &'a str,
    /// YAML 的基础值。None 对应未声明值。
    pub value: Option<&'a Value>,
    /// Zod 或其他工具生成的输入 JSON Schema。
    pub schema: &'a Value,
    /// 仅包含当前模块和所引用名称的环境变量。
    pub environment: &'a Map<String, Value>,
    /// 缺少占位符时是否替换为空串。
    pub missing_empty: bool,
}

struct Resolver<'a, F> {
    input: EnvironmentInput<'a>,
    parse: F,
}

impl<F: FnMut(&str) -> Value> Resolver<'_, F> {
    fn specified(&self, name: &str) -> bool {
        self.input.environment.keys().any(|s| {
            s.strip_prefix(name)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('_'))
        })
    }

    fn scalar(&mut self, text: &str, nodes: &[&Value]) -> Value {
        let mut string = false;
        let mut null = false;
        let mut other = false;
        for shape in shapes(nodes, self.input.schema, None) {
            let kind = &shape["type"];
            let types = kind
                .as_array()
                .map_or(std::slice::from_ref(kind), Vec::as_slice);
            for value in types.iter().filter_map(Value::as_str) {
                match value {
                    "string" => string = true,
                    "null" => null = true,
                    _ => other = true,
                }
            }
        }
        if text.is_empty() || (string && !other && !(null && text == "null")) {
            return text.into();
        }
        let value = (self.parse)(text);
        if value.is_null() && text != "null" {
            text.into()
        } else {
            value
        }
    }

    fn expand(&mut self, text: &str, nodes: &[&Value]) -> Result<Value> {
        let mut result = String::new();
        let mut consumed = 0;
        let mut full = false;
        let mut missing = None;
        expressions(text, |start, end, key, fallback| {
            if missing.is_some() {
                return;
            }
            let replacement = self
                .input
                .environment
                .get(key)
                .and_then(Value::as_str)
                .or(fallback);
            if replacement.is_none() && !self.input.missing_empty {
                missing = Some(key.to_owned());
                return;
            }
            result.push_str(&text[consumed..start]);
            result.push_str(replacement.unwrap_or_default());
            consumed = end;
            full = start == 0 && end == text.len();
        });
        if let Some(key) = missing {
            return Err(EnvironmentError::Missing(key));
        }
        result.push_str(&text[consumed..]);
        Ok(if full {
            self.scalar(&result, nodes)
        } else {
            result.into()
        })
    }

    fn visit(
        &mut self,
        original: Option<&Value>,
        declaration: Option<&Value>,
        name: &str,
        nodes: &[&Value],
        literal: bool,
        depth: usize,
    ) -> Result<Option<Value>> {
        if depth > 32 {
            return Err(EnvironmentError::Invalid(name.into()));
        }
        let root = self.input.schema;
        let env = self.input.environment;
        let raw = env.get(name).and_then(Value::as_str);
        let literal = literal || raw.is_some();
        let replacement = raw.map(|s| self.scalar(s, nodes));
        let mut value = replacement.as_ref().or(original);
        let synthesized = value.is_none();
        // 先按显式判别字段选中联合分支，再决定允许从环境补齐哪些属性。
        let mut selection = obj(value).cloned().unwrap_or_default();
        for shape in shapes(nodes, root, None) {
            for (key, field) in properties(shape).into_iter().flatten() {
                if let Some(text) = env.get(&binding(name, key)).and_then(Value::as_str)
                    && shapes(&[field], root, None)
                        .iter()
                        .any(|s| s.get("const").is_some())
                {
                    selection.insert(key.clone(), self.scalar(text, &[field]));
                }
            }
        }
        let candidates = shapes(nodes, root, Some(&selection));
        let mut declared: Vec<&String> = obj(declaration).into_iter().flat_map(Map::keys).collect();
        for shape in &candidates {
            for key in properties(shape).into_iter().flat_map(Map::keys) {
                if !declared.contains(&key) {
                    declared.push(key);
                }
            }
        }
        let primitive = value.is_none_or(|v| {
            candidates.iter().any(|s| {
                s.get("const") == Some(v)
                    || match v {
                        Value::String(_) => s["type"] == "string",
                        Value::Number(_) => s["type"] == "number",
                        Value::Bool(_) => s["type"] == "boolean",
                        Value::Null => s["type"] == "null",
                        _ => false,
                    }
            })
        });
        let specific: Vec<_> = declared
            .into_iter()
            .filter(|key| self.specified(&binding(name, key)))
            .collect();
        let nested = format!("{name}_");
        let mut children = env
            .keys()
            .filter_map(|key| key.strip_prefix(&nested).map(|rest| (key, rest)));
        let has_children = children.clone().next().is_some();
        let empty = Value::Object(Map::new());
        if (primitive
            && !specific.is_empty()
            && !value.is_some_and(|v| v.is_array() || v.is_object()))
            || (value.is_none()
                && has_children
                && candidates
                    .iter()
                    .any(|s| s["type"] == "object" || properties(s).is_some()))
        {
            value = Some(&empty);
        }
        let indices: Vec<_> = children
            .by_ref()
            .filter_map(|(key, rest)| {
                let index = rest.split('_').next()?;
                (!index.is_empty() && index.bytes().all(|c| c.is_ascii_digit()))
                    .then_some((key, index))
            })
            .collect();
        if value.is_none() && !indices.is_empty() && candidates.iter().any(|s| s["type"] == "array")
        {
            value = candidates
                .iter()
                .filter_map(|s| s.get("default"))
                .find(|v| v.is_array());
            if value.is_none() {
                return Err(EnvironmentError::Invalid(indices[0].0.clone()));
            }
        }
        match value {
            Some(Value::Array(items)) => {
                for (key, index) in indices {
                    if (index.len() > 1 && index.starts_with('0'))
                        || index.parse::<usize>().unwrap_or(usize::MAX) >= items.len()
                    {
                        return Err(EnvironmentError::Invalid(key.clone()));
                    }
                }
                let item_nodes: Vec<_> = candidates.iter().filter_map(|s| s.get("items")).collect();
                let mut result = Vec::with_capacity(items.len());
                for (i, item) in items.iter().enumerate() {
                    result.push(
                        self.visit(
                            Some(item),
                            declaration.and_then(|d| d.get(i)).or(Some(item)),
                            &format!("{name}_{i}"),
                            &item_nodes,
                            literal,
                            depth + 1,
                        )?
                        .unwrap_or(Value::Null),
                    );
                }
                Ok(Some(Value::Array(result)))
            }
            Some(Value::Object(input)) => {
                let mut output = Object::new();
                for key in input
                    .keys()
                    .chain(specific.into_iter().filter(|k| !input.contains_key(*k)))
                {
                    if crate::Sanitize.protectedKey(key, false) {
                        return Err(EnvironmentError::Invalid(name.into()));
                    }
                    let mut fields: Vec<_> = candidates
                        .iter()
                        .filter_map(|s| properties(s)?.get(key))
                        .collect();
                    if fields.is_empty() {
                        fields.extend(
                            candidates
                                .iter()
                                .filter_map(|s| s.get("additionalProperties")),
                        );
                    }
                    let declared = obj(declaration).and_then(|o| o.get(key)).or(input.get(key));
                    if let Some(child) = self.visit(
                        input.get(key),
                        declared,
                        &binding(name, key),
                        &fields,
                        literal,
                        depth + 1,
                    )? {
                        output.insert(key.clone(), child);
                    }
                }
                Ok((!synthesized || !output.is_empty()).then_some(Value::Object(output)))
            }
            Some(Value::String(text)) if !literal => self.expand(text, nodes).map(Some),
            _ => Ok(value.cloned()),
        }
    }
}

impl Config {
    /// 预先投影所需的环境变量。宿主不必把其他模块的环境值送入 WASM。
    pub fn environmentKeys(
        &self,
        name: &str,
        value: Option<&Value>,
        keys: &[String],
    ) -> BTreeSet<String> {
        fn collect(v: &Value, names: &mut BTreeSet<String>) {
            match v {
                Value::String(s) => expressions(s, |_, _, key, _| {
                    names.insert(key.into());
                }),
                Value::Array(a) => a.iter().for_each(|v| collect(v, names)),
                Value::Object(o) => o.values().for_each(|v| collect(v, names)),
                _ => {}
            }
        }
        let prefix = format!("HAI_{}", self.segment(name));
        let mut names = keys
            .iter()
            .filter(|k| {
                k.strip_prefix(&prefix)
                    .is_some_and(|rest| rest.is_empty() || rest.starts_with('_'))
            })
            .cloned()
            .collect();
        if let Some(value) = value {
            collect(value, &mut names);
        }
        names
    }

    /// 在 Rust 中解析声明、索引和占位符。parse 由宿主提供，通常使用 YAML 标量解析。
    pub fn resolve(
        &self,
        input: EnvironmentInput<'_>,
        parse: impl FnMut(&str) -> Value,
    ) -> Result<Option<Value>> {
        let prefix = format!("HAI_{}", self.segment(input.name));
        let value = input.value;
        let schema = input.schema;
        Resolver { input, parse }.visit(value, value, &prefix, &[schema], false, 0)
    }
}

impl Config {
    /// 展开静态字段，动态字典与数组保留完整 JSON，避免键名归一化造成冲突。
    pub fn toEnv(&self, prefix: &str, value: Option<&Value>, schema: &Value) -> Result<Object> {
        fn visit(
            name: &str,
            value: Option<&Value>,
            node: &Value,
            root: &Value,
            result: &mut Object,
        ) -> Result<()> {
            if !name.as_bytes().first().is_some_and(u8::is_ascii_uppercase)
                || !name
                    .bytes()
                    .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
            {
                return Err(EnvironmentError::Invalid(name.into()));
            }
            let Some(v) = value else { return Ok(()) };
            let candidates = shapes(&[node], root, v.as_object());
            let dynamic = candidates.iter().any(|s| {
                s["additionalProperties"] == true || s["additionalProperties"].is_object()
            });
            if let Some(input) = v.as_object()
                && !input.is_empty()
                && !dynamic
                && input.keys().all(|k| {
                    k.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
                        && k.bytes().all(|b| b.is_ascii_alphanumeric())
                })
            {
                for (key, child) in input {
                    let field = candidates
                        .iter()
                        .rev()
                        .find_map(|s| properties(s)?.get(key))
                        .unwrap_or(&Value::Null);
                    visit(&binding(name, key), Some(child), field, root, result)?;
                }
            } else {
                result.insert(
                    name.into(),
                    match v {
                        Value::String(_) => v.clone(),
                        _ => v.to_string().into(),
                    },
                );
            }
            Ok(())
        }
        let mut result = Object::new();
        visit(prefix, value, schema, schema, &mut result)?;
        Ok(result)
    }
}
