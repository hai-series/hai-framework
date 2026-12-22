//! 动态错误对象与公开响应。原生业务错误仍可通过 HaiResult 和 ? 传递。
use crate::{ErrorOps, HaiError, core};
use serde_json::{Value, json};

impl From<HaiError> for Value {
    fn from(error: HaiError) -> Self {
        let mut parts = error.code.split(':');
        json!({"code":error.code,"httpStatus":error.httpStatus,"message":error.message,"system":parts.next(),"module":parts.next()})
    }
}

impl ErrorOps {
    /// 从模块和形如 001:400 的条目构造定义。
    pub fn buildHaiErrorsDef(&self, module: &str, info: &Value, system: Option<&str>) -> Value {
        let mut result = json!({});
        let system = system.unwrap_or("hai");
        for (k, v) in info.as_object().into_iter().flatten() {
            if let Some((number, status)) = v.as_str().and_then(|v| v.split_once(':')) {
                result[k] = json!({"code":self.code(system,module,number),"httpStatus":status.parse::<u16>().ok(),"system":system,"module":module})
            }
        }
        result
    }
    /// 诊断信息留在内部，公开时仅复制白名单字段。
    pub fn buildHaiErrorInst(
        &self,
        def: &Value,
        message: &str,
        cause: Option<Value>,
        suggestion: Option<&str>,
    ) -> Value {
        let mut result = Value::Object(def.as_object().cloned().unwrap_or_default());
        result["message"] = message.into();
        if let Some(v) = cause {
            result["cause"] = v
        }
        if let Some(v) = suggestion {
            result["suggestion"] = v.into()
        }
        result
    }
    /// 构造对外可见的错误快照。
    pub fn toPublic(&self, error: &Value, traceId: Option<&str>, locale: Option<&str>) -> Value {
        let context = core.context.get();
        let trace = traceId
            .or_else(|| context["traceId"].as_str())
            .or_else(|| context["requestId"].as_str())
            .or_else(|| error["traceId"].as_str())
            .filter(|id| self.validTrace(id))
            .map(str::to_owned)
            .unwrap_or_else(|| core.id.uuid());
        let status = self.publicStatus(error["httpStatus"].as_f64().unwrap_or_default());
        let message = if status >= 500 {
            core.i18n.coreM("core_errorInternal", &Value::Null, locale)
        } else {
            core.sanitize
                .sanitizeText(error["message"].as_str().unwrap_or_default(), &[])
        };
        let mut out = json!({"code":error["code"],"message":self.formatMessage(&message,&trace),"traceId":trace,"httpStatus":status});
        for key in ["system", "module"] {
            if let Some(v) = error[key].as_str().filter(|s| !s.is_empty()) {
                out[key] = v.into()
            }
        }
        if let Some(v) = error.get("publicExt") {
            out["ext"] = core.sanitize.sanitizeSensitiveFields(v)
        }
        if self.validation(status)
            && let Some(issues) = error["cause"].as_array()
        {
            out["cause"] = Value::Array(
                issues
                    .iter()
                    .filter_map(|item| {
                        let field = item["field"].as_str()?;
                        let message = core.sanitize.sanitizeText(item["message"].as_str()?, &[]);
                        Some(json!({"field":field,"message":message}))
                    })
                    .collect(),
            )
        }
        out
    }
}
