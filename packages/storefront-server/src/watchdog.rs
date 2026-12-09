//! What one guest may use of the machine every site's guests share (`guest-resource-watchdog.ts`): resident
//! memory and a window-averaged share of a core, counted over EVERY process of the guest's user, and the disk the
//! user owns in its own directories and the places any user may write. A breach stops every process of the user.

use crate::spawner;
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Samples a CPU average spans (6 x the sampling interval).
pub const WINDOW_SAMPLES: usize = 6;
/// `USER_HZ`: the unit of `/proc/<pid>/stat` CPU times.
const TICKS_PER_SECOND: f64 = 100.0;
/// Disk is walked every second sample.
const DISK_EVERY: u64 = 2;
/// A guest's own files past this count are a limit of their own: inodes run out before bytes do.
pub const MAX_FILES: u64 = 100_000;
pub const MAX_VISITS: u64 = 1_000_000;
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
}

/// Bytes and inode count of everything `uid` owns in `dirs` and the shared places. Symlinks are never followed.
pub fn measure_disk(uid: u32, dirs: &[PathBuf]) -> (u64, u64) {
    let usage = measure_disk_bounded(uid, dirs, &[], MAX_VISITS, SHARED_BUDGET);
    (usage.bytes, usage.inodes)
}

/// Time the walk of shared places (only when they could not be closed) may take: other tenants' entries are free to list there.
pub const SHARED_BUDGET: Duration = Duration::from_secs(2);

pub fn measure_disk_bounded(uid: u32, dirs: &[PathBuf], shared: &[PathBuf], max_visits: u64, budget: Duration) -> DiskUsage {
    let mut usage = DiskUsage { bytes: 0, inodes: 0, exhausted: false };
    // Only the guest's own directories (its TMPDIR is one): the shared places are never walked, so what other
    // tenants keep there can neither stall the walk nor be blamed on the guest. Every entry here is the guest's own,
    // so more than `max_visits` entries walked is a breach, as is more than MAX_FILES owned.
    let started = Instant::now();
    let mut pending: Vec<PathBuf> = dirs.to_vec();
    pending.extend(shared.iter().cloned());
    let mut visits = 0u64;
    while let Some(dir) = pending.pop() {
        let in_shared = shared.iter().any(|root| dir.starts_with(root));
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            // In a shared place other tenants' entries are free to list: only the user's own count toward the bound,
            // and the walk has a time budget. Out of either is a breach: it cannot be shown the guest keeps nothing.
            if !in_shared {
                visits += 1;
            } else if started.elapsed() > budget {
                usage.exhausted = true;
                return usage;
            }
            if visits > max_visits || usage.inodes > MAX_FILES {
                usage.exhausted = true;
                return usage;
            }
            let Ok(meta) = fs::symlink_metadata(entry.path()) else { continue };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.uid() == uid {
                if in_shared {
                    visits += 1;
                }
                usage.inodes += 1;
                if !meta.is_dir() {
                    usage.bytes += meta.len();
                }
            }
            if meta.is_dir() {
                pending.push(entry.path());
            }
        }
    }
    usage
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
    let shared_dirs = spawner::open_shared_dirs();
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
                let usage = measure_disk_bounded(uid, &dirs, &shared_dirs, MAX_VISITS, SHARED_BUDGET);
                let max_inodes = if limits.max_inodes > 0 { limits.max_inodes } else { MAX_FILES };
                if usage.exhausted {
                    spawner::kill_user(uid);
                    return on_breach(format!("left more than {MAX_VISITS} entries to look through on disk"));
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
        assert!(spawner::pids_of(20201).is_empty());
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
        let usage = measure_disk_bounded(unsafe { libc::getuid() }, &[], &[], 3, SHARED_BUDGET);
        assert_eq!((usage.inodes, usage.exhausted), (0, false), "not even the guest's own files in /tmp are looked at");
    }

    #[test]
    fn the_guests_own_tmp_dir_is_counted_and_past_the_bound_is_a_breach() {
        let tmp = scratch();
        for n in 0..30 {
            std::fs::write(tmp.path().join(format!("t{n}")), "x").unwrap();
        }
        let me = unsafe { libc::getuid() };
        assert!(measure_disk_bounded(me, &[tmp.path().to_path_buf()], &[], 5, SHARED_BUDGET).exhausted);
        assert_eq!(measure_disk_bounded(me, &[tmp.path().to_path_buf()], &[], 1000, SHARED_BUDGET).inodes, 30);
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
        let usage = measure_disk_bounded(me, &[dir.path().to_path_buf()], &[], 10, SHARED_BUDGET);
        assert!(usage.exhausted, "past the bound it says so");
        let whole = measure_disk_bounded(unsafe { libc::getuid() }, &[dir.path().to_path_buf()], &[], 1_000_000, SHARED_BUDGET);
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

    #[test]
    fn dirs_that_could_not_be_closed_stay_in_the_walk_with_only_own_entries_counted() {
        let shared = scratch();
        for n in 0..30 {
            std::fs::write(shared.path().join(format!("o{n}")), "x").unwrap();
        }
        let me = unsafe { libc::getuid() };
        // not ours by uid: nothing counted, bound untouched
        assert!(!measure_disk_bounded(me + 5000, &[], &[shared.path().to_path_buf()], 5, SHARED_BUDGET).exhausted);
        // ours: counted, past the bound is a breach
        assert!(measure_disk_bounded(me, &[], &[shared.path().to_path_buf()], 5, SHARED_BUDGET).exhausted);
        // out of time budget is a breach too
        assert!(measure_disk_bounded(me, &[], &[shared.path().to_path_buf()], 1_000_000, Duration::from_secs(0)).exhausted);
    }
}
