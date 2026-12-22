//! Redis 脚本比较原始字节。浮点数和对象键顺序要与 JSON.stringify 一致。
use serde_json::Value;

/// ECMAScript 仅把规范的十进制数组下标排在普通属性前面。
fn index(name: &str) -> u32 {
    if name.is_empty() || name.starts_with('+') || (name.len() > 1 && name.starts_with('0')) {
        return u32::MAX;
    }
    name.parse().unwrap_or(u32::MAX)
}

fn write(value: &Value, output: &mut String) {
    match value {
        Value::Array(items) => {
            output.push('[');
            for (i, item) in items.iter().enumerate() {
                if i != 0 {
                    output.push(',');
                }
                write(item, output);
            }
            output.push(']');
        }
        Value::Object(fields) => {
            let mut entries: Vec<_> = fields.iter().collect();
            // 普通字符串键必须维持原始顺序，不能用不稳定排序。
            entries.sort_by_key(|(key, _)| index(key));
            output.push('{');
            for (i, (key, item)) in entries.into_iter().enumerate() {
                if i != 0 {
                    output.push(',');
                }
                output.push_str(&serde_json::to_string(key).expect("JSON string key"));
                output.push(':');
                write(item, output);
            }
            output.push('}');
        }
        Value::Number(n) if n.is_f64() => {
            if let Some(number) = n.as_f64() {
                output.push_str(ryu_js::Buffer::new().format_finite(number));
            }
        }
        _ => output.push_str(&value.to_string()),
    }
}

/// 所有以 JSON 存储的 Redis 命令使用同一种编码。
pub(super) fn encode(value: &Value) -> String {
    let mut output = String::new();
    write(value, &mut output);
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn numbers_and_integer_like_keys_use_javascript_order() {
        let value = json!({"x":[-0.0,1.0,1e-6,1e-7,1e21],"10":1,"2":2,"00":"🦀","4294967295":true,"0":null});
        assert_eq!(
            encode(&value),
            r#"{"0":null,"2":2,"10":1,"x":[0,1,0.000001,1e-7,1e+21],"00":"🦀","4294967295":true}"#
        );
    }
}
