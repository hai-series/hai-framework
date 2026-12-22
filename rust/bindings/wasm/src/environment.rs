//! YAML 由 Node 按需解码。每轮仅请求尚未解析的原文，所有结果只在本次调用中复用。
use hai_core::{EnvironmentError, EnvironmentInput, core};
use serde_json::{Value, json};
use std::collections::BTreeSet;

pub fn resolve(args: &Value) -> Result<Value, String> {
    let input = &args[1];
    let name = input["name"].as_str().ok_or("Invalid config name")?;
    let environment = input["environment"]
        .as_object()
        .ok_or("Invalid environment")?;
    let parsed = &args[2];
    let mut requests = BTreeSet::new();
    let result = core.config.resolve(
        EnvironmentInput {
            name,
            value: input.get("value"),
            schema: &input["schema"],
            environment,
            missing_empty: input["empty"] == true,
        },
        |text| {
            if let Some(v) = parsed.get(text) {
                return v.clone();
            }
            requests.insert(text.to_owned());
            Value::String(text.to_owned())
        },
    );
    if !requests.is_empty() {
        return Ok(json!({"parse":requests}));
    }
    Ok(match result {
        Ok(Some(value)) => json!({"value":value}),
        Ok(None) => json!({}),
        Err(EnvironmentError::Invalid(key)) => json!({"invalid":key}),
        Err(EnvironmentError::Missing(key)) => json!({"missing":key}),
    })
}
