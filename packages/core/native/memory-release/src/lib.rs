//! `release()`: gives the memory the C allocator holds free back to the system (glibc's `malloc_trim`).
//!
//! `set_aside()`, `settle()`, `bring_back()`: move what this process holds to swap and back, while it goes on
//! running. The first starts writing it out; the kernel still keeps the written pages, as a cache. `settle()`, once
//! they are written, maps them again and gives them up a second time: now they are clean and leave memory at once.
//! `bring_back()` asks for all of them together, so a process that is needed again waits for one long read and not
//! for thousands of short ones. Without swap, or on a kernel that does not know the advice, nothing happens.
//!
//! Node offers no way to ask for it. glibc returns freed memory by itself only from the top of a heap, so one small
//! live block keeps everything freed below it resident: loading a large bundle left tens of megabytes this way.
//! The Node-API calls below are the few this needs, declared by hand: no dependency, and one binary for every Node.

use std::ffi::{c_char, c_int, c_void, CStr};
use std::ptr::null_mut;

type Env = *mut c_void;
type Value = *mut c_void;
type Callback = unsafe extern "C" fn(Env, *mut c_void) -> Value;

extern "C" {
    fn napi_create_function(env: Env, name: *const c_char, length: usize, call: Callback, data: *mut c_void, result: *mut Value) -> c_int;
    fn napi_set_named_property(env: Env, object: Value, name: *const c_char, value: Value) -> c_int;
    fn napi_get_boolean(env: Env, value: bool, result: *mut Value) -> c_int;
    fn malloc_trim(pad: usize) -> c_int;
    fn madvise(address: *mut c_void, length: usize, advice: c_int) -> c_int;
}

// From <linux/mman.h>.
const MADV_WILLNEED: c_int = 3;
const MADV_PAGEOUT: c_int = 21;
const MADV_POPULATE_READ: c_int = 22;

/// The process's own private memory: not the files it maps, its stack or the kernel's pages.
fn own_memory(maps: &str) -> impl Iterator<Item = (usize, usize)> + '_ {
    maps.lines().filter_map(|line| {
        let mut fields = line.split_whitespace();
        let (range, access) = (fields.next()?, fields.next()?);
        let name = fields.nth(3).unwrap_or("");
        let own = access.ends_with('p') && !access.starts_with("---") && (name.is_empty() || name == "[heap]" || name.starts_with("[anon"));
        let (start, end) = range.split_once('-')?;
        let (start, end) = (usize::from_str_radix(start, 16).ok()?, usize::from_str_radix(end, 16).ok()?);
        own.then_some((start, end - start))
    })
}

/// None of this advice changes what the memory holds; a range that is gone by now is refused and skipped.
unsafe fn advise(advice: &[c_int]) {
    let maps = std::fs::read_to_string("/proc/self/maps").unwrap_or_default();
    for advice in advice {
        for (start, length) in own_memory(&maps) {
            madvise(start as *mut c_void, length, *advice);
        }
    }
}

unsafe extern "C" fn set_aside(_env: Env, _info: *mut c_void) -> Value {
    advise(&[MADV_PAGEOUT]);
    null_mut()
}

unsafe extern "C" fn settle(_env: Env, _info: *mut c_void) -> Value {
    advise(&[MADV_POPULATE_READ, MADV_PAGEOUT]);
    null_mut()
}

unsafe extern "C" fn bring_back(_env: Env, _info: *mut c_void) -> Value {
    advise(&[MADV_WILLNEED]);
    null_mut()
}

/// True when any memory went back to the system.
unsafe extern "C" fn release(env: Env, _info: *mut c_void) -> Value {
    let mut answer = null_mut();
    napi_get_boolean(env, malloc_trim(0) != 0, &mut answer);
    answer
}

/// Node calls this when it loads the addon.
///
/// # Safety
/// Called by Node with a live environment and the module's `exports`.
#[no_mangle]
pub unsafe extern "C" fn napi_register_module_v1(env: Env, exports: Value) -> Value {
    let functions: [(&CStr, Callback); 4] = [(c"release", release), (c"setAside", set_aside), (c"settle", settle), (c"bringBack", bring_back)];
    for (name, call) in functions {
        let mut function = null_mut();
        if napi_create_function(env, name.as_ptr(), name.count_bytes(), call, null_mut(), &mut function) == 0 {
            napi_set_named_property(env, exports, name.as_ptr(), function);
        }
    }
    exports
}
