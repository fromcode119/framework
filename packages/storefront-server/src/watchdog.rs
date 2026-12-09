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
const MAX_VISITS: u64 = 1_000_000;
const SHARED_DIRS: [&str; 4] = ["/tmp", "/var/tmp", "/run/lock", "/dev/shm"];

#[derive(Clone, Copy, Default)]
pub struct Limits {
    pub cpu_percent: f64,
    pub memory_mb: f64,
    pub disk_mb: f64,
}

pub struct Watch {
    stopped: Arc<AtomicBool>,
}

impl Watch {
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
    }
}

/// Bytes and file count of everything `uid` owns in `dirs` and the shared places. Symlinks are never followed.
pub fn measure_disk(uid: u32, dirs: &[PathBuf]) -> (u64, u64) {
    let mut bytes = 0u64;
    let mut files = 0u64;
    let mut visits = 0u64;
    let mut pending: Vec<PathBuf> = dirs.to_vec();
    for shared in SHARED_DIRS {
        let path = PathBuf::from(shared);
        if !pending.contains(&path) {
            pending.push(path);
        }
    }
    while let Some(dir) = pending.pop() {
        if visits >= MAX_VISITS || files > MAX_FILES {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            visits += 1;
            let Ok(meta) = fs::symlink_metadata(entry.path()) else { continue };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                pending.push(entry.path());
            } else if meta.uid() == uid {
                files += 1;
                bytes += meta.len();
            }
        }
    }
    (bytes, files)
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
            let (rss_mb, cpu_ticks) = spawner::usage_of_user(uid);
            tick += 1;
            if limits.memory_mb > 0.0 && rss_mb > limits.memory_mb {
                spawner::kill_user(uid);
                return on_breach(format!("used {} MB of memory; the limit for this guest is {} MB", rss_mb.round(), limits.memory_mb));
            }
            if limits.disk_mb > 0.0 && tick % DISK_EVERY == 0 {
                let (bytes, files) = measure_disk(uid, &dirs);
                if files > MAX_FILES {
                    spawner::kill_user(uid);
                    return on_breach(format!("kept more than {MAX_FILES} files on disk"));
                }
                if bytes as f64 > limits.disk_mb * 1024.0 * 1024.0 {
                    spawner::kill_user(uid);
                    return on_breach(format!("stored {} MB on disk; the limit for this guest is {} MB", (bytes as f64 / 1048576.0).round(), limits.disk_mb));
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
    use crate::spawner::{spawn, GuestSpec};
    use std::sync::mpsc;


    fn root() -> bool {
        unsafe { libc::geteuid() == 0 }
    }

    // Each test has a user of its own: the watchdog stops every process of a user, and tests run side by side.
    fn guest(script: &'static str, uid: u32) -> GuestSpec<'static> {
        GuestSpec { id: "wd-test.1", executable: "/bin/sh", args: Box::leak(Box::new(["-c", script])), uid, gid: uid, max_tasks: 0, cwd: Some("/") }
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
        let dir = tempfile::tempdir().unwrap();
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
        let _watch = watch(20204, vec![], Limits { cpu_percent: 90.0, memory_mb: 4096.0, disk_mb: 100.0 }, Duration::from_millis(100), Box::new(move |reason| { let _ = tx.send(reason); }));
        assert!(child.wait().unwrap().success());
        assert!(rx.recv_timeout(Duration::from_millis(500)).is_err(), "no breach reported");
    }

    #[test]
    fn disk_walk_counts_only_the_users_own_files_and_skips_symlinks() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("mine"), vec![0u8; 1000]).unwrap();
        std::os::unix::fs::symlink("/etc/hostname", dir.path().join("link")).unwrap();
        let me = unsafe { libc::getuid() };
        let (bytes, files) = measure_disk(me, &[dir.path().to_path_buf()]);
        assert!(bytes >= 1000 && files >= 1);
        let (other_bytes, _) = measure_disk(me + 7777, &[dir.path().to_path_buf()]);
        assert_eq!(other_bytes, 0);
    }
}
