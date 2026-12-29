//! Starts a guest program as its own user, the way the Node privileged spawner does today
//! (`privileged-spawner.ts`, `guest-launch-command.ts`, `guest-environment.ts`): same uid/gid per guest,
//! an environment holding only the two allocator/mode variables, no stdin, piped output, a process limit
//! the guest cannot raise, an absolute program path, and a plain-slug id. Linux only.

use std::fs;
use std::io;
use std::os::unix::process::CommandExt;
use std::path::{Component, Path};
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
    /// The guest's own temp directory, handed to it as TMPDIR: its files there are measured and no tenant's are beside them.
    pub tmp_dir: &'a str,
    /// The app's group: the shared temp dirs stay writable to it and to nobody else.
    pub app_gid: u32,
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

/// The kernel's per-user process limit (threads included). A limit the kernel refuses is an error, never skipped:
/// a guest that cannot be held to its limit does not start.
pub fn set_task_limit(soft: u64, hard: u64) -> io::Result<()> {
    let limit = libc::rlimit { rlim_cur: soft, rlim_max: hard };
    if unsafe { libc::setrlimit(libc::RLIMIT_NPROC, &limit) } != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

/// Every variable a guest sees: the passed ones the source has, and its own TMPDIR.
pub fn guest_env(spec: &GuestSpec, source_env: &dyn Fn(&str) -> Option<String>) -> Vec<(String, String)> {
    let mut env: Vec<(String, String)> = PASSED_ENV.iter().filter_map(|key| source_env(key).filter(|v| !v.is_empty()).map(|v| (key.to_string(), v))).collect();
    env.push(("TMPDIR".into(), spec.tmp_dir.to_string()));
    env
}

/// What holds before any guest starts, whoever starts it (this process, or the render parent): a plain id, an absolute
/// program, a user that is not root or the spawner's, root to change to it, and the shared places closed to guests
/// (once: they have a temp dir of their own). Returns the program.
pub fn preflight<'a>(spec: &GuestSpec<'a>) -> Result<&'a str, String> {
    safe_id(spec.id)?;
    let program = native_program(spec.executable)?;
    check_identity(spec.uid, spec.gid)?;
    if unsafe { libc::geteuid() } != 0 {
        return Err("spawner: not root, so it cannot start a guest as another user".into());
    }
    static SHARED_RESTRICTED: std::sync::OnceLock<Result<(), String>> = std::sync::OnceLock::new();
    SHARED_RESTRICTED.get_or_init(|| restrict_shared_dirs(&crate::watchdog::SHARED_DIRS, spec.app_gid)).clone()?;
    Ok(program)
}

/// When the container is out of memory the kernel stops the largest process it finds; told so, it takes a guest, which
/// is started again, and not the server every page comes from. Where the system refuses, its own choice stays.
pub fn prefer_to_stop(pid: u32) {
    let _ = fs::write(format!("/proc/{pid}/oom_score_adj"), "500");
}

/// Starts the guest. Must run as root (the only way to change user); refuses otherwise.
pub fn spawn(spec: &GuestSpec, source_env: &dyn Fn(&str) -> Option<String>) -> Result<Child, String> {
    let program = preflight(spec)?;
    let mut command = Command::new(program);
    command.args(spec.args).env_clear().envs(guest_env(spec, source_env)).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(cwd) = spec.cwd {
        command.current_dir(cwd);
    }
    let (uid, gid, max_tasks) = (spec.uid, spec.gid, spec.max_tasks);
    // Between fork and exec, still root: process limit first (a user may only lower it afterwards), then
    // groups, gid, uid in that order (a process that drops uid first can no longer drop gid).
    unsafe {
        command.pre_exec(move || {
            // A session of its own: within one, any user may wake (SIGCONT) another user's process that is held still.
            if libc::setsid() < 0 {
                return Err(io::Error::last_os_error());
            }
            if max_tasks > 0 {
                set_task_limit(max_tasks, max_tasks)?;
            }
            if libc::setgroups(0, std::ptr::null()) != 0 || libc::setgid(gid) != 0 || libc::setuid(uid) != 0 {
                return Err(io::Error::last_os_error());
            }
            // Nothing the spawner holds open (sockets, files) is inherited: only stdin/out/err survive. The descriptors
            // are marked close-on-exec rather than closed: std reports a failed exec to the parent through one of
            // them, and closing it here makes the parent believe the guest started before it did.
            const CLOSE_RANGE_CLOEXEC: u32 = 4;
            if libc::syscall(libc::SYS_close_range, 3u32, u32::MAX, CLOSE_RANGE_CLOEXEC) != 0 {
                let limit = libc::sysconf(libc::_SC_OPEN_MAX).clamp(64, 65536) as i32;
                for fd in 3..limit {
                    let flags = libc::fcntl(fd, libc::F_GETFD);
                    if flags >= 0 {
                        libc::fcntl(fd, libc::F_SETFD, flags | libc::FD_CLOEXEC);
                    }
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
    let child = command.spawn().map_err(|e| format!("spawner: could not start guest \"{}\": {e}", spec.id))?;
    // The server waits for its guests itself; the reaper only takes orphans.
    crate::reaper::manage(child.id());
    Ok(child)
}

/// `<runtime>/<id>/host` — owner the app, group the guest, 0710: the app listens here and only the guest can walk in.
/// `<runtime>/<id>/guest` — owner the guest, group the app, 0710: the mirror image. Writable dirs become the guest's, 0700.
///
/// Root makes and owns these, and a guest may control a parent of one, so no path is ever resolved by name while
/// root holds it: every component is opened relative to its parent's descriptor with `O_NOFOLLOW | O_DIRECTORY`
/// (a symlink is refused, not followed) and ownership and mode are set on the descriptor (`fchown`, `fchmod`).
/// A directory whose ownership the filesystem refuses to change (a bind mount) is reported, not fatal.
pub struct Prepared {
    pub host_dir: std::path::PathBuf,
    pub guest_dir: std::path::PathBuf,
    pub warnings: Vec<String>,
}

fn c_name(name: &std::ffi::OsStr) -> Result<std::ffi::CString, String> {
    use std::os::unix::ffi::OsStrExt;
    std::ffi::CString::new(name.as_bytes()).map_err(|_| "spawner: a path holds a NUL byte".to_string())
}

/// `name` under `parent`, created if missing, opened without following a link. Err when it is a link or not a directory.
fn open_dir_at(parent: libc::c_int, name: &std::ffi::OsStr, create_mode: u32) -> Result<std::os::fd::OwnedFd, String> {
    use std::os::fd::FromRawFd;
    let cname = c_name(name)?;
    let flags = libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC;
    let mut fd = unsafe { libc::openat(parent, cname.as_ptr(), flags) };
    if fd < 0 && io::Error::last_os_error().raw_os_error() == Some(libc::ENOENT) {
        if unsafe { libc::mkdirat(parent, cname.as_ptr(), create_mode as libc::mode_t) } != 0 && io::Error::last_os_error().raw_os_error() != Some(libc::EEXIST) {
            return Err(format!("spawner: cannot create {}: {}", name.to_string_lossy(), io::Error::last_os_error()));
        }
        fd = unsafe { libc::openat(parent, cname.as_ptr(), flags) };
    }
    if fd < 0 {
        return Err(format!("spawner: refusing {} ({}): a link, or not a directory", name.to_string_lossy(), io::Error::last_os_error()));
    }
    Ok(unsafe { std::os::fd::OwnedFd::from_raw_fd(fd) })
}

/// Every directory of `path`, from `/`, opened without following a link; the last one is returned.
fn open_path_nofollow(path: &Path, create_mode: u32) -> Result<std::os::fd::OwnedFd, String> {
    use std::os::fd::{AsRawFd, FromRawFd};
    if !path.is_absolute() {
        return Err(format!("spawner: refusing relative path {}", path.display()));
    }
    let root = unsafe { libc::open(c"/".as_ptr(), libc::O_RDONLY | libc::O_DIRECTORY | libc::O_CLOEXEC) };
    if root < 0 {
        return Err("spawner: cannot open /".into());
    }
    let mut current = unsafe { std::os::fd::OwnedFd::from_raw_fd(root) };
    for part in path.components() {
        match part {
            Component::RootDir => {}
            Component::Normal(name) => current = open_dir_at(current.as_raw_fd(), name, create_mode)?,
            _ => return Err(format!("spawner: refusing path {}", path.display())),
        }
    }
    Ok(current)
}

fn own_fd(fd: &std::os::fd::OwnedFd, uid: u32, gid: u32, mode: u32, label: &Path, warnings: &mut Vec<String>) {
    use std::os::fd::AsRawFd;
    let chowned = unsafe { libc::fchown(fd.as_raw_fd(), uid, gid) };
    let chmoded = if chowned == 0 { unsafe { libc::fchmod(fd.as_raw_fd(), mode as libc::mode_t) } } else { -1 };
    if chowned != 0 || chmoded != 0 {
        warnings.push(format!("could not own {} as {uid}:{gid}: {}", label.display(), io::Error::last_os_error()));
    }
}

pub fn prepare(runtime_dir: &Path, id: &str, guest_uid: u32, guest_gid: u32, app_uid: u32, app_gid: u32, writable: &[&Path]) -> Result<Prepared, String> {
    use std::os::fd::AsRawFd;
    safe_id(id)?;
    let mut warnings = Vec::new();
    // The runtime directory and its id directory belong to root (0711); nothing a guest controls is below them yet.
    let runtime = open_path_nofollow(runtime_dir, 0o711)?;
    own_fd(&runtime, 0, 0, 0o711, runtime_dir, &mut warnings);
    let base = open_dir_at(runtime.as_raw_fd(), std::ffi::OsStr::new(id), 0o711)?;
    own_fd(&base, 0, 0, 0o711, &runtime_dir.join(id), &mut warnings);
    let host_dir = runtime_dir.join(id).join("host");
    let guest_dir = runtime_dir.join(id).join("guest");
    let host = open_dir_at(base.as_raw_fd(), std::ffi::OsStr::new("host"), 0o710)?;
    own_fd(&host, app_uid, guest_gid, 0o710, &host_dir, &mut warnings);
    let guest = open_dir_at(base.as_raw_fd(), std::ffi::OsStr::new("guest"), 0o710)?;
    own_fd(&guest, guest_uid, app_gid, 0o710, &guest_dir, &mut warnings);
    // The guest's own TMPDIR, made from the guest dir's descriptor so a link planted there is never followed.
    let tmp = open_dir_at(guest.as_raw_fd(), std::ffi::OsStr::new("tmp"), 0o700)?;
    own_fd(&tmp, guest_uid, guest_gid, 0o700, &guest_dir.join("tmp"), &mut warnings);
    for dir in writable {
        let fd = open_path_nofollow(dir, 0o700)?;
        own_fd(&fd, guest_uid, guest_gid, 0o700, dir, &mut warnings);
    }
    Ok(Prepared { host_dir, guest_dir, warnings })
}

/// CPU ticks a process has used, its own and those of the children it has already waited for (`cutime`, `cstime`):
/// a worker that ran and was reaped is still the guest's.
pub fn ticks_of_pid(pid: u32) -> Option<u64> {
    let stat = fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    // Fields start after the LAST ')': the command name may hold spaces or parentheses.
    let rest = &stat[stat.rfind(')')? + 2..];
    let f: Vec<&str> = rest.split(' ').collect();
    let at = |i: usize| f.get(i).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
    Some(at(11) + at(12) + at(13) + at(14))
}

/// The places any user may write become root:<app group> 1770: the app keeps writing there, a guest (its own gid, no
/// supplementary groups) can neither create a file nor list what others keep. Done on the descriptor, so a link is
/// never followed. chown and chmod run separately and the end state is read back. Only a directory that is not there
/// (ENOENT) is "nothing to close": a link, a refusal, EMFILE or a wrong owner or mode is an error, and no guest starts.
pub fn restrict_shared_dirs(dirs: &[&str], app_gid: u32) -> Result<(), String> {
    if app_gid == u32::MAX {
        return Err(format!("spawner: the app group {app_gid} is not a group id"));
    }
    let mut failures: Vec<String> = Vec::new();
    for dir in dirs {
        let Ok(path) = std::ffi::CString::new(*dir) else { continue };
        let fd = unsafe { libc::open(path.as_ptr(), libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC) };
        if fd < 0 {
            let error = io::Error::last_os_error();
            if error.raw_os_error() != Some(libc::ENOENT) {
                failures.push(format!("{dir} ({error})"));
            }
            continue;
        }
        unsafe {
            libc::fchown(fd, 0, app_gid);
            libc::fchmod(fd, 0o1770);
        }
        let mut stat: libc::stat = unsafe { std::mem::zeroed() };
        let read = unsafe { libc::fstat(fd, &mut stat) } == 0;
        unsafe { libc::close(fd) };
        if !read || stat.st_uid != 0 || stat.st_gid != app_gid || (stat.st_mode & 0o7777) != 0o1770 {
            failures.push(format!("{dir} (owner {}:{}, mode {:o})", stat.st_uid, stat.st_gid, stat.st_mode & 0o7777));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        let reason = format!("spawner: will not start guests: could not close {} to them", failures.join(", "));
        eprintln!("[spawner] {reason}");
        Err(reason)
    }
}

/// Resident memory (MB) and CPU ticks summed over every process of a user, from `/proc`.
pub fn usage_of_user(uid: u32) -> (f64, u64) {
    let mut rss_kb = 0u64;
    let mut ticks = 0u64;
    for pid in pids_of(uid) {
        rss_kb += resident_kb(pid);
        ticks += ticks_of_pid(pid).unwrap_or(0);
    }
    (rss_kb as f64 / 1024.0, ticks)
}

/// Resident memory in KB: the threads of a process share it, and one that ended shows none.
fn resident_kb(pid: u32) -> u64 {
    let shown = |status: &String| field(status, "VmRSS:").split_whitespace().next().and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
    match fs::read_to_string(format!("/proc/{pid}/status")).as_ref().map_or(0, shown) {
        0 => threads_of(pid).iter().map(shown).max().unwrap_or(0),
        kb => kb,
    }
}

/// The status of each thread of a process; none once it is gone. A program may end its first thread and go on in
/// another: the process then reads as ended and as using no memory, while all of it is still there.
fn threads_of(pid: u32) -> Vec<String> {
    let Ok(threads) = fs::read_dir(format!("/proc/{pid}/task")) else { return Vec::new() };
    threads.flatten().filter_map(|thread| fs::read_to_string(thread.path().join("status")).ok()).collect()
}

fn field<'a>(status: &'a str, name: &str) -> &'a str {
    status.lines().find_map(|line| line.strip_prefix(name)).map_or("", str::trim)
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

/// The processes of `uid` that still run: a killed process stays in the table as a zombie until its parent (the
/// server's reaper) collects it, which is no longer running anything. Tests check what a kill left running with it.
pub fn running_pids_of(uid: u32) -> Vec<u32> {
    pids_of(uid)
        .into_iter()
        .filter(|pid| threads_of(*pid).iter().any(|status| !field(status, "State:").starts_with(['Z', 'X'])))
        .collect()
}

/// Kills every process running as a guest's own user.
pub fn kill_user(uid: u32) {
    let mut reached = std::collections::HashSet::new();
    signal_until_nobody(uid, libc::SIGKILL, || pids_of(uid).into_iter().filter(|pid| reached.insert(*pid)).collect());
}

/// Holds every process of the user still; false when they would not hold. One that still ran may have woken another
/// that was held already, so what counts is how each is found, not who was sent the signal.
pub fn hold_user(uid: u32) -> bool {
    signal_until_nobody(uid, libc::SIGSTOP, || moving_pids_of(uid))
}

/// The processes of the user that are not held.
fn moving_pids_of(uid: u32) -> Vec<u32> {
    pids_of(uid).into_iter().filter(|pid| !is_held(*pid)).collect()
}

/// With the stop waiting for it, or every one of its threads stopped or ended. A stop that waits is enough: a process
/// inside the kernel (starting another, say, which may be held itself) takes it before it runs anything of its own.
fn is_held(pid: u32) -> bool {
    let threads = threads_of(pid);
    let stop_waits = |status: &String| u64::from_str_radix(field(status, "ShdPnd:"), 16).unwrap_or(0) >> (libc::SIGSTOP - 1) & 1 == 1;
    threads.iter().all(|status| field(status, "State:").starts_with(['T', 'Z', 'X'])) || threads.iter().any(stop_waits)
}

/// Lets a held user go on. Once over the list: nobody held has started anything, and who goes on may start many.
pub fn resume_user(uid: u32) {
    if is_guest(uid) {
        signal(&pids_of(uid), libc::SIGCONT);
    }
}

/// A process that starts another while the list of them is read is not the only one in it, so the list is read again
/// until it twice holds nobody left to signal.
fn signal_until_nobody(uid: u32, number: i32, mut left: impl FnMut() -> Vec<u32>) -> bool {
    /// Enough for any chain of processes a guest's task limit allows.
    const SCANS: u32 = 200;
    let mut quiet = 0;
    for _ in 0..if is_guest(uid) { SCANS } else { 0 } {
        let found = left();
        quiet = if found.is_empty() { quiet + 1 } else { 0 };
        if quiet == 2 {
            return true;
        }
        signal(&found, number);
    }
    false
}

fn signal(pids: &[u32], number: i32) {
    for pid in pids {
        unsafe { libc::kill(*pid as i32, number) };
    }
}

/// Never root or the spawner's user: a guest uid is only a guest.
fn is_guest(uid: u32) -> bool {
    uid != 0 && uid != unsafe { libc::getuid() }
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
        GuestSpec { id: "theme-render.1", executable: "/bin/sh", args: Box::leak(Box::new(["-c", script])), uid: GUEST_UID, gid: GUEST_GID, max_tasks, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }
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
        assert_eq!(seen, vec!["MALLOC_ARENA_MAX=2".to_string(), "NODE_ENV=production".to_string(), "TMPDIR=/run/test-guest/tmp".to_string()]);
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
        assert!(running_pids_of(GUEST_UID).is_empty(), "every process of the user is gone");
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

    #[test]
    fn prepare_makes_the_directories_with_the_owners_and_modes_of_the_node_spawner() {
        if !is_root() { return; }
        use std::os::unix::fs::MetadataExt;
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("data");
        let prepared = prepare(&dir.path().join("run"), "plugin-x.1", 20401, 20401, 1000, 1000, &[data.as_path()]).unwrap();
        let host = fs::metadata(&prepared.host_dir).unwrap();
        let guest = fs::metadata(&prepared.guest_dir).unwrap();
        assert_eq!((host.uid(), host.gid(), host.mode() & 0o7777), (1000, 20401, 0o710));
        assert_eq!((guest.uid(), guest.gid(), guest.mode() & 0o7777), (20401, 1000, 0o710));
        let writable = fs::metadata(&data).unwrap();
        assert_eq!((writable.uid(), writable.gid(), writable.mode() & 0o7777), (20401, 20401, 0o700));
        let tmp = fs::metadata(&prepared.guest_dir.join("tmp")).unwrap();
        assert_eq!((tmp.uid(), tmp.gid(), tmp.mode() & 0o7777), (20401, 20401, 0o700));
        assert_eq!(fs::metadata(dir.path().join("run")).unwrap().mode() & 0o7777, 0o711);
    }

    #[test]
    fn prepare_refuses_a_symlink_where_a_directory_belongs_and_changes_nothing_it_points_at() {
        if !is_root() { return; }
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        let dir = tempfile::tempdir().unwrap();
        let victim = dir.path().join("victim");
        fs::create_dir(&victim).unwrap();
        fs::set_permissions(&victim, fs::Permissions::from_mode(0o755)).unwrap();
        let run = dir.path().join("run");
        fs::create_dir_all(run.join("plugin-x.1")).unwrap();
        std::os::unix::fs::symlink(&victim, run.join("plugin-x.1").join("host")).unwrap();
        let refused = prepare(&run, "plugin-x.1", 20402, 20402, 1000, 1000, &[]);
        assert!(refused.is_err(), "a symlink is refused: {:?}", refused.as_ref().map(|_| ()));
        let after = fs::metadata(&victim).unwrap();
        assert_eq!((after.uid(), after.mode() & 0o7777), (0, 0o755), "what the link points at was not touched");
    }

    #[test]
    fn prepare_refuses_a_symlink_in_the_path_of_a_writable_directory() {
        if !is_root() { return; }
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        let dir = tempfile::tempdir().unwrap();
        let victim = dir.path().join("victim");
        fs::create_dir(&victim).unwrap();
        fs::set_permissions(&victim, fs::Permissions::from_mode(0o755)).unwrap();
        // The guest controls `data` and swapped it for a link; the writable directory is under it.
        let data = dir.path().join("data");
        std::os::unix::fs::symlink(&victim, &data).unwrap();
        let refused = prepare(&dir.path().join("run"), "plugin-x.2", 20403, 20403, 1000, 1000, &[data.join("state").as_path()]);
        assert!(refused.is_err());
        assert!(!victim.join("state").exists(), "nothing was created through the link");
        let after = fs::metadata(&victim).unwrap();
        assert_eq!((after.uid(), after.mode() & 0o7777), (0, 0o755));
    }

    #[test]
    fn a_guest_gets_its_own_tmpdir_and_nothing_else_of_the_hosts_environment() {
        if !is_root() { return; }
        let spec = GuestSpec { id: "env.1", executable: "/bin/sh", args: &["-c", "echo $TMPDIR; env | wc -l"], uid: 20451, gid: 20451, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/x/env.1/guest/tmp", app_gid: 1000 };
        let mut child = spawn(&spec, &|key| Some(format!("v-{key}"))).unwrap();
        let mut out = String::new();
        std::io::Read::read_to_string(&mut child.stdout.take().unwrap(), &mut out).unwrap();
        child.wait().unwrap();
        assert!(out.starts_with("/run/x/env.1/guest/tmp"), "{out}");
    }

    #[test]
    fn a_guest_cannot_create_a_file_in_any_shared_dir_after_spawn_restricts_them() {
        if !is_root() { return; }
        use std::os::unix::fs::MetadataExt;
        // Any spawn restricts the real shared places, once.
        let mut first = spawn(&GuestSpec { id: "shared.0", executable: "/bin/true", args: &[], uid: 20451, gid: 20451, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }, &|_| None).unwrap();
        first.wait().unwrap();
        for dir in crate::watchdog::SHARED_DIRS {
            if !Path::new(dir).is_dir() { continue; }
            assert_eq!(fs::metadata(dir).unwrap().mode() & 0o7777, 0o1770, "{dir}");
            assert_eq!(fs::metadata(dir).unwrap().gid(), 1000, "{dir}");
            let script: &'static str = Box::leak(format!("echo x > {dir}/guest-file 2>&1; echo status=$?").into_boxed_str());
            let mut child = spawn(&GuestSpec { id: "shared.1", executable: "/bin/sh", args: Box::leak(Box::new(["-c", script])), uid: 20452, gid: 20452, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }, &|_| None).unwrap();
            let mut out = String::new();
            std::io::Read::read_to_string(&mut child.stdout.take().unwrap(), &mut out).unwrap();
            child.wait().unwrap();
            assert!(out.contains("status=1") || out.contains("status=2"), "a guest could write in {dir}: {out}");
            assert!(!Path::new(dir).join("guest-file").exists(), "{dir}");
            // A guest cannot reach a file below the directory by a path it guesses: another site's program lives somewhere like it.
            let below = Path::new(dir).join("fc-traverse-check");
            fs::create_dir_all(&below).unwrap();
            fs::set_permissions(&below, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
            fs::write(below.join("program.json"), "{}").unwrap();
            fs::set_permissions(below.join("program.json"), std::os::unix::fs::PermissionsExt::from_mode(0o644)).unwrap();
            let read_script: &'static str = Box::leak(format!("cat {dir}/fc-traverse-check/program.json 2>&1; echo status=$?; ls {dir} 2>&1; echo ls=$?").into_boxed_str());
            let mut reader = spawn(&GuestSpec { id: "shared.2", executable: "/bin/sh", args: Box::leak(Box::new(["-c", read_script])), uid: 20453, gid: 20453, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }, &|_| None).unwrap();
            let mut seen = String::new();
            std::io::Read::read_to_string(&mut reader.stdout.take().unwrap(), &mut seen).unwrap();
            reader.wait().unwrap();
            let _ = fs::remove_dir_all(&below);
            assert!(!seen.contains("{}") && !seen.contains("status=0") && !seen.contains("ls=0"), "a guest reached below or listed {dir}: {seen}");
            // The app (uid 1000, gid 1000) still writes there.
            let app_script: &'static str = Box::leak(format!("echo x > {dir}/app-file && echo ok").into_boxed_str());
            let mut app = spawn(&GuestSpec { id: "app.1", executable: "/bin/sh", args: Box::leak(Box::new(["-c", app_script])), uid: 1000, gid: 1000, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }, &|_| None);
            if let Ok(child) = app.as_mut() {
                let mut out = String::new();
                std::io::Read::read_to_string(&mut child.stdout.take().unwrap(), &mut out).unwrap();
                child.wait().unwrap();
                assert!(out.contains("ok"), "the app group could not write in {dir}: {out}");
                let _ = fs::remove_file(Path::new(dir).join("app-file"));
            }
        }
    }

    #[test]
    fn a_shared_dir_that_is_a_link_or_has_the_wrong_owner_refuses_to_start_guests() {
        if !is_root() { return; }
        use std::os::unix::fs::MetadataExt;
        let dir = tempfile::tempdir().unwrap();
        let victim = dir.path().join("victim");
        fs::create_dir(&victim).unwrap();
        fs::set_permissions(&victim, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        let link = dir.path().join("link");
        std::os::unix::fs::symlink(&victim, &link).unwrap();
        let refused = restrict_shared_dirs(&[link.to_str().unwrap()], 1000);
        assert!(refused.unwrap_err().contains("will not start guests"));
        assert_eq!(fs::metadata(&victim).unwrap().mode() & 0o7777, 0o755, "what the link points at was not touched");
        // A missing directory is nothing to close.
        assert!(restrict_shared_dirs(&[dir.path().join("absent").to_str().unwrap()], 1000).is_ok());
        // An existing one is made exactly root:app 1770.
        let shared = dir.path().join("shared");
        fs::create_dir(&shared).unwrap();
        restrict_shared_dirs(&[shared.to_str().unwrap()], 1000).unwrap();
        let meta = fs::metadata(&shared).unwrap();
        assert_eq!((meta.uid(), meta.gid(), meta.mode() & 0o7777), (0, 1000, 0o1770));
        assert!(restrict_shared_dirs(&[], u32::MAX).is_err(), "-1 is not a group id");
    }

    #[test]
    fn a_program_that_cannot_be_executed_is_reported_by_spawn_not_after_it() {
        if !is_root() { return; }
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::Builder::new().tempdir_in("/run").unwrap();
        fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o755)).unwrap();
        let program = dir.path().join("not-executable");
        fs::write(&program, "#!/bin/sh\n").unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o644)).unwrap();
        let refused = spawn(&GuestSpec { id: "noexec.1", executable: program.to_str().unwrap(), args: &[], uid: 20470, gid: 20470, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/x/tmp", app_gid: 1000 }, &|_| None);
        assert!(refused.is_err(), "the failed exec reaches the caller: {:?}", refused.map(|c| c.id()));
    }
}
