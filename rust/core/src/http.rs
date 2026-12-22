//! HTTP 语法校验。Schema 和运行时策略共用同一实现。

/// 只接受完整路径段，拒绝路径穿越和编码别名。
pub fn endpoint(path: &str) -> bool {
    path.strip_prefix('/').is_some_and(|rest| {
        rest.split('/').all(|part| {
            !matches!(part, "" | "." | "..")
                && part
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"_.-".contains(&c))
        })
    })
}

/// HTTP 方法和头名遵循相同的 token 语法。
pub fn token(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"!#$%&'+.^`|~*_-".contains(&c))
}

/// 限定协议和原始形式，规范化主机、端口、国际域名由宿主 URL 解析器完成。
pub fn origin(input: &str) -> bool {
    let Some((scheme, raw)) = input.split_once("://") else {
        return false;
    };
    let authority = raw.strip_suffix('/').unwrap_or(raw);
    matches!(
        scheme.to_ascii_lowercase().as_str(),
        "http" | "https" | "capacitor" | "tauri"
    ) && !authority.is_empty()
        && !authority
            .chars()
            .any(|c| c.is_whitespace() || matches!(c, '\u{feff}' | '\\' | '/' | '?' | '#' | '@'))
}
