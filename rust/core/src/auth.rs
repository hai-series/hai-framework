//! HTTP 会话校验边界。凭据验证委托给调用方，禁止把内部令牌对传给应用。
#![allow(non_snake_case)]
/// 会话、权限匹配工具。
pub struct Auth;

impl Auth {
    /// 精确权限、全局通配和以冒号分隔的命名空间通配。
    pub fn matchPermission(&self, required: &str, granted: &[&str]) -> bool {
        let required: Vec<_> = required.encode_utf16().collect();
        granted
            .iter()
            .any(|s| self.matchesUnits(&required, &s.encode_utf16().collect::<Vec<_>>()))
    }
    /// 浏览器使用 UTF-16，保留孤立代理码元的逐字比较语义。
    pub fn matchesUnits(&self, required: &[u16], permission: &[u16]) -> bool {
        permission == required
            || permission == [42]
            || (permission.ends_with(&[58, 42])
                && required.starts_with(&permission[..permission.len() - 1]))
    }
    /// 令牌验证返回 4xx 时按无会话处理，其他未知错误按内部失败处理。
    pub fn verificationStatus(&self, status: f64) -> Option<u16> {
        match status {
            n if n.fract() == 0. && (400.0..500.0).contains(&n) => None,
            n if n.fract() == 0. && (500.0..600.0).contains(&n) => Some(n as u16),
            _ => Some(500),
        }
    }
    /// 内部更新凭据不属于对外会话。
    pub fn sessionField(&self, key: &str) -> bool {
        key != "_tokenPair"
    }

    /// 验证器由应用注入。只有对外会话字段可以穿过接口边界。
    #[cfg(feature = "control")]
    pub fn verifySession(
        &self,
        verify: impl FnOnce(&str) -> crate::HaiResult<serde_json::Value>,
        token: &str,
    ) -> crate::HaiResult<Option<serde_json::Value>> {
        let mut value = match verify(token) {
            Ok(value) => value,
            Err(error) => {
                let Some(status) = self.verificationStatus(error.httpStatus.into()) else {
                    return Ok(None);
                };
                return Err(crate::HaiError::new(
                    "hai:common:500",
                    status,
                    "访问令牌验证失败",
                    "Access token verification failed",
                    "アクセストークンの検証に失敗しました",
                ));
            }
        };
        let Some(fields) = value.as_object_mut() else {
            return Err(crate::HaiError::new(
                "hai:common:500",
                500,
                "会话数据无效",
                "Invalid session",
                "無効なセッション",
            ));
        };
        fields.retain(|name, _| {
            matches!(
                name.as_str(),
                "userId"
                    | "username"
                    | "displayName"
                    | "avatarUrl"
                    | "roles"
                    | "permissions"
                    | "data"
            )
        });
        if let Some(data) = fields
            .get_mut("data")
            .and_then(serde_json::Value::as_object_mut)
        {
            data.retain(|key, _| self.sessionField(key));
        }
        Ok(Some(value))
    }
}
