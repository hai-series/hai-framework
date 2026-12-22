//! 仅交换临时对象编号、位置和随机数，不复制业务对象。
use hai_core::core;
use std::cell::RefCell;

thread_local! {
    static IDS: RefCell<Vec<u32>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(no_mangle)]
pub extern "C" fn array_reserve(len: usize) -> *mut u32 {
    IDS.with_borrow_mut(|buf| {
        if len > buf.len() {
            if buf.try_reserve(len - buf.len()).is_err() {
                return std::ptr::null_mut();
            }
            buf.resize(len, 0);
        }
        buf.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn array_op(op: u8, split: usize, len: usize) -> i32 {
    IDS.with_borrow_mut(|buffer| {
        if op == 0 {
            return buffer
                .get_mut(..len)
                .and_then(|ids| core.array.uniquePositions(ids))
                .map_or(-1, |v| v as i32);
        }
        let Some((left, right)) = buffer.get(..len).and_then(|s| s.split_at_checked(split)) else {
            return -1;
        };
        let array = &core.array;
        let output = match op {
            1..=2 => {
                let Some(result) = array.selectIndices(left, right, Some(op == 1)) else {
                    return -1;
                };
                result
            }
            3 => {
                let indices: Vec<u32> = (0..left.len() as u32).collect();
                let mut rng = left.iter();
                array.shuffleWith(&indices, || *rng.next().unwrap_or(&0))
            }
            4 => {
                let indices: Vec<u32> = (0..left.len() as u32).collect();
                let mut result = Vec::new();
                for (key, positions) in array.groupBy(&indices, |i| left[*i as usize]) {
                    result.extend([key, positions.len() as u32]);
                    result.extend(positions);
                }
                result
            }
            5 => core.sanitize.secretOrder(left),
            6 => {
                let values: Vec<_> = left
                    .iter()
                    .enumerate()
                    .map(|(i, &flag)| (flag != 0).then_some(i as u32))
                    .collect();
                array.compact(&values)
            }
            _ => return -1,
        };
        let n = output.len();
        *buffer = output;
        n as i32
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn array_result() -> *const u32 {
    IDS.with_borrow(|buf| buf.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn chunk_count(len: usize, size: f64) -> usize {
    core.array.chunkCount(len, size)
}
