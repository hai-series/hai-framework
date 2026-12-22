//! 编译字段元数据。计划只保存字段序号和取值来源，实际对象、日期、生成器由宿主保留。
use crate::{HaiReldbError, Reldb};
use hai_core::HaiResult;
use serde_json::{Value, json};
use std::collections::HashSet;

// 返回宿主编解码指令。方言可能在构造仓库后才确定，不能提前固定当前连接。
fn codec(def: &Value) -> Value {
    match def["type"].as_str() {
        Some("BOOLEAN") => json!({
            "read":"boolean",
            "write":{"sqlite":"bit","mysql":"bit","postgresql":"boolean"},
            "normalizeDefault":def["defaultValue"].is_boolean() || def["defaultValue"].is_number(),
        }),
        Some("TIMESTAMP") => json!({
            "read":"date",
            "write":{"sqlite":"milliseconds","mysql":"date","postgresql":"date"},
        }),
        Some("JSON") => json!({"read":"json","write":"json"}),
        _ => json!({"read":"pass","write":"pass"}),
    }
}

#[allow(non_snake_case)]
impl Reldb {
    /// 与 BaseReldbCrudRepository 一致的字段选择和创建、更新策略。
    /// 返回的序号对应传入字段的原始顺序。只有允许写入的字段参与默认值计算。
    pub fn createFieldPlan(
        &self,
        fields: &[Value],
        id_column: &str,
        explicit_id: Option<&str>,
    ) -> HaiResult<Value> {
        for field in fields {
            if !field["fieldName"].is_string()
                || !field["columnName"].is_string()
                || !field["def"].is_object()
            {
                return Err(HaiReldbError::CONFIG_ERROR);
            }
        }
        let id_field = explicit_id.or_else(|| {
            fields
                .iter()
                .find(|f| f["def"]["primaryKey"] == true)
                .or_else(|| fields.iter().find(|f| f["columnName"] == id_column))
                .and_then(|f| f["fieldName"].as_str())
        });
        let id = fields
            .iter()
            .position(|f| f["fieldName"].as_str() == id_field);
        let generate = id_field.is_some_and(|s| !s.is_empty())
            && id.is_none_or(|i| fields[i]["def"]["autoIncrement"] != true);
        let updated = |f: &Value| f["fieldName"] == "updatedAt" || f["columnName"] == "updated_at";
        let updated_at = fields.iter().position(updated);
        let mut select = Vec::new();
        let mut create = Vec::new();
        let mut update = Vec::new();
        let mut create_steps = Vec::new();
        let mut update_steps = Vec::new();
        let mut update_columns = Vec::new();
        for (i, f) in fields.iter().enumerate() {
            if f["select"] == true {
                select.push(i);
            }
            if f["create"] == true {
                let def = &f["def"];
                let clock =
                    updated(f) || f["fieldName"] == "createdAt" || f["columnName"] == "created_at";
                let default = if def["autoIncrement"] == true {
                    "skip"
                } else if clock {
                    "now"
                } else if def.get("defaultValue").is_some_and(|v| !v.is_string()) {
                    "default"
                } else {
                    "skip"
                };
                let generated = generate && Some(i) == id;
                let mut sources = vec!["input"];
                if generated {
                    sources.push("generate");
                }
                if default != "skip" {
                    sources.push(default);
                }
                create_steps.push(json!({"index":i, "sources":sources}));
                create.push(json!({"index": i, "generate": generated, "fallback":default}));
            }
            if f["update"] == true {
                update.push(i);
                update_steps.push(json!({"index":i, "sources":["input"]}));
                update_columns.push(&f["columnName"]);
            }
        }
        // 更新时间只能跟随实际写入，不能把空更新变成一次时间戳更新。
        if let Some(i) = updated_at {
            update_steps.push(json!({"index":i, "sources":["now"], "when":"changed"}));
            if !update_columns.contains(&&fields[i]["columnName"]) {
                update_columns.push(&fields[i]["columnName"]);
            }
        }
        // 自增主键可能禁止普通创建。显式 upsert 时它仍是冲突定位条件。
        if let Some(i) =
            id.filter(|i| fields[*i]["create"] != true && id_field.is_some_and(|s| !s.is_empty()))
        {
            create_steps.push(json!({"index":i, "sources":["input"], "when":"upsert"}));
        }
        let codecs: Vec<_> = fields.iter().map(|field| codec(&field["def"])).collect();
        Ok(json!({
            "codecs":codecs, "steps":{"create":create_steps, "update":update_steps},
            "idField":id_field, "id":id, "generate":generate, "select":select,
            "create":create, "update":update, "updatedAt":updated_at, "updateColumns": update_columns
        }))
    }

    /// 实际列必须与映射完全对应，列顺序不影响校验。
    pub fn schemaMatches(&self, expected: &[&str], actual: &[&str]) -> bool {
        let names: HashSet<_> = actual.iter().copied().collect();
        names.len() == expected.len() && expected.iter().all(|name| names.contains(name))
    }
}
