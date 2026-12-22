//! Zod 3、4 使用不同的错误字段。宿主负责读取属性，这里选择消息键和参数。
#![allow(non_snake_case)]

/// 表单校验消息选择。
pub struct Validation;

fn generated(message: &str) -> bool {
    matches!(
        message,
        "Invalid input" | "Invalid email" | "Invalid email address" | "Invalid UUID" | "Required"
    ) || message.eq_ignore_ascii_case("Invalid url")
        || [
            "Too small:",
            "Too big:",
            "Invalid input:",
            "Invalid option:",
            "Invalid string:",
            "Invalid enum value",
            "String must contain",
            "Number must be",
            "Array must contain",
        ]
        .iter()
        .any(|p| message.starts_with(p))
        || message.strip_prefix("Unrecognized key").is_some_and(|s| {
            [
                ":",
                "s:",
                "(s):",
                " in object:",
                "s in object:",
                "(s) in object:",
            ]
            .iter()
            .any(|p| s.starts_with(p))
        })
}

impl Validation {
    /// 返回键和可选参数名。自定义文案直接传递，不做翻译。
    pub fn message(
        &self,
        message: &str,
        code: &str,
        target: &str,
        format: &str,
        flags: u8,
    ) -> Option<(&'static str, &'static str)> {
        if !generated(message) {
            return None;
        }
        let key = match code {
            "unrecognized_keys" => "validationUnexpectedFields",
            "too_small" if flags & 1 != 0 => {
                return Some((
                    match target {
                        "string" => "validationStringMin",
                        "number" | "bigint" => "validationNumberMin",
                        "array" => "validationArrayMin",
                        _ => "validationTooSmall",
                    },
                    "min",
                ));
            }
            "too_big" if flags & 2 != 0 => {
                return Some((
                    match target {
                        "string" => "validationStringMax",
                        "number" | "bigint" => "validationNumberMax",
                        "array" => "validationArrayMax",
                        _ => "validationTooBig",
                    },
                    "max",
                ));
            }
            "invalid_type" if flags & 4 != 0 || message.contains("received undefined") => {
                "validationRequired"
            }
            "invalid_type" => "validationInvalidType",
            "invalid_format" | "invalid_string" => match format {
                "email" => "validationEmail",
                "url" => "validationUrl",
                "uuid" => "validationUuid",
                _ => "validationInvalid",
            },
            "invalid_value" | "invalid_enum_value" => "validationEnum",
            _ => "validationInvalid",
        };
        Some((key, ""))
    }

    /// 使用应用的消息字典翻译校验错误。
    #[cfg(feature = "control")]
    pub fn mapZodErrorToFormErrors(
        &self,
        error: &serde_json::Value,
        get: impl Fn(&str, &serde_json::Value) -> String,
    ) -> Vec<serde_json::Value> {
        use serde_json::{Value, json};
        error["issues"]
            .as_array()
            .or_else(|| error["errors"].as_array())
            .into_iter()
            .flatten()
            .filter_map(|issue| {
                let path = issue["path"]
                    .as_array()?
                    .iter()
                    .map(|v| match v {
                        Value::String(v) => Some(v.clone()),
                        Value::Number(n) => Some(n.to_string()),
                        _ => None,
                    })
                    .collect::<Option<Vec<_>>>()?
                    .join(".");
                let message = issue["message"].as_str()?;
                let flags = u8::from(issue["minimum"].is_number())
                    | u8::from(issue["maximum"].is_number()) << 1
                    | u8::from(issue["received"] == "undefined") << 2;
                let key = self.message(
                    message,
                    issue["code"].as_str().unwrap_or_default(),
                    issue["origin"]
                        .as_str()
                        .or(issue["type"].as_str())
                        .unwrap_or_default(),
                    issue["format"]
                        .as_str()
                        .or(issue["validation"].as_str())
                        .unwrap_or_default(),
                    flags,
                );
                let localized = match key {
                    Some((k, "min")) => get(k, &json!({"min":issue["minimum"].to_string()})),
                    Some((k, "max")) => get(k, &json!({"max":issue["maximum"].to_string()})),
                    Some((k, _)) => get(k, &Value::Null),
                    None => message.into(),
                };
                Some(json!({"field":if path.is_empty(){"_"}else{&path},"message":localized}))
            })
            .collect()
    }
    /// 将校验键映射到模块前缀。
    pub fn createPrefixedZodMessageGetter<'a, V: 'a>(
        &self,
        prefix: &'a str,
        get: impl Fn(&str, &V) -> String + 'a,
    ) -> impl Fn(&str, &V) -> String + 'a {
        move |key, params| get(&format!("{prefix}_{key}"), params)
    }
}
