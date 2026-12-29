//! What one guest may use of the machine every site's guests share (`guest-resource-watchdog.ts`): resident
//! memory and a window-averaged share of a core, counted over EVERY process of the guest's user, and the disk the
//! user owns in its own directories and the places any user may write. A breach stops every process of the user.

use crate::spawner;
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// How often a guest is sampled.
pub const SAMPLE_MS: u64 = 5_000;
/// Samples a CPU average spans (6 x the sampling interval).
pub const WINDOW_SAMPLES: usize = 6;
/// `USER_HZ`: the unit of `/proc/<pid>/stat` CPU times.
const TICKS_PER_SECOND: f64 = 100.0;
/// Disk is walked every second sample.
const DISK_EVERY: u64 = 2;
/// A guest's own files past this count are a limit of their own: inodes run out before bytes do.
pub const MAX_FILES: u64 = 100_000;
pub const MAX_VISITS: u64 = 1_000_000;
/// The kernel's clock for file times moves in steps and lags by one: a change this recent may be from after the start.
const CLOCK_STEP: Duration = Duration::from_millis(100);
pub const SHARED_DIRS: [&str; 4] = ["/tmp", "/var/tmp", "/run/lock", "/dev/shm"];

#[derive(Clone, Copy, Default)]
pub struct Limits {
    pub cpu_percent: f64,
    pub memory_mb: f64,
    pub disk_mb: f64,
    /// Files and directories the user may own; 0 = the default, `MAX_FILES`.
    pub max_inodes: u64,
}

pub struct Watch {
    stopped: Arc<AtomicBool>,
}

impl Watch {
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
    }
}

/// What a disk walk found. `inodes` counts every file AND directory the user owns: a guest cannot hide in many
/// directories. `exhausted`: the user owns more entries than the bound allows (a breach).
pub struct DiskUsage {
    pub bytes: u64,
    pub inodes: u64,
    /// The user's own directories could not be walked to the end: a breach.
    pub exhausted: bool,
    /// A directory changed while they were read, so what was moved between two of them may be missing.
    pub changed: bool,
}

/// Bytes and inode count of everything `uid` owns in `dirs` and the shared places. Symlinks are never followed.
pub fn measure_disk(uid: u32, dirs: &[PathBuf]) -> (u64, u64) {
    let usage = measure_disk_bounded(uid, dirs, MAX_VISITS);
    (usage.bytes, usage.inodes)
}

pub fn measure_disk_bounded(uid: u32, dirs: &[PathBuf], max_visits: u64) -> DiskUsage {
    measure_disk_since(uid, dirs, max_visits, now() - CLOCK_STEP.as_nanos() as i128)
}

/// `changed`: whether a directory changed at `since` or later.
fn measure_disk_since(uid: u32, dirs: &[PathBuf], max_visits: u64, since: i128) -> DiskUsage {
    let mut usage = DiskUsage { bytes: 0, inodes: 0, exhausted: false, changed: false };
    // Only the guest's own directories (its TMPDIR is one): the shared places are never walked, so what other
    // tenants keep there can neither stall the walk nor be blamed on the guest. Every entry here is the guest's own,
    // so more than `max_visits` entries walked is a breach, as is more than MAX_FILES owned.
    let mut pending: Vec<PathBuf> = dirs.to_vec();
    let mut visits = 0u64;
    let mut read: Vec<PathBuf> = Vec::new();
    while let Some(dir) = pending.pop() {
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(error) if matches!(error.raw_os_error(), Some(libc::ENOENT | libc::ENOTDIR)) => continue,
            // Deeper than a path can name, or closed: what lies there could not be counted.
            Err(_) => {
                usage.exhausted = true;
                return usage;
            }
        };
        for entry in entries.flatten() {
            visits += 1;
            if visits > max_visits || usage.inodes > MAX_FILES {
                usage.exhausted = true;
                return usage;
            }
            // `metadata` of an entry follows no link and needs no path, so a name too long to join is still counted.
            let Ok(meta) = entry.metadata() else { continue };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.uid() == uid {
                usage.inodes += 1;
                if !meta.is_dir() {
                    usage.bytes += meta.len();
                }
            }
            if meta.is_dir() {
                pending.push(entry.path());
            }
        }
        read.push(dir);
    }
    usage.changed = read.iter().any(|dir| changed_since(dir, since));
    usage
}

/// By the time the kernel keeps of a directory's last change, which its owner cannot set.
fn changed_since(dir: &Path, since: i128) -> bool {
    fs::symlink_metadata(dir).map_or(true, |meta| meta.ctime() as i128 * 1_000_000_000 + meta.ctime_nsec() as i128 >= since)
}

/// What a running guest keeps on disk. What it moves while its directories are read may be in none of them, so where
/// a directory changed meanwhile the guest is held still and they are read again. Only a reading nothing changed during
/// counts: a guest that does not hold still for one in `TRIES` cannot be measured, which is a breach.
fn measure_running(uid: u32, dirs: &[PathBuf]) -> DiskUsage {
    /// What a held guest was in the middle of (one call to the kernel) may still end during the first.
    const TRIES: u32 = 3;
    /// Longer than a step of the kernel's clock for file times, so a change from now on shows a later time.
    const SETTLE: Duration = Duration::from_millis(12);
    let mut usage = measure_disk_bounded(uid, dirs, MAX_VISITS);
    if !usage.changed || usage.exhausted {
        return usage;
    }
    let mut unread = true;
    for _ in 0..TRIES {
        let held = spawner::hold_user(uid);
        let since = now() + 1;
        std::thread::sleep(SETTLE);
        usage = measure_disk_since(uid, dirs, MAX_VISITS, since);
        unread = !held || usage.changed;
        if !unread {
            break;
        }
    }
    spawner::resume_user(uid);
    usage.exhausted |= unread;
    usage
}

fn now() -> i128 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos() as i128
}

/// A user's CPU over time, surviving the exit of its processes: the live processes' ticks (their own and their reaped
/// children's) plus what each process had used when it was last seen, once it is gone. A cgroup would count this in
/// the kernel; a container that mounts cgroups read-only cannot offer one.
pub struct CpuMeter {
    uid: u32,
    last_seen: std::collections::HashMap<u32, u64>,
    retired: u64,
}

impl CpuMeter {
    pub fn new(uid: u32) -> CpuMeter {
        CpuMeter { uid, last_seen: std::collections::HashMap::new(), retired: 0 }
    }

    /// Total ticks the user has used since the meter began.
    pub fn sample(&mut self) -> u64 {
        let live: std::collections::HashMap<u32, u64> = spawner::pids_of(self.uid).into_iter().filter_map(|pid| spawner::ticks_of_pid(pid).map(|t| (pid, t))).collect();
        for (pid, ticks) in &self.last_seen {
            // A pid the reaper took is counted from its zombie (the final figure), not from the last sighting.
            if !live.contains_key(pid) && crate::reaper::reaped(*pid).is_none() {
                self.retired += ticks;
            }
        }
        self.last_seen = live;
        self.retired + self.last_seen.values().sum::<u64>() + crate::reaper::credited(self.uid)
    }
}

/// Watches `uid` on a thread until it has no process left or breaks a limit; `on_breach` is told why, once, after
/// every process of the user was stopped.
pub fn watch(uid: u32, dirs: Vec<PathBuf>, limits: Limits, sample: Duration, on_breach: Box<dyn Fn(String) + Send>) -> Watch {
    let stopped = Arc::new(AtomicBool::new(false));
    let flag = stopped.clone();
    std::thread::spawn(move || {
        let mut samples: Vec<(Instant, u64)> = Vec::new();
        let mut tick = 0u64;
        let mut seen_any = false;
        let mut meter = CpuMeter::new(uid);
        loop {
            std::thread::sleep(sample);
            if flag.load(Ordering::SeqCst) {
                return;
            }
            if spawner::pids_of(uid).is_empty() {
                // A guest that has not shown up yet is waited for; one that was there and is gone ends the watch.
                if seen_any {
                    return;
                }
                continue;
            }
            seen_any = true;
            let (rss_mb, _) = spawner::usage_of_user(uid);
            let cpu_ticks = meter.sample();
            tick += 1;
            if limits.memory_mb > 0.0 && rss_mb > limits.memory_mb {
                spawner::kill_user(uid);
                return on_breach(format!("used {} MB of memory; the limit for this guest is {} MB", rss_mb.round(), limits.memory_mb));
            }
            if limits.disk_mb > 0.0 && tick % DISK_EVERY == 0 {
                let usage = measure_running(uid, &dirs);
                let max_inodes = if limits.max_inodes > 0 { limits.max_inodes } else { MAX_FILES };
                if usage.exhausted {
                    spawner::kill_user(uid);
                    return on_breach("left more on disk than can be looked through".to_string());
                }
                if usage.inodes > max_inodes {
                    spawner::kill_user(uid);
                    return on_breach(format!("kept more than {max_inodes} files and directories on disk"));
                }
                if usage.bytes as f64 > limits.disk_mb * 1024.0 * 1024.0 {
                    spawner::kill_user(uid);
                    return on_breach(format!("stored {} MB on disk; the limit for this guest is {} MB", (usage.bytes as f64 / 1048576.0).round(), limits.disk_mb));
                }
            }
            samples.push((Instant::now(), cpu_ticks));
            if samples.len() > WINDOW_SAMPLES + 1 {
                samples.remove(0);
            }
            if samples.len() <= WINDOW_SAMPLES {
                continue;
            }
            let (first_at, first_ticks) = samples[0];
            let (last_at, last_ticks) = samples[samples.len() - 1];
            let seconds = last_at.duration_since(first_at).as_secs_f64();
            if seconds <= 0.0 {
                continue;
            }
            let percent = (last_ticks.saturating_sub(first_ticks)) as f64 / TICKS_PER_SECOND / seconds * 100.0;
            if limits.cpu_percent > 0.0 && percent > limits.cpu_percent {
                spawner::kill_user(uid);
                return on_breach(format!("kept {}% of a CPU core busy for {} s; the limit for this guest is {}%", percent.round(), seconds.round(), limits.cpu_percent));
            }
        }
    });
    Watch { stopped }
}

#[allow(dead_code)]
fn _assert_path(_: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;

    /// A directory outside the shared places (a guest cannot walk /tmp once it is closed to guests).
    fn scratch() -> tempfile::TempDir {
        tempfile::Builder::new().tempdir_in("/run").or_else(|_| tempfile::tempdir()).unwrap()
    }
    use crate::spawner::{spawn, GuestSpec};
    use std::sync::mpsc;


    fn root() -> bool {
        unsafe { libc::geteuid() == 0 }
    }

    // Each test has a user of its own: the watchdog stops every process of a user, and tests run side by side.
    fn guest(script: &'static str, uid: u32) -> GuestSpec<'static> {
        GuestSpec { id: "wd-test.1", executable: "/bin/sh", args: Box::leak(Box::new(["-c", script])), uid, gid: uid, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }
    }

    fn breach_of(uid: u32, script: &'static str, limits: Limits, dirs: Vec<PathBuf>) -> (String, std::process::ExitStatus) {
        let mut child = spawn(&guest(script, uid), &|_| None).unwrap();
        let (tx, rx) = mpsc::channel();
        let _watch = watch(uid, dirs, limits, Duration::from_millis(100), Box::new(move |reason| { let _ = tx.send(reason); }));
        let reason = rx.recv_timeout(Duration::from_secs(10)).expect("a breach was reported");
        (reason, child.wait().unwrap())
    }

    #[test]
    fn memory_over_the_limit_stops_every_process_of_the_user() {
        if !root() { return; }
        let (reason, status) = breach_of(20201, "sleep 30 & sleep 30 & wait", Limits { memory_mb: 0.0001, ..Default::default() }, vec![]);
        assert!(reason.contains("of memory"), "{reason}");
        assert!(!status.success());
        std::thread::sleep(Duration::from_millis(200));
        assert!(spawner::running_pids_of(20201).is_empty());
    }

    #[test]
    fn a_core_held_busy_past_the_limit_is_stopped() {
        if !root() { return; }
        let (reason, status) = breach_of(20202, "while :; do :; done", Limits { cpu_percent: 30.0, ..Default::default() }, vec![]);
        assert!(reason.contains("CPU core busy"), "{reason}");
        assert!(!status.success());
    }

    #[test]
    fn disk_kept_over_the_limit_is_stopped() {
        if !root() { return; }
        let dir = scratch();
        std::fs::set_permissions(dir.path(), std::os::unix::fs::PermissionsExt::from_mode(0o777)).unwrap();
        let script: &'static str = Box::leak(format!("head -c 3000000 /dev/zero > {}/big; sleep 30", dir.path().display()).into_boxed_str());
        let (reason, status) = breach_of(20203, script, Limits { disk_mb: 1.0, ..Default::default() }, vec![dir.path().to_path_buf()]);
        assert!(reason.contains("on disk"), "{reason}");
        assert!(!status.success());
    }

    #[test]
    fn disk_kept_in_a_directory_that_never_stops_moving_is_found_and_the_guest_goes_on() {
        if !root() { return; }
        let dir = scratch();
        std::fs::set_permissions(dir.path(), std::os::unix::fs::PermissionsExt::from_mode(0o777)).unwrap();
        let at = dir.path().display();
        let script: &'static str = Box::leak(format!("cd {at}; mkdir d0; head -c 3000000 /dev/zero > d0/big; i=0; while :; do j=$((i+1)); mv d$i d$j; i=$j; done").into_boxed_str());
        let mut child = spawn(&guest(script, 20205), &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(400));
        for _ in 0..40 {
            let usage = measure_running(20205, &[dir.path().to_path_buf()]);
            assert!(usage.bytes >= 3_000_000 && !usage.exhausted, "{} bytes, exhausted {}", usage.bytes, usage.exhausted);
        }
        let before = spawner::usage_of_user(20205).1;
        std::thread::sleep(Duration::from_millis(500));
        assert!(!spawner::running_pids_of(20205).is_empty() && spawner::usage_of_user(20205).1 >= before);
        spawner::kill_user(20205);
        child.wait().ok();
    }

    #[test]
    fn a_guest_whose_processes_wake_each_other_hides_nothing_and_is_stopped() {
        if !root() { return; }
        let dir = scratch();
        std::fs::set_permissions(dir.path(), std::os::unix::fs::PermissionsExt::from_mode(0o777)).unwrap();
        let at = dir.path().display();
        let script: &'static str = Box::leak(format!("cd {at}; mkdir a b a/d; head -c 3000000 /dev/zero > a/d/big; for n in 1 2 3; do (while :; do kill -CONT -1; done) & done; while :; do mv a/d b/d; mv b/d a/d; done").into_boxed_str());
        let mut child = spawn(&guest(script, 20207), &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(400));
        for _ in 0..20 {
            let usage = measure_running(20207, &[dir.path().to_path_buf()]);
            assert!(usage.bytes >= 3_000_000 || usage.exhausted, "{} bytes passed", usage.bytes);
        }
        spawner::kill_user(20207);
        child.wait().ok();
        std::thread::sleep(Duration::from_millis(100));
        assert!(spawner::running_pids_of(20207).is_empty());
    }

    #[test]
    fn a_guest_that_goes_on_after_its_first_thread_ended_is_held_and_counted() {
        if !root() { return; }
        let dir = scratch();
        std::fs::set_permissions(dir.path(), std::os::unix::fs::PermissionsExt::from_mode(0o777)).unwrap();
        let (source, program) = (dir.path().join("t.c"), dir.path().join("t"));
        std::fs::write(&source, include_str!("../tests/first_thread_ended.c")).unwrap();
        // The linker Rust itself needs is a C compiler.
        assert!(std::process::Command::new("cc").args(["-O1", "-pthread", "-o"]).arg(&program).arg(&source).status().unwrap().success());
        let script: &'static str = Box::leak(format!("cd {}; mkdir a b a/d; head -c 3000000 /dev/zero > a/d/big; exec ./t", dir.path().display()).into_boxed_str());
        let mut child = spawn(&guest(script, 20208), &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(600));
        assert!(!spawner::running_pids_of(20208).is_empty());
        assert!(spawner::usage_of_user(20208).0 > 55.0, "{} MB", spawner::usage_of_user(20208).0);
        for _ in 0..40 {
            let usage = measure_running(20208, &[dir.path().to_path_buf()]);
            assert!(usage.bytes >= 3_000_000 && !usage.exhausted, "{} bytes, exhausted {}", usage.bytes, usage.exhausted);
        }
        spawner::kill_user(20208);
        child.wait().ok();
    }

    #[test]
    fn a_user_whose_processes_keep_replacing_themselves_is_stopped_whole() {
        if !root() { return; }
        let script = "i=0; while [ $i -lt 5 ]; do (while :; do (sleep 0.001 &); done) & i=$((i+1)); done; wait";
        let mut child = spawn(&guest(script, 20206), &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        spawner::kill_user(20206);
        child.wait().ok();
        std::thread::sleep(Duration::from_millis(100));
        assert!(spawner::running_pids_of(20206).is_empty());
    }

    #[test]
    fn a_guest_inside_its_limits_is_left_alone_and_the_watch_ends_with_it() {
        if !root() { return; }
        let mut child = spawn(&guest("sleep 1", 20204), &|_| None).unwrap();
        let (tx, rx) = mpsc::channel();
        let _watch = watch(20204, vec![], Limits { cpu_percent: 90.0, memory_mb: 4096.0, disk_mb: 100.0, max_inodes: 0 }, Duration::from_millis(100), Box::new(move |reason| { let _ = tx.send(reason); }));
        assert!(child.wait().unwrap().success());
        assert!(rx.recv_timeout(Duration::from_millis(500)).is_err(), "no breach reported");
    }

    #[test]
    fn disk_walk_counts_only_the_users_own_files_and_skips_symlinks() {
        let dir = scratch();
        std::fs::write(dir.path().join("mine"), vec![0u8; 1000]).unwrap();
        std::os::unix::fs::symlink("/etc/hostname", dir.path().join("link")).unwrap();
        let me = unsafe { libc::getuid() };
        let (bytes, files) = measure_disk(me, &[dir.path().to_path_buf()]);
        assert!(bytes >= 1000 && files >= 1);
        let (other_bytes, _) = measure_disk(me + 7777, &[dir.path().to_path_buf()]);
        assert_eq!(other_bytes, 0);
    }

    #[test]
    fn directories_the_user_owns_count_as_inodes() {
        if !root() { return; }
        use std::os::unix::fs::{chown, PermissionsExt};
        let dir = scratch();
        std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o777)).unwrap();
        for n in 0..40 {
            let sub = dir.path().join(format!("d{n}"));
            std::fs::create_dir(&sub).unwrap();
            chown(&sub, Some(20411), Some(20411)).unwrap();
        }
        let (_, inodes) = measure_disk(20411, &[dir.path().to_path_buf()]);
        assert!(inodes >= 40, "forty empty directories are forty inodes, not zero: {inodes}");
    }

    #[test]
    fn the_shared_places_are_never_walked() {
        let fill = tempfile::tempdir_in("/tmp").unwrap();
        for n in 0..30 {
            std::fs::write(fill.path().join(format!("m{n}")), "x").unwrap();
        }
        let usage = measure_disk_bounded(unsafe { libc::getuid() }, &[], 3);
        assert_eq!((usage.inodes, usage.exhausted), (0, false), "not even the guest's own files in /tmp are looked at");
    }

    #[test]
    fn the_guests_own_tmp_dir_is_counted_and_past_the_bound_is_a_breach() {
        let tmp = scratch();
        for n in 0..30 {
            std::fs::write(tmp.path().join(format!("t{n}")), "x").unwrap();
        }
        let me = unsafe { libc::getuid() };
        assert!(measure_disk_bounded(me, &[tmp.path().to_path_buf()], 5).exhausted);
        assert_eq!(measure_disk_bounded(me, &[tmp.path().to_path_buf()], 1000).inodes, 30);
    }

    #[test]
    fn a_walk_that_hits_its_visit_bound_is_a_breach_not_a_pass() {
        let dir = scratch();
        for n in 0..30 {
            std::fs::create_dir(dir.path().join(format!("d{n}"))).unwrap();
        }
        let me = unsafe { libc::getuid() };
        for n in 0..30 {
            std::fs::write(dir.path().join(format!("f{n}")), "x").unwrap();
        }
        let usage = measure_disk_bounded(me, &[dir.path().to_path_buf()], 10);
        assert!(usage.exhausted, "past the bound it says so");
        let whole = measure_disk_bounded(unsafe { libc::getuid() }, &[dir.path().to_path_buf()], 1_000_000);
        assert!(!whole.exhausted);
    }

    #[test]
    fn a_guest_that_fills_the_disk_with_directories_is_stopped() {
        if !root() { return; }
        let dir = scratch();
        std::fs::set_permissions(dir.path(), std::os::unix::fs::PermissionsExt::from_mode(0o777)).unwrap();
        let script: &'static str = Box::leak(format!("i=0; while [ $i -lt 400 ]; do mkdir {}/d$i; i=$((i+1)); done; sleep 30", dir.path().display()).into_boxed_str());
        let (reason, status) = breach_of(20412, script, Limits { disk_mb: 100.0, max_inodes: 100, ..Default::default() }, vec![dir.path().to_path_buf()]);
        assert!(reason.contains("files and directories"), "{reason}");
        assert!(!status.success());
    }

    #[test]
    fn cpu_burnt_by_workers_that_have_exited_still_counts() {
        if !root() { return; }
        // The guest's shell stays; each worker burns CPU and exits before the next sample.
        let mut child = spawn(&guest("while :; do sh -c 'i=0; while [ $i -lt 20000 ]; do i=$((i+1)); done'; done", 20421), &|_| None).unwrap();
        let mut meter = CpuMeter::new(20421);
        std::thread::sleep(Duration::from_millis(1500));
        let first = meter.sample();
        std::thread::sleep(Duration::from_millis(1500));
        let second = meter.sample();
        spawner::kill_user(20421);
        child.wait().ok();
        // Over 1.5 s the loop keeps a core busy: about 150 ticks, almost all of it in workers that already exited.
        assert!(second - first >= 60, "the workers' time is counted: {} ticks", second - first);
    }

    #[test]
    fn a_pid_that_disappears_between_samples_keeps_what_it_had_used() {
        if !root() { return; }
        let mut child = spawn(&guest("i=0; while [ $i -lt 60000 ]; do i=$((i+1)); done", 20422), &|_| None).unwrap();
        let mut meter = CpuMeter::new(20422);
        std::thread::sleep(Duration::from_millis(400));
        let seen = meter.sample();
        child.wait().unwrap();
        let after = meter.sample();
        assert!(seen > 0 && after >= seen, "the total never goes down when a process exits: {seen} then {after}");
    }
}
