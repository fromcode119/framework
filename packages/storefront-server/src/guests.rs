//! The guests a spawner holds, by id. Starting a guest under an id that is held kills its predecessor and forgets it
//! first, as the Node spawner does (a replaced guest's predecessor may still be exiting).
//!
//! A guest of a translated program is made from the render parent when there is one (`render_parent`), and started
//! alone otherwise; either way it runs as its own user and stopping it stops everything of that user.

use crate::render_parent::RenderParent;
use crate::spawner::{self, GuestSpec};
use crate::watchdog::Watch;
use std::collections::HashMap;
use std::process::Child;
use std::sync::Mutex;

/// How a held guest was started: alone (the spawner's child), or made by the render parent under a name.
enum Started {
    Alone(Child),
    Made(String),
}

#[derive(Default)]
pub struct Guests {
    held: Mutex<HashMap<String, (Started, u32)>>,
    watches: Mutex<HashMap<String, Watch>>,
    parent: Option<RenderParent>,
}

impl Guests {
    pub fn with_parent(parent: RenderParent) -> Guests {
        Guests { held: Mutex::default(), watches: Mutex::default(), parent: Some(parent) }
    }

    /// The watch on the guest held under `id`: it ends when that guest is stopped or replaced, so the next one given the
    /// same user is not held to it.
    pub fn watched(&self, id: &str, watch: Watch) {
        if let Some(before) = self.watches.lock().unwrap().insert(id.to_string(), watch) {
            before.stop();
        }
    }

    fn unwatch(&self, id: &str) {
        if let Some(watch) = self.watches.lock().unwrap().remove(id) {
            watch.stop();
        }
    }

    pub fn start(&self, spec: &GuestSpec, source_env: &dyn Fn(&str) -> Option<String>) -> Result<u32, String> {
        let id = spawner::safe_id(spec.id)?.to_string();
        self.unwatch(&id);
        let mut held = self.held.lock().unwrap();
        if let Some((previous, previous_uid)) = held.remove(&id) {
            self.end(previous, previous_uid);
        }
        if let Some(parent) = self.parent.as_ref().filter(|parent| parent.makes(spec)) {
            spawner::preflight(spec)?;
            match parent.start(spec, &spawner::guest_env(spec, source_env)) {
                Ok((pid, name)) => {
                    spawner::prefer_to_stop(pid);
                    held.insert(id, (Started::Made(name), spec.uid));
                    return Ok(pid);
                }
                Err(error) => eprintln!("[spawner] {id} started alone: {error}"),
            }
        }
        let mut child = spawner::spawn(spec, source_env)?;
        let pid = child.id();
        spawner::prefer_to_stop(pid);
        // Its output is read for as long as it runs: a guest that writes into a pipe nobody empties stops at 64 KB.
        if let Some(out) = child.stdout.take() { Guests::forward(&id, "out", out); }
        if let Some(err) = child.stderr.take() { Guests::forward(&id, "err", err); }
        held.insert(id, (Started::Alone(child), spec.uid));
        Ok(pid)
    }

    /// The guest's own children are not stopped by stopping the guest: everything of its user goes.
    fn end(&self, started: Started, uid: u32) {
        spawner::kill_user(uid);
        match started {
            Started::Alone(mut child) => {
                let _ = child.kill();
                let _ = child.wait();
            }
            Started::Made(name) => {
                if let Some(parent) = &self.parent {
                    parent.stop(&name);
                }
            }
        }
    }

    fn forward(id: &str, stream: &'static str, source: impl std::io::Read + Send + 'static) {
        use std::io::{BufRead, BufReader};
        let id = id.to_string();
        std::thread::spawn(move || {
            for line in BufReader::new(source).split(b'\n').map_while(Result::ok) {
                eprintln!("[guest {id} {stream}] {}", String::from_utf8_lossy(&line));
            }
        });
    }

    /// Stops the guest held under `id`, if any.
    pub fn kill(&self, id: &str) -> bool {
        self.unwatch(id);
        let removed = self.held.lock().unwrap().remove(id);
        match removed {
            Some((started, uid)) => {
                self.end(started, uid);
                true
            }
            None => false,
        }
    }

    /// Stops every guest held, and the render parent (the app is gone).
    pub fn kill_all(&self) {
        let held: Vec<(Started, u32)> = self.held.lock().unwrap().drain().map(|(_, guest)| guest).collect();
        for (started, uid) in held {
            self.end(started, uid);
        }
        if let Some(parent) = &self.parent {
            parent.stop_all();
        }
    }

    pub fn is_held(&self, id: &str) -> bool {
        self.held.lock().unwrap().contains_key(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn root() -> bool {
        unsafe { libc::geteuid() == 0 }
    }

    /// The processes of `uid` still running once they have settled at `count`, or what runs after two seconds. A killed
    /// grandchild is an orphan: its zombie waits for the server's reaper, which this test does not run.
    fn settled(uid: u32, count: usize) -> usize {
        let deadline = std::time::Instant::now() + Duration::from_secs(2);
        loop {
            let left = spawner::running_pids_of(uid).len();
            if left == count || std::time::Instant::now() >= deadline {
                return left;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    // Every test runs as users of its own: tests run in parallel, and stopping a guest stops everything of its user.
    fn sleeper(id: &'static str, uid: u32, max_tasks: u64) -> GuestSpec<'static> {
        GuestSpec { id, executable: "/bin/sleep", args: &["30"], uid, gid: uid, max_tasks, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }
    }

    #[test]
    fn a_guest_that_writes_a_lot_is_not_blocked_by_its_own_output() {
        if !root() { return; }
        let guests = Guests::default();
        let spec = GuestSpec { id: "theme.chatty", executable: "/bin/sh", args: &["-c", "/usr/bin/head -c 200000 /dev/zero; /usr/bin/head -c 200000 /dev/zero >&2; : > /run/test-chatty/tmp/done"], uid: 20307, gid: 20307, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-chatty/tmp", app_gid: 1000 };
        std::fs::create_dir_all("/run/test-chatty/tmp").unwrap();
        let _ = std::fs::remove_file("/run/test-chatty/tmp/done");
        std::process::Command::new("chown").args(["20307", "/run/test-chatty/tmp"]).status().unwrap();
        std::process::Command::new("chmod").args(["755", "/run/test-chatty"]).status().unwrap();
        guests.start(&spec, &|_| None).unwrap();
        for _ in 0..150 {
            if std::path::Path::new("/run/test-chatty/tmp/done").exists() { break; }
            std::thread::sleep(Duration::from_millis(100));
        }
        assert!(std::path::Path::new("/run/test-chatty/tmp/done").exists(), "225 KB of output did not stop it: {:?} / {}", std::fs::read_dir("/run/test-chatty/tmp").map(|d| d.flatten().map(|e| e.file_name()).collect::<Vec<_>>()), std::process::Command::new("sh").args(["-c","ls -ld /run/test-chatty /run/test-chatty/tmp; ps -eo user,pid,stat,args | grep -c yes"]).output().map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default());
        guests.kill_all();
    }

    #[test]
    fn starting_under_a_held_id_kills_the_predecessor_first() {
        if !root() { return; }
        let guests = Guests::default();
        let first = guests.start(&sleeper("theme.1", 20301, 0), &|_| None).unwrap();
        let second = guests.start(&sleeper("theme.1", 20301, 0), &|_| None).unwrap();
        assert_ne!(first, second);
        std::thread::sleep(Duration::from_millis(100));
        assert!(!std::path::Path::new(&format!("/proc/{first}")).exists(), "the predecessor is gone");
        assert!(std::path::Path::new(&format!("/proc/{second}")).exists());
        guests.kill_all();
    }

    #[test]
    fn kill_stops_only_that_guest_and_kill_all_the_rest() {
        if !root() { return; }
        let guests = Guests::default();
        let a = guests.start(&sleeper("a.1", 20302, 0), &|_| None).unwrap();
        let b = guests.start(&sleeper("b.1", 20303, 0), &|_| None).unwrap();
        assert!(guests.kill("a.1"));
        assert!(!guests.kill("a.1"));
        assert!(!std::path::Path::new(&format!("/proc/{a}")).exists());
        assert!(std::path::Path::new(&format!("/proc/{b}")).exists());
        guests.kill_all();
        assert!(!guests.is_held("b.1"));
        assert!(!std::path::Path::new(&format!("/proc/{b}")).exists());
    }

    #[test]
    fn stopping_a_guest_stops_the_processes_it_started_too() {
        if !root() { return; }
        let guests = Guests::default();
        // The guest hands work to a detached grandchild and keeps running itself.
        let spec = GuestSpec { id: "tree.1", executable: "/bin/sh", args: &["-c", "(sleep 30 &) ; sleep 30"], uid: 20306, gid: 20306, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 };
        guests.start(&spec, &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert!(spawner::pids_of(20306).len() >= 2, "a grandchild runs beside the guest");
        assert!(guests.kill("tree.1"));
        assert_eq!(settled(20306, 0), 0, "nothing of the user is left");
        // And a replacement under the same id starts from nothing.
        guests.start(&spec, &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        guests.start(&GuestSpec { args: &["-c", "exec sleep 30"], ..spec }, &|_| None).unwrap();
        assert_eq!(settled(20306, 1), 1, "the predecessor's grandchild went with it");
        guests.kill_all();
        assert_eq!(settled(20306, 0), 0);
    }

    #[test]
    fn a_limit_the_kernel_refuses_is_an_error() {
        // A soft limit above the hard one is refused; the spawn path returns that error instead of starting without a limit.
        if !root() { return; }
        let error = spawner::set_task_limit(10, 5).unwrap_err();
        assert_eq!(error.raw_os_error(), Some(libc::EINVAL));
    }

    #[test]
    fn a_guest_held_to_a_task_limit_cannot_start_more_processes_than_it_allows() {
        if !root() { return; }
        let script = "for i in 1 2 3 4 5 6 7 8; do sleep 5 & done 2>/dev/null; sleep 5";
        let mut child = spawner::spawn(&GuestSpec { id: "fork.1", executable: "/bin/sh", args: &["-c", script], uid: 20305, gid: 20305, max_tasks: 3, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }, &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(500));
        let held = spawner::pids_of(20305).len();
        spawner::kill_user(20305);
        child.wait().ok();
        assert!(held >= 1 && held <= 3, "the user never held more than its limit of 3 processes: {held}");
    }
}
