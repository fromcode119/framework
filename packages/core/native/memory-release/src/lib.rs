//! `release()`: gives the memory the C allocator holds free back to the system (glibc's `malloc_trim`).
//!
//! Node offers no way to ask for it. glibc returns freed memory by itself only from the top of a heap, so one small
//! live block keeps everything freed below it resident: loading a large bundle left tens of megabytes this way.
//! The Node-API calls below are the few this needs, declared by hand: no dependency, and one binary for every Node.

use std::ffi::{c_char, c_int, c_void};
use std::ptr::null_mut;

type Env = *mut c_void;
type Value = *mut c_void;
type Callback = unsafe extern "C" fn(Env, *mut c_void) -> Value;

extern "C" {
    fn napi_create_function(env: Env, name: *const c_char, length: usize, call: Callback, data: *mut c_void, result: *mut Value) -> c_int;
    fn napi_set_named_property(env: Env, object: Value, name: *const c_char, value: Value) -> c_int;
    fn napi_get_boolean(env: Env, value: bool, result: *mut Value) -> c_int;
    fn malloc_trim(pad: usize) -> c_int;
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
    let mut function = null_mut();
    if napi_create_function(env, c"release".as_ptr(), 7, release, null_mut(), &mut function) == 0 {
        napi_set_named_property(env, exports, c"release".as_ptr(), function);
    }
    exports
}
