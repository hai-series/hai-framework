/// 未传长度时生成的字符数。
pub const DEFAULT_LENGTH: usize = 21;
const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

/// 使用系统随机源生成 ID。与 Node 一致，随机源不可用时停止生成，不降低随机性。
pub struct Id;

#[allow(non_snake_case)]
#[cfg(not(target_arch = "wasm32"))]
impl Id {
    /// 生成 URL 安全的 nanoid。传 None 使用默认长度 21。
    pub fn generate(&self, length: impl Into<Option<usize>>) -> String {
        self.withPrefix("", length)
    }

    /// 生成 10 字符短 ID。
    pub fn short(&self) -> String {
        self.generate(10)
    }

    /// 为生成的随机部分添加前缀，长度只计算随机部分。
    pub fn withPrefix(&self, prefix: &str, length: impl Into<Option<usize>>) -> String {
        let length = length.into().unwrap_or(DEFAULT_LENGTH);
        let mut bytes = Vec::from(prefix);
        let start = bytes.len();
        bytes.resize(start + length, 0);
        let suffix = &mut bytes[start..];
        getrandom::fill(suffix).expect("OS random source unavailable");
        self.encodeNanoId(suffix);
        String::from_utf8(bytes).expect("UTF-8 prefix with ASCII suffix")
    }

    /// 生成 trace- 前缀的跟踪 ID。
    pub fn trace(&self) -> String {
        self.withPrefix("trace-", None)
    }

    /// 生成 req- 前缀的请求 ID。
    pub fn request(&self) -> String {
        self.withPrefix("req-", None)
    }

    /// 生成标准 UUID v4。
    pub fn uuid(&self) -> String {
        let mut bytes = [0u8; 16];
        getrandom::fill(&mut bytes).expect("OS random source unavailable");
        String::from_utf8(self.formatUuid(bytes).to_vec()).expect("ASCII UUID")
    }
}

#[allow(non_snake_case)]
impl Id {
    /// 将安全随机字节原地映射到 URL 安全字母表。每个字符恰好对应四个字节值。
    pub fn encodeNanoId(&self, bytes: &mut [u8]) {
        for byte in bytes {
            *byte = ALPHABET[usize::from(*byte & 63)];
        }
    }

    /// 由系统或 Web Crypto 提供随机字节。格式化时设置 v4 版本和变体位。
    pub fn formatUuid(&self, mut bytes: [u8; 16]) -> [u8; 36] {
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        let mut id = [b'-'; 36];
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let mut digits = bytes
            .into_iter()
            .flat_map(|b| [HEX[usize::from(b >> 4)], HEX[usize::from(b & 15)]]);
        for (i, output) in id.iter_mut().enumerate() {
            if !matches!(i, 8 | 13 | 18 | 23)
                && let Some(digit) = digits.next()
            {
                *output = digit;
            }
        }
        id
    }

    /// 校验 UUID v4，接受大小写十六进制。
    pub fn isValidUUID(&self, value: impl AsRef<[u8]>) -> bool {
        let value = value.as_ref();
        // 先核对固定位置，再按连续段校验十六进制，避免逐字节判断分隔符位置。
        if value.len() != 36
            || value[8] != b'-'
            || value[13] != b'-'
            || value[18] != b'-'
            || value[23] != b'-'
            || value[14] != b'4'
            || !matches!(value[19], b'8' | b'9' | b'a' | b'b' | b'A' | b'B')
        {
            return false;
        }
        const HEX: [bool; 256] = {
            let mut table = [false; 256];
            let mut i = 0;
            while i < 256 {
                table[i] = (i as u8).is_ascii_hexdigit();
                i += 1;
            }
            table
        };
        let valid = |b: &u8| HEX[*b as usize];
        value[..8].iter().all(valid)
            && value[9..13].iter().all(valid)
            && value[15..18].iter().all(valid)
            && value[20..23].iter().all(valid)
            && value[24..].iter().all(valid)
    }

    /// 校验 nanoid 长度及字符集。
    pub fn isValidNanoId(&self, value: impl AsRef<[u8]>, length: impl Into<Option<usize>>) -> bool {
        let value = value.as_ref();
        value.len() == length.into().unwrap_or(DEFAULT_LENGTH)
            && value
                .iter()
                .all(|&b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    }
}
