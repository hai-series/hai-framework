//! 单独的 UTF-16 通道，避免有损转码。输出视图只在下一次同步调用前有效。
use hai_core::{TextOperation, core};
use std::cell::{Cell, RefCell};

thread_local! {
    static INPUT: RefCell<Vec<u16>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<Vec<u16>> = const { RefCell::new(Vec::new()) };
    static UNIT: Cell<u8> = const { Cell::new(0) };
}

#[unsafe(no_mangle)]
pub extern "C" fn text_reserve(len: usize) -> *mut u16 {
    INPUT.with_borrow_mut(|buf| {
        if buf.len() < len {
            if buf.try_reserve(len - buf.len()).is_err() {
                return std::ptr::null_mut();
            }
            buf.resize(len, 0);
        }
        buf.as_mut_ptr()
    })
}

fn publish(value: Option<Vec<u16>>) -> i32 {
    let Some(result) = value else {
        return -1;
    };
    let len = result.len();
    OUTPUT.set(result);
    len as i32
}
#[unsafe(no_mangle)]
pub extern "C" fn text_result() -> *const u16 {
    OUTPUT.with_borrow(|buf| buf.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn text_op(op: u8, split: usize, len: usize, amount: f64) -> i32 {
    use TextOperation::*;
    INPUT.with_borrow(|input| {
        let Some((text, extra)) = input.get(..len).and_then(|s| s.split_at_checked(split)) else {
            return -1;
        };
        let kind = match op {
            0 => Capitalize,
            1 => Kebab,
            2 => Snake,
            3 => Camel,
            4 => Pascal,
            5 => Truncate,
            6 => Trim,
            7 => PadStart,
            8 => PadEnd,
            9 => return i32::from(core.string.equalUnits(text, extra)),
            10 => return i32::from(core.sanitize.logJson(text, amount as usize)),
            _ => return -1,
        };
        if matches!(kind, PadStart | PadEnd) && !extra.is_empty() && amount > 536870888.0 {
            return -1;
        }
        publish(core.string.transform(kind, text, amount as usize, extra))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn format_date(
    len: usize,
    year: i32,
    month: i32,
    day: i32,
    hour: i32,
    minute: i32,
    second: i32,
) -> i32 {
    INPUT.with_borrow(|input| {
        let Some(units) = input.get(..len) else {
            return -1;
        };
        let result = core.time.formatDate(
            [year, month, day, hour, minute, second],
            &String::from_utf16_lossy(units),
        );
        publish(Some(result.encode_utf16().collect()))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn elapsed(ms: f64) -> f64 {
    let (unit, n) = core.time.timeAgo(ms);
    UNIT.set(unit as u8);
    n
}
#[unsafe(no_mangle)]
pub extern "C" fn elapsed_unit() -> u8 {
    UNIT.get()
}

#[unsafe(no_mangle)]
pub extern "C" fn http_check(op: u8, len: usize) -> bool {
    use hai_core::http;
    INPUT.with_borrow(|buf| {
        let Some(input) = buf.get(..len).and_then(|s| String::from_utf16(s).ok()) else {
            return false;
        };
        match op {
            0 => http::endpoint(&input),
            1 => http::token(&input),
            2 => http::origin(&input),
            _ => false,
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn field_op(op: u8, len: usize) -> i32 {
    INPUT.with_borrow(|buf| {
        let Some(units) = buf.get(..len) else {
            return -1;
        };
        let key = String::from_utf16_lossy(units);
        let sanitize = &core.sanitize;
        match op {
            0 => publish(Some(sanitize.normalizeKey(&key).encode_utf16().collect())),
            1 => i32::from(sanitize.matchesNormalized(&key)),
            9 => sanitize.logLevel(&key).map_or(-1, |i| i as i32),
            10 => publish(Some(
                sanitize
                    .redactPath(&key)
                    .join("\0")
                    .encode_utf16()
                    .collect(),
            )),
            11 => i32::from(sanitize.prettyUnavailable(&key)),
            12 => i32::from(sanitize.maskedCredential(&key)),
            5 => i32::from(core.auth.sessionField(&key)),
            6 => i32::from(core.error.validTrace(&key)),
            7 => publish(Some(
                core.i18n.normalizeLocale(&key).encode_utf16().collect(),
            )),
            8 => publish(Some(core.i18n.supported(&key).encode_utf16().collect())),
            2 => i32::from(sanitize.isUrlKey(&key)),
            3 | 4 => i32::from(sanitize.protectedKey(&key, op == 4)),
            _ => -1,
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn permission(split: usize, len: usize) -> bool {
    INPUT.with_borrow(|buf| {
        buf.get(..len)
            .and_then(|s| s.split_at_checked(split))
            .is_some_and(|(required, granted)| core.auth.matchesUnits(required, granted))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn verification_status(status: f64) -> u16 {
    core.auth.verificationStatus(status).unwrap_or_default()
}

#[unsafe(no_mangle)]
pub extern "C" fn message(split: usize, len: usize) -> i32 {
    INPUT.with_borrow(|input| {
        let Some((msg, id)) = input.get(..len).and_then(|s| s.split_at_checked(split)) else {
            return -1;
        };
        let id = String::from_utf16_lossy(id);
        // 消息可能含孤立代理项，原样保留，仅追加 ASCII 后缀。
        let suffix = core.error.formatMessage("", &id);
        let suffix: Vec<_> = suffix.encode_utf16().collect();
        let mut result = msg.to_vec();
        if !suffix.is_empty() && !msg.ends_with(&suffix[1..]) {
            result.extend(suffix);
        }
        publish(Some(result))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn public_error(status: f64) -> u32 {
    let code = core.error.publicStatus(status);
    u32::from(code)
        | (u32::from(core.error.validation(code)) << 16)
        | (u32::from(code >= 500) << 17)
}

#[unsafe(no_mangle)]
pub extern "C" fn pool_options(workers: f64, queued: f64, idle: f64, provided: bool) -> bool {
    core.worker
        .validOptions(workers, queued, provided.then_some(idle))
}
#[unsafe(no_mangle)]
pub extern "C" fn accepts(busy: f64, max: f64, queued: f64, limit: f64) -> bool {
    core.worker
        .accepts(busy as u64, max as u64, queued as u64, limit as u64)
}

#[unsafe(no_mangle)]
pub extern "C" fn validation(len: usize, flags: u8) -> i32 {
    INPUT.with_borrow(|input| {
        let Some(units) = input.get(..len) else {
            return -1;
        };
        let data = String::from_utf16_lossy(units);
        let mut fields = data.splitn(4, '\0');
        let (Some(code), Some(target), Some(format), Some(message)) =
            (fields.next(), fields.next(), fields.next(), fields.next())
        else {
            return -1;
        };
        let Some((key, param)) = core
            .zodValidation
            .message(message, code, target, format, flags)
        else {
            return 0;
        };
        publish(Some(
            key.encode_utf16()
                .chain([0])
                .chain(param.encode_utf16())
                .collect(),
        ))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn log_limit(kind: u8) -> usize {
    core.sanitize.logLimit(kind)
}
