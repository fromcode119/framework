//! Starts a guest program as its own user, the way the Node privileged spawner does today
//! (`privileged-spawner.ts`, `guest-launch-command.ts`, `guest-environment.ts`): same uid/gid per guest,
//! an environment holding only the two allocator/mode variables, no stdin, piped output, a process limit
//! the guest cannot raise, an absolute program path, and a plain-slug id. Linux only.

use std::fs;
use std::io;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};

/// The only variables a guest sees: how the C allocator behaves and which build of its libraries loads.
const PASSED_ENV: [&str; 2] = ["MALLOC_ARENA_MAX", "NODE_ENV"];

pub struct GuestSpec<'a> {
    pub id: &'a str,
    pub executable: &'a str,
    pub args: &'a [&'a str],
    pub uid: u32,
    pub gid: u32,
    /// Processes and threads the guest's user may run at once; 0 = no limit set.
    pub max_tasks: u64,
    pub cwd: Option<&'a str>,
}

/// Ids name directories: one that is not a plain slug is refused, not sanitised.
pub fn safe_id(id: &str) -> Result<&str, String> {
    let ok = !id.is_empty()
        && id.len() <= 121
        && id.chars().next().map(|c| c.is_ascii_alphanumeric()).unwrap_or(false)
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-');
    if ok { Ok(id) } else { Err(format!("spawner: refusing guest id \"{id}\"")) }
}

/// An absolute path to an existing regular file; nothing is looked up through PATH.
pub fn native_program(executable: &str) -> Result<&str, String> {
    let path = Path::new(executable);
    if path.is_absolute() && fs::metadata(path).map(|m| m.is_file()).unwrap_or(false) {
        Ok(executable)
    } else {
        Err(format!("spawner: refusing native program \"{executable}\""))
    }
}

/// A guest is never root and never the spawner's own user.
fn check_identity(uid: u32, gid: u32) -> Result<(), String> {
    if uid == 0 || gid == 0 {
        return Err("spawner: a guest never runs as root".into());
    }
    if uid == unsafe { libc::getuid() } {
        return Err("spawner: a guest never shares the spawner's user".into());
    }
    Ok(())
}

/// Starts the guest. Must run as root (the only way to change user); refuses otherwise.
pub fn spawn(spec: &GuestSpec, source_env: &dyn Fn(&str) -> Option<String>) -> Result<Child, String> {
    safe_id(spec.id)?;
    let program = native_program(spec.executable)?;
    check_identity(spec.uid, spec.gid)?;
    if unsafe { libc::geteuid() } != 0 {
        return Err("spawner: not root, so it cannot start a guest as another user".into());
    }
    let mut command = Command::new(program);
    command.args(spec.args).env_clear().stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    for key in PASSED_ENV {
        if let Some(value) = source_env(key).filter(|v| !v.is_empty()) {
            command.env(key, value);
        }
    }
    if let Some(cwd) = spec.cwd {
        command.current_dir(cwd);
    }
    let (uid, gid, max_tasks) = (spec.uid, spec.gid, spec.max_tasks);
    // Between fork and exec, still root: process limit first (a user may only lower it afterwards), then
    // groups, gid, uid in that order (a process that drops uid first can no longer drop gid).
    unsafe {
        command.pre_exec(move || {
            if max_tasks > 0 {
                let limit = libc::rlimit { rlim_cur: max_tasks, rlim_max: max_tasks };
                if libc::setrlimit(libc::RLIMIT_NPROC, &limit) != 0 {
                    return Err(io::Error::last_os_error());
                }
            }
            if libc::setgroups(0, std::ptr::null()) != 0 || libc::setgid(gid) != 0 || libc::setuid(uid) != 0 {
                return Err(io::Error::last_os_error());
            }
            // Nothing the spawner holds open (sockets, files) is inherited: only stdin/out/err survive.
            if libc::syscall(libc::SYS_close_range, 3u32, u32::MAX, 0u32) != 0 {
                let limit = libc::sysconf(libc::_SC_OPEN_MAX).clamp(64, 65536) as i32;
                for fd in 3..limit {
                    libc::close(fd);
                }
            }
            // The guest dies with the process that started it (set after the user change, which would clear it).
            if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL as libc::c_ulong, 0, 0, 0) != 0 {
                return Err(io::Error::last_os_error());
            }
            // Fail closed: root must not come back.
            if libc::setuid(0) == 0 {
                return Err(io::Error::new(io::ErrorKind::PermissionDenied, "could not drop privileges"));
            }
            Ok(())
        });
    }
    command.spawn().map_err(|e| format!("spawner: could not start guest \"{}\": {e}", spec.id))
}

/// `<runtime>/<id>/host` — owner the app, group the guest, 0710: the app listens here and only the guest can walk in.
/// `<runtime>/<id>/guest` — owner the guest, group the app, 0710: the mirror image. Writable dirs become the guest's, 0700.
/// A directory whose ownership cannot be changed (a bind mount that refuses) is reported, not fatal.
pub struct Prepared {
    pub host_dir: std::path::PathBuf,
    pub guest_dir: std::path::PathBuf,
    pub warnings: Vec<String>,
}

pub fn prepare(runtime_dir: &Path, id: &str, guest_uid: u32, guest_gid: u32, app_uid: u32, app_gid: u32, writable: &[&Path]) -> Result<Prepared, String> {
    use std::os::unix::fs::{chown, PermissionsExt};
    safe_id(id)?;
    let mut warnings = Vec::new();
    let base = runtime_dir.join(id);
    let host_dir = base.join("host");
    let guest_dir = base.join("guest");
    let make = |dir: &Path, mode: u32| fs::create_dir_all(dir).and_then(|_| fs::set_permissions(dir, fs::Permissions::from_mode(mode))).map_err(|e| format!("spawner: {}: {e}", dir.display()));
    make(runtime_dir, 0o711)?;
    make(&base, 0o711)?;
    let mut own = |dir: &Path, uid: u32, gid: u32, mode: u32| -> Result<(), String> {
        fs::create_dir_all(dir).map_err(|e| format!("spawner: {}: {e}", dir.display()))?;
        match chown(dir, Some(uid), Some(gid)).and_then(|_| fs::set_permissions(dir, fs::Permissions::from_mode(mode))) {
            Ok(()) => {}
            Err(e) => warnings.push(format!("could not own {} as {uid}:{gid}: {e}", dir.display())),
        }
        Ok(())
    };
    own(&host_dir, app_uid, guest_gid, 0o710)?;
    own(&guest_dir, guest_uid, app_gid, 0o710)?;
    for dir in writable {
        own(dir, guest_uid, guest_gid, 0o700)?;
    }
    Ok(Prepared { host_dir, guest_dir, warnings })
}

/// Resident memory (MB) and CPU ticks summed over every process of a user, from `/proc`.
pub fn usage_of_user(uid: u32) -> (f64, u64) {
    let mut rss_kb = 0u64;
    let mut ticks = 0u64;
    for pid in pids_of(uid) {
        if let Ok(status) = fs::read_to_string(format!("/proc/{pid}/status")) {
            rss_kb += status.lines().find_map(|l| l.strip_prefix("VmRSS:")).and_then(|v| v.split_whitespace().next()).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
        }
        if let Ok(stat) = fs::read_to_string(format!("/proc/{pid}/stat")) {
            // Fields start after the LAST ')': the command name may hold spaces or parentheses.
            if let Some(rest) = stat.rfind(')').map(|i| &stat[i + 2..]) {
                let f: Vec<&str> = rest.split(' ').collect();
                ticks += f.get(11).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0) + f.get(12).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
            }
        }
    }
    (rss_kb as f64 / 1024.0, ticks)
}

pub fn pids_of(uid: u32) -> Vec<u32> {
    let mut pids = Vec::new();
    if let Ok(entries) = fs::read_dir("/proc") {
        for entry in entries.flatten() {
            let Some(pid) = entry.file_name().to_str().and_then(|n| n.parse::<u32>().ok()) else { continue };
            let owner = fs::read_to_string(format!("/proc/{pid}/status")).ok().and_then(|s| s.lines().find_map(|l| l.strip_prefix("Uid:").and_then(|v| v.split_whitespace().next()).and_then(|v| v.parse::<u32>().ok())));
            if owner == Some(uid) {
                pids.push(pid);
            }
        }
    }
    pids
}

/// Every process running as a guest's own user. Never root or the spawner's user: a guest uid is only a guest.
pub fn kill_user(uid: u32) {
    if uid == 0 || uid == unsafe { libc::getuid() } {
        return;
    }
    for pid in pids_of(uid) {
        unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    }
}

/// One watchdog sample: the user's resident memory against its limit. Returns the reason on a breach and
/// stops every process of that user.
pub fn enforce_memory(uid: u32, memory_mb: f64) -> Option<String> {
    if !(memory_mb > 0.0) {
        return None;
    }
    let (rss, _) = usage_of_user(uid);
    if rss > memory_mb {
        kill_user(uid);
        return Some(format!("used {} MB of memory; the limit for this guest is {} MB", rss.round(), memory_mb));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::time::Duration;

    const GUEST_UID: u32 = 20123;
    const GUEST_GID: u32 = 20123;

    fn is_root() -> bool {
        unsafe { libc::geteuid() == 0 }
    }

    fn run(spec: &GuestSpec, env: &dyn Fn(&str) -> Option<String>) -> String {
        let mut child = spawn(spec, env).unwrap();
        let mut out = String::new();
        child.stdout.take().unwrap().read_to_string(&mut out).unwrap();
        child.wait().unwrap();
        out
    }

    fn sh(script: &'static str, max_tasks: u64) -> GuestSpec<'static> {
        GuestSpec { id: "theme-render.1", executable: "/bin/sh", args: Box::leak(Box::new(["-c", script])), uid: GUEST_UID, gid: GUEST_GID, max_tasks, cwd: Some("/") }
    }

    #[test]
    fn refuses_a_guest_that_is_root_or_has_a_bad_id_or_program() {
        assert!(check_identity(0, 20000).is_err());
        assert!(check_identity(20000, 0).is_err());
        assert!(safe_id("../etc").is_err());
        assert!(safe_id("a b").is_err());
        assert!(safe_id("plugin-x.12").is_ok());
        assert!(native_program("sh").is_err());
        assert!(native_program("/nonexistent/x").is_err());
        assert!(native_program("/bin/sh").is_ok());
    }

    #[test]
    fn refuses_to_start_when_not_root() {
        if is_root() { return; }
        let error = spawn(&sh("true", 0), &|_| None).unwrap_err();
        assert!(error.contains("not root"), "{error}");
    }

    #[test]
    fn a_guest_runs_as_its_own_user_with_no_groups() {
        if !is_root() { return; }
        let out = run(&sh("id -u; id -g; id -G; grep -E '^Uid:' /proc/self/status", 0), &|_| None);
        let lines: Vec<&str> = out.lines().collect();
        assert_eq!(lines[0], GUEST_UID.to_string());
        assert_eq!(lines[1], GUEST_GID.to_string());
        assert_eq!(lines[2], GUEST_GID.to_string(), "no supplementary groups");
        assert_eq!(lines[3].split_whitespace().skip(1).collect::<Vec<_>>(), vec![GUEST_UID.to_string(); 4], "real, effective, saved and fs uid all dropped");
    }

    #[test]
    fn a_guest_sees_only_the_two_passed_variables() {
        if !is_root() { return; }
        std::env::set_var("DATABASE_URL", "postgres://secret");
        let source = |key: &str| match key {
            "MALLOC_ARENA_MAX" => Some("2".to_string()),
            "NODE_ENV" => Some("production".to_string()),
            _ => std::env::var(key).ok(),
        };
        let mut seen: Vec<String> = run(&sh("/usr/bin/env", 0), &source).lines().map(str::to_string).filter(|l| !l.starts_with("PWD=") && !l.starts_with("SHLVL=") && !l.starts_with("_=")).collect();
        seen.sort();
        assert_eq!(seen, vec!["MALLOC_ARENA_MAX=2".to_string(), "NODE_ENV=production".to_string()]);
    }

    #[test]
    fn the_process_limit_is_set_and_the_guest_cannot_raise_it() {
        if !is_root() { return; }
        let out = run(&sh("grep 'Max processes' /proc/self/limits", 64), &|_| None);
        assert!(out.split_whitespace().filter(|w| *w == "64").count() == 2, "soft and hard are 64: {out}");
        let raised = run(&sh("ulimit -u 1000000 2>/dev/null && echo raised || echo refused", 64), &|_| None);
        assert_eq!(raised.trim(), "refused");
    }

    #[test]
    fn stdin_is_closed_and_no_descriptor_is_inherited() {
        if !is_root() { return; }
        // Leave descriptors open in the spawner; the guest must not see them.
        let leaked = std::fs::File::open("/etc/hostname").unwrap();
        let _duplicate = unsafe { libc::dup(std::os::unix::io::AsRawFd::as_raw_fd(&leaked)) };
        let out = run(&sh("ls -l /proc/self/fd", 0), &|_| None);
        let entries: Vec<&str> = out.lines().filter(|l| l.contains(" -> ")).collect();
        // 0 -> /dev/null, 1 and 2 -> pipes. Descriptors 3 and up may be the emulator's or the interpreter's own
        // (this runs under x86 emulation on a Mac); none may be one the spawner held.
        assert!(entries.iter().any(|l| l.contains(" 0 -> /dev/null")), "stdin is /dev/null: {out}");
        assert!(!out.contains("hostname"), "a descriptor of the spawner leaked: {out}");
        assert!(entries.iter().filter(|l| l.contains(" 1 -> pipe") || l.contains(" 2 -> pipe")).count() == 2, "{out}");
    }

    #[test]
    fn the_watchdog_kills_every_process_of_a_guest_over_its_memory_limit() {
        if !is_root() { return; }
        let mut child = spawn(&sh("sleep 30 & sleep 30 & wait", 0), &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert!(pids_of(GUEST_UID).len() >= 3);
        assert!(enforce_memory(GUEST_UID, 0.0001).is_some());
        assert!(!child.wait().unwrap().success());
        std::thread::sleep(Duration::from_millis(300));
        assert!(pids_of(GUEST_UID).is_empty(), "every process of the user is gone");
        let mut calm = spawn(&sh("sleep 2", 0), &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert!(enforce_memory(GUEST_UID, 4096.0).is_none(), "under the limit nothing is killed");
        calm.kill().ok();
        calm.wait().ok();
    }

    #[test]
    fn kill_user_never_touches_root_or_the_own_user() {
        let mut mine = Command::new("/bin/sleep").arg("5").spawn().unwrap();
        let own = unsafe { libc::getuid() };
        kill_user(0);
        kill_user(own);
        std::thread::sleep(Duration::from_millis(100));
        assert!(mine.try_wait().unwrap().is_none(), "the own user's process is still running");
        mine.kill().ok();
        mine.wait().ok();
    }
}
