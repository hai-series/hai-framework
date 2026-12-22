//! 字符串按 UTF-16 码元计算长度，桥接层能保留被截断的代理项和孤立代理项。
#![allow(non_snake_case)]

/// 纯字符串工具。
pub struct StringOps;

/// UTF-16 变换方式。
#[derive(Clone, Copy, PartialEq)]
pub enum TextOperation {
    /// 首字母大写。
    Capitalize,
    /// 横线分词。
    Kebab,
    /// 下划线分词。
    Snake,
    /// 小驼峰。
    Camel,
    /// 大驼峰。
    Pascal,
    /// 截取。
    Truncate,
    /// 去除首尾空白。
    Trim,
    /// 左侧填充。
    PadStart,
    /// 右侧填充。
    PadEnd,
}

fn space(unit: u16) -> bool {
    matches!(unit,9..=13|32|160|0x1680|0x2000..=0x200a|0x2028|0x2029|0x202f|0x205f|0x3000|0xfeff)
}

pub(crate) fn trim(mut value: &[u16]) -> &[u16] {
    while value.first().is_some_and(|&u| space(u)) {
        value = &value[1..];
    }
    while value.last().is_some_and(|&u| space(u)) {
        value = &value[..value.len() - 1];
    }
    value
}

fn separated(value: &[u16], separator: u16) -> Vec<u16> {
    let mut parts = Vec::with_capacity(value.len());
    let mut previous = 0;
    let mut lower = false;
    for (i, &ch) in value.iter().enumerate() {
        let upper = matches!(ch, 65..=90);
        let acronym = matches!(previous, 65..=90) && matches!(value.get(i + 1), Some(97..=122));
        if upper && (lower || acronym) {
            parts.push(separator);
        }
        parts.push(ch);
        lower = matches!(ch,97..=122|48..=57);
        previous = ch;
    }
    if parts.iter().all(|&ch| ch <= 127) {
        for ch in &mut parts {
            *ch = (*ch as u8).to_ascii_lowercase().into();
        }
        return parts;
    }
    // 保留孤立代理项，连续合法区段使用 Unicode 上下文转换。
    let mut out = Vec::new();
    let mut run = String::new();
    for item in char::decode_utf16(parts) {
        match item {
            Ok(c) => run.push(c),
            Err(e) => {
                out.extend(run.to_lowercase().encode_utf16());
                run.clear();
                out.push(e.unpaired_surrogate());
            }
        }
    }
    out.extend(run.to_lowercase().encode_utf16());
    out
}

fn camel(value: &[u16], pascal: bool) -> Vec<u16> {
    let mut out = Vec::with_capacity(value.len());
    let mut pos = 0;
    while pos < value.len() {
        let mut ch = value[pos];
        if (ch == 45 || (pascal && ch == 95)) && matches!(value.get(pos + 1), Some(97..=122)) {
            pos += 1;
            ch = value[pos] - 32;
        }
        if pascal && out.is_empty() && matches!(ch, 97..=122) {
            ch -= 32;
        }
        out.push(ch);
        pos += 1;
    }
    out
}

impl StringOps {
    /// 返回 UTF-16 原始码元。无法预留输出区时返回 None。
    pub fn transform(
        &self,
        kind: TextOperation,
        text: &[u16],
        length: usize,
        extra: &[u16],
    ) -> Option<Vec<u16>> {
        use TextOperation::*;
        Some(match kind {
            Capitalize => {
                let Some((&first, rest)) = text.split_first() else {
                    return Some(Vec::new());
                };
                let Some(unit) = char::from_u32(first.into()) else {
                    return Some(text.to_vec());
                };
                let mut output: Vec<_> = unit
                    .to_uppercase()
                    .collect::<String>()
                    .encode_utf16()
                    .collect();
                output.extend_from_slice(rest);
                output
            }
            Kebab | Snake => separated(text, if kind == Kebab { 45 } else { 95 }),
            Camel | Pascal => camel(text, kind == Pascal),
            Trim => trim(text).to_vec(),
            Truncate if length > 0 && length < text.len() => [&text[..length], extra].concat(),
            PadStart | PadEnd if length > text.len() && !extra.is_empty() => {
                let mut out = Vec::new();
                out.try_reserve_exact(length).ok()?;
                if kind == PadEnd {
                    out.extend_from_slice(text);
                }
                out.extend(extra.iter().copied().cycle().take(length - text.len()));
                if kind == PadStart {
                    out.extend_from_slice(text);
                }
                out
            }
            _ => text.to_vec(),
        })
    }
    fn convert(&self, kind: TextOperation, text: &str, length: usize, extra: &str) -> String {
        let units = self
            .transform(
                kind,
                &text.encode_utf16().collect::<Vec<_>>(),
                length,
                &extra.encode_utf16().collect::<Vec<_>>(),
            )
            .expect("output string exceeds capacity");
        String::from_utf16_lossy(&units)
    }
    /// 首个码元大写。
    pub fn capitalize(&self, text: &str) -> String {
        self.convert(TextOperation::Capitalize, text, 0, "")
    }
    /// 驼峰转连字符。
    pub fn kebabCase(&self, text: &str) -> String {
        self.convert(TextOperation::Kebab, text, 0, "")
    }
    /// 驼峰转下划线。
    pub fn snakeCase(&self, text: &str) -> String {
        self.convert(TextOperation::Snake, text, 0, "")
    }
    /// 横线转小驼峰。
    pub fn camelCase(&self, text: &str) -> String {
        self.convert(TextOperation::Camel, text, 0, "")
    }
    /// 横线或下划线转大驼峰。
    pub fn pascalCase(&self, text: &str) -> String {
        self.convert(TextOperation::Pascal, text, 0, "")
    }
    /// 去除 JS 空白字符。
    pub fn trim(&self, text: &str) -> String {
        self.convert(TextOperation::Trim, text, 0, "")
    }
    /// 检查空字符串和纯空白。
    pub fn isBlank(&self, text: &str) -> bool {
        text.encode_utf16().all(space)
    }
    /// 至少一个非空白码元。
    pub fn isNotBlank(&self, text: &str) -> bool {
        !self.isBlank(text)
    }
    /// 超长时截取并追加后缀，UTF-8 不能表示的半个代理对以替代字符表示。
    pub fn truncate(&self, text: &str, length: usize, suffix: &str) -> String {
        self.convert(TextOperation::Truncate, text, length, suffix)
    }
    /// 左填充至给定宽度。
    pub fn padStart(&self, text: &str, length: usize, pad: &str) -> String {
        self.convert(TextOperation::PadStart, text, length, pad)
    }
    /// 右填充至给定宽度。
    pub fn padEnd(&self, text: &str, length: usize, pad: &str) -> String {
        self.convert(TextOperation::PadEnd, text, length, pad)
    }
    /// 按完整码元序列比较，不在首个差异处返回。长度不是秘密。
    pub fn equalUnits(&self, left: &[u16], right: &[u16]) -> bool {
        let mut diff = left.len() ^ right.len();
        for i in 0..left.len().max(right.len()) {
            diff |=
                usize::from(left.get(i).copied().unwrap_or(0) ^ right.get(i).copied().unwrap_or(0));
        }
        std::hint::black_box(diff) == 0
    }
    /// 使用 UTF-16 码元比较两个字符串。
    pub fn constantTimeEqual(&self, left: &str, right: &str) -> bool {
        self.equalUnits(
            &left.encode_utf16().collect::<Vec<_>>(),
            &right.encode_utf16().collect::<Vec<_>>(),
        )
    }
}
