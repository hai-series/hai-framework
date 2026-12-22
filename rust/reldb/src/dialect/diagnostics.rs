//! 驱动错误只按稳定代码和系统目录字段分类，避免解析本地化消息。
use crate::Reldb;

/// 可以交给日志桥处理的驱动字段。正文还需要按绑定值脱敏。
pub const DIAGNOSTIC_TEXT: &[&str] = &["name", "message", "stack", "detail", "hint"];
/// 结构字段只进行凭据脱敏，避免把业务数字当成错误码。
pub const DIAGNOSTIC_FIELDS: &[&str] = &[
    "code",
    "errno",
    "sqlState",
    "constraint",
    "schema",
    "routine",
    "severity",
    "table",
    "column",
];

#[allow(non_snake_case)]
impl Reldb {
    /// 只对连接池启动时的 DNS 临时失败进行有界退避，单位为毫秒。
    pub fn probeDelay(&self, code: &str, attempt: u64) -> Option<u64> {
        if code == "EAI_AGAIN" && attempt < 2 {
            Some(250 * (attempt + 1))
        } else {
            None
        }
    }

    /// SQLite、MySQL 和 PostgreSQL 的唯一键冲突，在查询边界映射为同一业务错误。
    pub fn duplicateEntry(&self, code: &str, number: Option<u64>) -> bool {
        matches!(
            code,
            "23505" | "ER_DUP_ENTRY" | "SQLITE_CONSTRAINT_UNIQUE" | "SQLITE_CONSTRAINT_PRIMARYKEY"
        ) || number == Some(1062)
    }

    /// 仅供自动提交的首次执行失败后判定。事务和普通写入不得调用重试分支。
    pub fn retryPostgresDdl(
        &self,
        sql: &str,
        code: &str,
        schema: &str,
        constraint: &str,
        routine: &str,
    ) -> bool {
        let statement = sql.trim();
        let statement = statement.strip_suffix(';').unwrap_or(statement);
        if statement.contains(';') {
            return false;
        }
        let mut words = statement.split_whitespace();
        let mut next_is = |expected: &str| {
            words
                .next()
                .is_some_and(|s| s.eq_ignore_ascii_case(expected))
        };
        if !next_is("CREATE") {
            return false;
        }
        let Some(kind) = words.next() else {
            return false;
        };
        let table = kind.eq_ignore_ascii_case("TABLE");
        let index = kind.eq_ignore_ascii_case("INDEX")
            || (kind.eq_ignore_ascii_case("UNIQUE")
                && words
                    .next()
                    .is_some_and(|s| s.eq_ignore_ascii_case("INDEX")));
        if (!table && !index)
            || !["IF", "NOT", "EXISTS"]
                .into_iter()
                .all(|word| words.next().is_some_and(|s| s.eq_ignore_ascii_case(word)))
            || words.next().is_none()
        {
            return false;
        }
        let catalog = code == "23505"
            && schema == "pg_catalog"
            && (constraint == "pg_class_relname_nsp_index"
                || (table && constraint == "pg_type_typname_nsp_index"));
        catalog
            || (table
                && matches!(
                    (routine, code),
                    ("heap_create_with_catalog", "42P07" | "42710") | ("TypeCreate", "42710")
                ))
    }
}

/// 扫描 SQL 的单引号字面量。连续两个引号表示字面量内部的一个引号。
fn literals(sql: &str, mut visit: impl FnMut(usize, usize)) {
    let mut bytes = sql.bytes().enumerate().peekable();
    while let Some((start, b)) = bytes.next() {
        if b != b'\'' {
            continue;
        }
        while let Some((end, c)) = bytes.next() {
            if c == b'\'' && bytes.next_if(|(_, v)| *v == b'\'').is_none() {
                visit(start, end + 1);
                break;
            }
        }
    }
}
#[allow(non_snake_case)]
impl Reldb {
    /// 找出错误诊断中需要隐藏的 SQL 字面值。
    pub fn diagnosticLiterals(&self, sql: &str) -> Vec<String> {
        let mut result = Vec::new();
        literals(sql, |start, end| {
            result.push(sql[start + 1..end - 1].replace("''", "'"))
        });
        result
    }
    /// 不在诊断正文中暴露绑定值或单引号包裹的内容。
    pub fn redactDiagnostic(&self, body: &str) -> String {
        let mut output = String::new();
        let mut cursor = 0;
        literals(body, |start, end| {
            output.push_str(&body[cursor..start]);
            output.push_str("'[REDACTED]'");
            cursor = end;
        });
        output.push_str(&body[cursor..]);
        output
    }
}
#[cfg(test)]
mod tests {
    #[test]
    fn redacts_only_quoted_parts() {
        let sql = "err 'O''Brien' '中' id";
        assert_eq!(crate::reldb.diagnosticLiterals(sql), ["O'Brien", "中"]);
        assert_eq!(
            crate::reldb.redactDiagnostic(sql),
            "err '[REDACTED]' '[REDACTED]' id"
        );
    }
}
