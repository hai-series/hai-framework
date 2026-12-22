//! 环境配置的命名、分层覆盖与 dotenv 编码，Schema 验证仍由宿主处理。
#![allow(non_snake_case)]
use std::collections::BTreeMap;

/// 环境变量公共操作。
pub struct Config;

impl Config {
    /// 非字母数字分段替换为下划线。camelCase 字段保持连写。
    pub fn segment(&self, key: &str) -> String {
        let mut output = String::new();
        let mut separator = false;
        for b in key.bytes() {
            if b.is_ascii_alphanumeric() {
                if separator && !output.is_empty() {
                    output.push('_');
                }
                output.push(char::from(b.to_ascii_uppercase()));
                separator = false;
            } else {
                separator = true;
            }
        }
        output
    }
    /// 越靠后的层优先，父项覆盖来自旧层的子项。
    pub fn mergeEnv(&self, layers: Vec<BTreeMap<String, String>>) -> BTreeMap<String, String> {
        let mut result = BTreeMap::new();
        for layer in layers {
            for key in layer.keys().filter(|k| k.starts_with("HAI_")) {
                let prefix = format!("{key}_");
                result.retain(|k: &String, _| {
                    k == "HAI_SERV_REFRESH_COOKIE_SECURE" || !k.starts_with(&prefix)
                });
            }
            result.extend(layer);
        }
        result
    }
    /// 输出稳定排序的环境文件。Compose 双引号值转义美元符号。
    pub fn stringifyEnv(
        &self,
        values: &BTreeMap<String, String>,
        compose: bool,
    ) -> Result<String, &'static str> {
        let mut lines = Vec::with_capacity(values.len());
        for (name, value) in values {
            if name.is_empty()
                || name.as_bytes()[0].is_ascii_digit()
                || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
            {
                return Err("Invalid environment variable name");
            }
            let literal = if !value.contains(['\'', '\r']) {
                format!("'{value}'")
            } else {
                let quoted =
                    serde_json::to_string(value).map_err(|_| "Invalid environment value")?;
                if compose {
                    quoted.replace('$', "$$")
                } else {
                    format!("{quoted} # hai:json")
                }
            };
            lines.push(format!("{name}={literal}"));
        }
        Ok(lines.join("\n") + "\n")
    }
}
