//! The guests a spawner holds, by id. Starting a guest under an id that is held kills its predecessor and forgets it
//! first, as the Node spawner does (a replaced guest's predecessor may still be exiting).

use crate::spawner::{self, GuestSpec};
use std::collections::HashMap;
use std::process::Child;
use std::sync::Mutex;

#[derive(Default)]
pub struct Guests {
    held: Mutex<HashMap<String, (Child, u32)>>,
}

impl Guests {
    pub fn start(&self, spec: &GuestSpec, source_env: &dyn Fn(&str) -> Option<String>) -> Result<u32, String> {
        let id = spawner::safe_id(spec.id)?.to_string();
        let mut held = self.held.lock().unwrap();
        if let Some((mut previous, previous_uid)) = held.remove(&id) {
            // The guest's own children are not stopped by stopping the guest: everything of its user goes.
            spawner::kill_user(previous_uid);
            let _ = previous.kill();
            let _ = previous.wait();
        }
        let child = spawner::spawn(spec, source_env)?;
        let pid = child.id();
        held.insert(id, (child, spec.uid));
        Ok(pid)
    }

    /// Stops the guest held under `id`, if any.
    pub fn kill(&self, id: &str) -> bool {
        match self.held.lock().unwrap().remove(id) {
            Some((mut child, uid)) => {
                spawner::kill_user(uid);
                let _ = child.kill();
                let _ = child.wait();
                true
            }
            None => false,
        }
    }

    /// Stops every guest held (the app is gone).
    pub fn kill_all(&self) {
        for (_, (mut child, uid)) in self.held.lock().unwrap().drain() {
            spawner::kill_user(uid);
            let _ = child.kill();
            let _ = child.wait();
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

    fn sleeper(id: &'static str, uid: u32, max_tasks: u64) -> GuestSpec<'static> {
        GuestSpec { id, executable: "/bin/sleep", args: &["30"], uid, gid: uid, max_tasks, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }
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
        std::thread::sleep(Duration::from_millis(200));
        assert!(spawner::pids_of(20306).is_empty(), "nothing of the user is left");
        // And a replacement under the same id starts from nothing.
        guests.start(&spec, &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        guests.start(&GuestSpec { args: &["-c", "exec sleep 30"], ..spec }, &|_| None).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(spawner::pids_of(20306).len(), 1, "the predecessor's grandchild went with it");
        guests.kill_all();
        std::thread::sleep(Duration::from_millis(200));
        assert!(spawner::pids_of(20306).is_empty());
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
