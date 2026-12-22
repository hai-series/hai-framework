//! PostgreSQL 仅转换语句中的问号。字符串、引用标识符、美元块和注释原样保留。
use crate::Reldb;
use std::fmt::Write;

fn dollar_quote(input: &str) -> Option<&str> {
    let end = input[1..].find('$')? + 1;
    let name = &input[1..end];
    if name.starts_with(|ch: char| ch.is_ascii_digit())
        || !name
            .bytes()
            .all(|ch| ch == b'_' || ch.is_ascii_alphanumeric())
    {
        return None;
    }
    Some(&input[..=end])
}

impl Reldb {
    /// 按顺序替换成 $1、$2 等占位符。跳过嵌套注释及转义的引号。
    #[allow(non_snake_case)]
    pub fn convertPlaceholders(&self, sql: &str) -> String {
        let bytes = sql.as_bytes();
        let (mut i, mut from, mut count) = (0, 0, 0);
        let mut result = String::with_capacity(bytes.len());
        while i < bytes.len() {
            match bytes[i] {
                b'?' => {
                    result.push_str(&sql[from..i]);
                    count += 1;
                    let _ = write!(&mut result, "${count}");
                    i += 1;
                    from = i;
                }
                quote @ (b'\'' | b'"') => {
                    i += 1;
                    while i < bytes.len() {
                        i += 1;
                        if bytes[i - 1] == quote {
                            if bytes.get(i) != Some(&quote) {
                                break;
                            }
                            i += 1;
                        }
                    }
                }
                b'$' if let Some(tag) = dollar_quote(&sql[i..]) => {
                    i += tag.len();
                    i = sql[i..]
                        .find(tag)
                        .map_or(bytes.len(), |n| i + n + tag.len());
                }
                b'-' if bytes.get(i + 1) == Some(&b'-') => {
                    i = sql[i..].find('\n').map_or(bytes.len(), |n| i + n + 1);
                }
                b'/' if bytes.get(i + 1) == Some(&b'*') => {
                    i += 2;
                    let mut depth = 1usize;
                    while i < bytes.len() && depth > 0 {
                        if bytes[i..].starts_with(b"/*") {
                            depth += 1;
                            i += 2;
                        } else if bytes[i..].starts_with(b"*/") {
                            depth -= 1;
                            i += 2;
                        } else {
                            i += 1;
                        }
                    }
                }
                _ => i += 1,
            }
        }
        result.push_str(&sql[from..]);
        result
    }
}
