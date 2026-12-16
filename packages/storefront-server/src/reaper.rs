//! Orphans stay countable. A guest can hand CPU-hungry work to a process that outlives its parent (the parent exits,
//! the work is reparented to init and nobody ever waits for it), so a per-process count loses it. The server marks itself
//! the child subreaper: every orphan of a guest is reparented to it, and this module reaps each one, crediting the time it
//! used to the user it ran as before the zombie disappears.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::process::{Child, Command};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

#[derive(Default)]
struct Books {
    /// Children the server waits for itself (guests): never reaped here.
    managed: HashSet<u32>,
    /// Ticks each orphan used, by the user it ran as.
    credit: HashMap<u32, u64>,
    /// Orphans already reaped: pid -> (uid, ticks). The CPU meter takes these in place of its own last sighting.
    reaped: HashMap<u32, (u32, u64)>,
}

fn books() -> &'static Mutex<Books> {
    static BOOKS: OnceLock<Mutex<Books>> = OnceLock::new();
    BOOKS.get_or_init(|| Mutex::new(Books::default()))
}

/// A child the server waits for itself.
pub fn manage(pid: u32) {
    books().lock().unwrap().managed.insert(pid);
}

/// A child of the server's own that its starter waits for: it is not reaped here while this is held.
pub struct Waited(u32);

impl Drop for Waited {
    fn drop(&mut self) {
        books().lock().unwrap().managed.remove(&self.0);
    }
}

/// Starts `command` as a child its starter waits for. The books are held while it starts, so one that exits at once is
/// not taken for an orphan before it is known.
pub fn spawn_waited(command: &mut Command) -> std::io::Result<(Child, Waited)> {
    let mut books = books().lock().unwrap();
    let child = command.spawn()?;
    books.managed.insert(child.id());
    let waited = Waited(child.id());
    Ok((child, waited))
}

/// Ticks orphans of `uid` used before they were reaped.
pub fn credited(uid: u32) -> u64 {
    books().lock().unwrap().credit.get(&uid).copied().unwrap_or(0)
}

/// What a reaped orphan used, if `pid` was reaped here.
pub fn reaped(pid: u32) -> Option<(u32, u64)> {
    books().lock().unwrap().reaped.get(&pid).copied()
}

/// Becomes the subreaper and starts reaping on a thread. Idempotent.
pub fn adopt_orphans(every: Duration) -> Result<(), String> {
    static STARTED: OnceLock<()> = OnceLock::new();
    if unsafe { libc::prctl(libc::PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) } != 0 {
        return Err(format!("reaper: cannot become the child subreaper: {}", std::io::Error::last_os_error()));
    }
    STARTED.get_or_init(|| {
        std::thread::spawn(move || loop {
            reap_once();
            std::thread::sleep(every);
        });
    });
    Ok(())
}

/// Reaps every zombie child that is not a managed guest, crediting its CPU time to the user it ran as.
pub fn reap_once() {
    let me = std::process::id();
    let Ok(entries) = fs::read_dir("/proc") else { return };
    for entry in entries.flatten() {
        let Some(pid) = entry.file_name().to_str().and_then(|n| n.parse::<u32>().ok()) else { continue };
        let Ok(stat) = fs::read_to_string(format!("/proc/{pid}/stat")) else { continue };
        let Some(close) = stat.rfind(')') else { continue };
        let fields: Vec<&str> = stat[close + 2..].split(' ').collect();
        // state, ppid, ... utime(14) stime(15) cutime(16) cstime(17) are fields[11..15] once state is fields[0].
        if fields.first() != Some(&"Z") || fields.get(1).and_then(|p| p.parse::<u32>().ok()) != Some(me) {
            continue;
        }
        if books().lock().unwrap().managed.contains(&pid) {
            continue;
        }
        let at = |i: usize| fields.get(i).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
        let ticks = at(11) + at(12) + at(13) + at(14);
        let uid = fs::read_to_string(format!("/proc/{pid}/status"))
            .ok()
            .and_then(|s| s.lines().find_map(|l| l.strip_prefix("Uid:").and_then(|v| v.split_whitespace().next().and_then(|u| u.parse::<u32>().ok()))));
        let mut status = 0;
        let waited = unsafe { libc::waitpid(pid as i32, &mut status, libc::WNOHANG) };
        if waited == pid as i32 {
            if let Some(uid) = uid {
                let mut books = books().lock().unwrap();
                *books.credit.entry(uid).or_insert(0) += ticks;
                books.reaped.insert(pid, (uid, ticks));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::spawner::{spawn, GuestSpec};

    #[test]
    fn the_cpu_of_an_orphan_that_ran_and_exited_between_samples_is_credited_to_its_user() {
        if unsafe { libc::geteuid() } != 0 {
            return;
        }
        adopt_orphans(Duration::from_millis(50)).unwrap();
        // The guest starts a burner and exits at once: the burner is an orphan, reparented to this process.
        let spec = GuestSpec { id: "orphan.1", executable: "/bin/sh", args: &["-c", "(i=0; while [ $i -lt 300000 ]; do i=$((i+1)); done) &"], uid: 20461, gid: 20461, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 };
        let mut child = spawn(&spec, &|_| None).unwrap();
        manage(child.id());
        child.wait().unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(10);
        while credited(20461) == 0 && std::time::Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(100));
        }
        assert!(credited(20461) >= 5, "the orphan's time was credited: {} ticks", credited(20461));
        assert!(crate::spawner::pids_of(20461).is_empty(), "and nothing of the user is left, zombie included");
    }

    #[test]
    fn a_child_its_starter_waits_for_keeps_its_exit_status() {
        if unsafe { libc::geteuid() } != 0 {
            return;
        }
        adopt_orphans(Duration::from_millis(50)).unwrap();
        let (mut child, _waited) = spawn_waited(&mut Command::new("/bin/true")).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert!(child.wait().unwrap().success(), "its starter reads how it ended");
    }

    #[test]
    fn a_managed_guest_is_never_reaped_here() {
        if unsafe { libc::geteuid() } != 0 {
            return;
        }
        adopt_orphans(Duration::from_millis(50)).unwrap();
        let spec = GuestSpec { id: "managed.1", executable: "/bin/true", args: &[], uid: 20462, gid: 20462, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 };
        let mut child = spawn(&spec, &|_| None).unwrap();
        manage(child.id());
        std::thread::sleep(Duration::from_millis(300));
        assert!(child.wait().unwrap().success(), "the owner can still wait for its guest");
    }
}
