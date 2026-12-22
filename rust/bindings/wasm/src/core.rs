use crate::buffer::{read, write};
use hai_core::{DEFAULT_LENGTH, core};

#[unsafe(no_mangle)]
pub extern "C" fn nano_size() -> usize {
    DEFAULT_LENGTH
}

#[unsafe(no_mangle)]
pub extern "C" fn nano(len: usize) -> bool {
    write(len, |bytes| core.id.encodeNanoId(bytes))
}

#[unsafe(no_mangle)]
pub extern "C" fn uuid() -> bool {
    write(36, |bytes| {
        if let Ok(output) = <&mut [u8; 36]>::try_from(bytes) {
            let mut random = [0; 16];
            random.copy_from_slice(&output[..16]);
            *output = core.id.formatUuid(random);
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn valid_uuid(len: usize) -> bool {
    read(len, |bytes| core.id.isValidUUID(bytes))
}

#[unsafe(no_mangle)]
pub extern "C" fn valid_nano(len: usize, expected: f64) -> bool {
    len as f64 == expected && read(len, |bytes| core.id.isValidNanoId(bytes, len))
}

#[unsafe(no_mangle)]
pub extern "C" fn shared(node: bool, hai: bool, e2e: bool, mock: bool) -> bool {
    core.module.sharedRequired(node, hai, e2e, mock)
}
