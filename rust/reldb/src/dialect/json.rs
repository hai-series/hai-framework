//! JS 负责按宿主规则生成一次快照。路径和补丁始终通过参数传入。
use super::Dialect::{self, *};
use crate::{HaiReldbError, Reldb, reldb};
use hai_core::HaiResult;
use serde_json::{Value, json};

/// 可嵌入 SQL 语句的表达式。
#[derive(Debug, PartialEq)]
pub struct JsonSqlExpr {
    /// 可信列或 SQL 表达式，动态路径和值均为占位符。
    pub sql: String,
    /// 与问号逐一对应的绑定值。
    pub params: Vec<Value>,
}

/// JSON 方言句柄，调用 reldb.createJsonOps 获得。
pub struct JsonOps(pub(super) Dialect);

impl Reldb {
    /// 按点号和方括号分段，遇到不完整的尾部保留此前的分段。
    #[allow(non_snake_case)]
    pub fn parseJsonPath(&self, path: &str) -> Vec<String> {
        let mut input = path.strip_prefix('$').unwrap_or(path);
        let mut segments = Vec::new();
        loop {
            if let Some(rest) = input.strip_prefix('[') {
                let Some((segment, tail)) = rest.split_once(']') else {
                    break;
                };
                let name = segment
                    .strip_prefix('"')
                    .and_then(|v| v.strip_suffix('"'))
                    .or_else(|| {
                        segment
                            .strip_prefix('\'')
                            .and_then(|v| v.strip_suffix('\''))
                    })
                    .unwrap_or(segment);
                segments.push(name.to_owned());
                input = tail;
            } else if let Some(rest) = input.strip_prefix('.') {
                let n = rest.find(['.', '[']).unwrap_or(rest.len());
                if n > 0 {
                    segments.push(rest[..n].to_owned());
                }
                input = &rest[n..];
            } else {
                break;
            }
        }
        segments
    }
}

impl JsonOps {
    fn expression(&self, sql: String, path: &str, value: Option<&str>) -> JsonSqlExpr {
        let mut params = vec![if self.0 == Postgres {
            reldb.parseJsonPath(path).into()
        } else {
            path.into()
        }];
        if let Some(snapshot) = value {
            params.push(snapshot.into());
        }
        JsonSqlExpr { sql, params }
    }
    /// 读取路径下的值，列名或表达式必须来自可信代码。
    pub fn extract(&self, column: &str, path: &str) -> JsonSqlExpr {
        self.expression(
            match self.0 {
                Sqlite => format!("json_extract({column}, ?)"),
                Mysql => format!("JSON_EXTRACT({column}, ?)"),
                Postgres => format!("{column} #> ?::text[]"),
            },
            path,
            None,
        )
    }
    /// 设置 JSON 值。
    pub fn set(&self, column: &str, path: &str, value: &Value) -> JsonSqlExpr {
        self.write(column, path, &value.to_string(), false)
    }
    /// 插入 JSON 值。
    pub fn insert(&self, column: &str, path: &str, value: &Value) -> JsonSqlExpr {
        self.write(column, path, &value.to_string(), true)
    }
    /// 已序列化的输入不重复解析，保留调用方的 JSON 表示。
    pub fn write(&self, column: &str, path: &str, snapshot: &str, insert: bool) -> JsonSqlExpr {
        let verb = if insert { "insert" } else { "set" };
        self.expression(
            match self.0 {
                Sqlite => format!("json_{verb}({column}, ?, json(?))"),
                Mysql => format!(
                    "JSON_{}({column}, ?, CAST(? AS JSON))",
                    verb.to_ascii_uppercase()
                ),
                Postgres => format!("jsonb_{verb}({column}, ?::text[], ?::jsonb)"),
            },
            path,
            Some(snapshot),
        )
    }
    /// 删除指定路径。
    pub fn remove(&self, column: &str, path: &str) -> JsonSqlExpr {
        self.expression(
            match self.0 {
                Sqlite => format!("json_remove({column}, ?)"),
                Mysql => format!("JSON_REMOVE({column}, ?)"),
                Postgres => format!("{column} #- ?::text[]"),
            },
            path,
            None,
        )
    }
    /// 按合并补丁语义更新对象，空值删除对应字段。
    pub fn merge(&self, column: &str, patch: &Value) -> HaiResult<JsonSqlExpr> {
        let (sql, param) = match self.0 {
            Sqlite => (format!("json_patch({column}, ?)"), patch.to_string()),
            Mysql => (
                format!("JSON_MERGE_PATCH({column}, CAST(? AS JSON))"),
                patch.to_string(),
            ),
            Postgres => {
                let object = patch.as_object().ok_or(HaiReldbError::CONFIG_ERROR)?;
                let mut pending: Vec<_> = object
                    .iter()
                    .rev()
                    .map(|(key, value)| (vec![key], value))
                    .collect();
                let mut steps = Vec::new();
                while let Some((path, value)) = pending.pop() {
                    if let Some(fields) = value.as_object() {
                        steps.push(json!({"path":path,"value":{},"object":true}));
                        for (key, child) in fields.iter().rev() {
                            let mut sub = path.clone();
                            sub.push(key);
                            pending.push((sub, child));
                        }
                    } else {
                        steps.push(json!({"path":path,"value":value,"object":false}));
                    }
                }
                (
                    include_str!("merge.sql").trim().replace("{column}", column),
                    Value::Array(steps).to_string(),
                )
            }
        };
        Ok(JsonSqlExpr {
            sql,
            params: vec![param.into()],
        })
    }
}
