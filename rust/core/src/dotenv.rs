//! dotenv 的文件顺序、覆盖规则与带标记字符串的解码。
#![allow(non_snake_case)]
use crate::Config;
use std::collections::{BTreeMap, BTreeSet};

pub(crate) const WATCH_INTERVAL_MS: u64 = 100;

/// 模块启动时的配置来源与校验方式。宿主只负责文件和校验器句柄。
#[derive(serde::Serialize)]
pub struct ConfigFile {
    /// 配置缓存名。
    pub name: String,
    /// 配置目录中的文件名。
    pub file: String,
    /// 是否使用 Core 的内置配置校验器。
    pub coreSchema: bool,
    /// 外部没有显式提供日志设置时才读取文件中的日志选项。
    pub configureLogger: bool,
}

fn assignment(line: &str) -> Option<(&str, &str)> {
    let (key, rest) = line.split_once('=')?;
    let key = key.trim();
    let key = key
        .strip_prefix("export")
        .filter(|k| k.starts_with([' ', '\t']))
        .unwrap_or(key)
        .trim();
    if key.is_empty()
        || key.as_bytes()[0].is_ascii_digit()
        || !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return None;
    }
    Some((key, rest.trim_start_matches([' ', '\t'])))
}

/// 按字节定位 ASCII 引号，避免把多行值中的等号误判成新定义。
fn closing(value: &str, quote: u8) -> Option<usize> {
    let mut escape = false;
    for (i, b) in value.bytes().enumerate().skip(1) {
        if !escape && b == quote {
            return Some(i);
        }
        escape = !escape && quote == b'"' && b == b'\\';
    }
    None
}
impl Config {
    /// 校验模式并给出从低到高的文件优先级。
    pub fn envFiles(&self, mode: &str) -> Option<[String; 4]> {
        let mode = match mode {
            "development" => "dev",
            "production" => "prod",
            v => v,
        };
        if !mode.as_bytes().first()?.is_ascii_alphanumeric()
            || !mode
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        {
            return None;
        }
        Some([
            ".env".into(),
            format!(".env.{mode}"),
            ".env.local".into(),
            format!(".env.{mode}.local"),
        ])
    }

    /// 只读取各层声明的变量和框架变量。避免把其他进程秘密传到模块。
    pub fn declaredKeys(&self, declared: Vec<String>, names: Vec<String>) -> Vec<String> {
        let declared: BTreeSet<_> = declared.into_iter().collect();
        names
            .into_iter()
            .filter(|k| k.starts_with("HAI_") || declared.contains(k))
            .collect()
    }

    /// 模块配置去掉一个下划线前缀，先加载 core，其他文件保留目录顺序。
    pub fn configFiles(&self, files: Vec<String>) -> Vec<(String, String)> {
        let mut files: Vec<_> = files
            .into_iter()
            .filter_map(|f| {
                let name = f.strip_suffix(".yml").or_else(|| f.strip_suffix(".yaml"))?;
                Some((name.strip_prefix('_').unwrap_or(name).to_owned(), f))
            })
            .collect();
        files.sort_by_key(|(k, _)| k != "core");
        files
    }

    /// 扫描文件并决定各文件的启动行为，不向业务配置透传 Core 的日志选项。
    pub fn startupFiles(&self, files: Vec<String>, explicit_logging: bool) -> Vec<ConfigFile> {
        self.configFiles(files)
            .into_iter()
            .map(|(name, file)| {
                let main = name == "core";
                ConfigFile {
                    name,
                    file,
                    coreSchema: main,
                    configureLogger: main && !explicit_logging,
                }
            })
            .collect()
    }

    /// 专用文件监视器和轮询共用一个合并窗口，忽略同目录其他文件的事件。
    pub fn watchDelay(&self, expected: &str, changed: Option<&str>) -> Option<u64> {
        changed
            .is_none_or(|file| file == expected)
            .then_some(WATCH_INTERVAL_MS)
    }

    /// 解码 Node 格式的环境文件。错误只带变量名。
    pub fn parseEnv(&self, text: &str) -> Result<BTreeMap<String, String>, String> {
        self.decodeEnv(text, false)
    }

    /// 宿主有 dotenv 解析器时只输出 # hai:json 修正值。两端共用重复键检查。
    pub fn decodeEnv(
        &self,
        text: &str,
        marked_only: bool,
    ) -> Result<BTreeMap<String, String>, String> {
        let mut result = BTreeMap::new();
        let mut names = BTreeSet::new();
        let mut input = text;
        while !input.is_empty() {
            let (line, tail) = input.split_once('\n').unwrap_or((input, ""));
            let Some((name, rest)) = assignment(line) else {
                input = tail;
                continue;
            };
            if !names.insert(name) {
                return Err(format!("Duplicate environment variable: {name}"));
            }
            let raw = &input[line.len() - rest.len()..];
            input = tail;
            let quote = raw.as_bytes().first().copied().unwrap_or_default();
            if matches!(quote, b'\'' | b'"' | 96)
                && let Some(i) = closing(raw, quote)
            {
                let (comment, next) = raw[i + 1..].split_once('\n').unwrap_or((&raw[i + 1..], ""));
                input = next;
                if quote == b'"'
                    && comment.starts_with([' ', '\t'])
                    && comment.trim() == "# hai:json"
                {
                    let decoded = serde_json::from_str::<String>(&raw[..=i]).map_err(|_| {
                        format!("Invalid JSON-encoded environment variable: {name}")
                    })?;
                    result.insert(name.into(), decoded);
                } else if !marked_only {
                    let literal = raw[1..i].replace('\r', "");
                    result.insert(
                        name.into(),
                        if quote == b'"' {
                            literal.replace("\\n", "\n").replace("\\r", "")
                        } else {
                            literal
                        },
                    );
                }
            } else if !marked_only {
                result.insert(
                    name.into(),
                    rest.split('#').next().unwrap_or_default().trim().to_owned(),
                );
            }
        }
        Ok(result)
    }
}
