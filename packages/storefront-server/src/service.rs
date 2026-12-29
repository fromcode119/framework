//! The spawner service. The storefront server starts as root, forks the spawner FIRST (it alone keeps root, with an
//! empty environment), and only then gives up root itself; it can never start a guest as another user again except by
//! asking the spawner over a socketpair, one JSON order per line. When the server is gone the channel closes and the
//! spawner stops every guest and exits (and the kernel stops it as well: it is a PDEATHSIG child).

use crate::guests::Guests;
use crate::spawner::{self, GuestSpec};
use crate::watchdog::{self, Limits};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

/// What the server asks of the spawner.
pub struct SpawnOrder {
    pub id: String,
    pub executable: String,
    pub args: Vec<String>,
    pub uid: u32,
    pub gid: u32,
    pub max_tasks: u64,
    pub cwd: Option<String>,
    pub writable: Vec<PathBuf>,
    pub limits: Limits,
}

impl SpawnOrder {
    fn to_json(&self) -> Value {
        json!({"op": "spawn", "id": self.id, "executable": self.executable, "args": self.args, "uid": self.uid, "gid": self.gid,
               "max_tasks": self.max_tasks, "cwd": self.cwd, "writable": self.writable,
               "cpu_percent": self.limits.cpu_percent, "memory_mb": self.limits.memory_mb, "disk_mb": self.limits.disk_mb, "max_inodes": self.limits.max_inodes})
    }
}

/// The first and last user a guest may run as: the guest range the image declares (the egress rule covers the same range).
pub const GUEST_UID_MIN: u32 = 20000;
pub const GUEST_UID_MAX: u32 = 21999;

/// What the spawner accepts from the server that gives it orders. The spawner is root and the server is not, so
/// an order that names a user, a directory to own or a directory to start in is a request from a less privileged
/// process: each is checked against what the spawner was configured with, never against what the order says.
#[derive(Clone, Debug)]
pub struct Trust {
    /// Directories a guest may be given are strictly below one of these.
    pub data_roots: Vec<PathBuf>,
    /// A program may start in one of these or below one.
    pub cwd_roots: Vec<PathBuf>,
}

impl Trust {
    /// A guest's user is in the guest range, its group is its own, and neither is the app's.
    pub fn identity(uid: u32, gid: u32, app_uid: u32, app_gid: u32) -> Result<(), String> {
        for (label, value) in [("uid", uid), ("gid", gid)] {
            if !(GUEST_UID_MIN..=GUEST_UID_MAX).contains(&value) {
                return Err(format!("refusing guest {label} {value}: outside the guest range {GUEST_UID_MIN}-{GUEST_UID_MAX}"));
            }
        }
        if uid != gid {
            return Err(format!("refusing guest {uid}:{gid}: a guest's group is its own user's number"));
        }
        if uid == app_uid || gid == app_gid {
            return Err("refusing a guest that would run as the app".into());
        }
        Ok(())
    }

    pub fn writable_dir<'a>(&self, dir: &'a Path) -> Result<&'a Path, String> {
        Trust::below(dir, &self.data_roots, false, "a writable directory")
    }

    pub fn cwd<'a>(&self, dir: &'a Path) -> Result<&'a Path, String> {
        Trust::below(dir, &self.cwd_roots, true, "a working directory")
    }

    /// Absolute, spelled plainly (no `..`, `.`, empty or doubled components, no NUL), and inside a root.
    fn below<'a>(dir: &'a Path, roots: &[PathBuf], root_itself: bool, what: &str) -> Result<&'a Path, String> {
        use std::path::Component;
        let text = dir.to_str().ok_or_else(|| format!("refusing {what}: not text"))?;
        if !dir.is_absolute() || text.contains('\0') || text.contains("//") || (text.len() > 1 && text.ends_with('/')) {
            return Err(format!("refusing {what} {text:?}: not an absolute path spelled plainly"));
        }
        if text.split('/').any(|part| part == "." || part == "..") || dir.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) {
            return Err(format!("refusing {what} {text}: it is not spelled plainly (no \"..\" or \".\")"));
        }
        let inside = roots.iter().any(|root| (root_itself && dir == root.as_path()) || (dir.starts_with(root) && dir != root.as_path()));
        if inside { Ok(dir) } else { Err(format!("refusing {what} {text}: outside what this spawner is configured to touch")) }
    }
}

/// The server's end: asks, never acts.
pub struct Client {
    stream: Mutex<(UnixStream, BufReader<UnixStream>)>,
}

impl Client {
    pub fn new(stream: UnixStream) -> Result<Client, String> {
        let reader = BufReader::new(stream.try_clone().map_err(|e| format!("spawner channel: {e}"))?);
        Ok(Client { stream: Mutex::new((stream, reader)) })
    }

    fn ask(&self, order: Value) -> Result<Value, String> {
        let mut guard = self.stream.lock().unwrap();
        let (stream, reader) = &mut *guard;
        writeln!(stream, "{order}").map_err(|e| format!("spawner channel: {e}"))?;
        let mut line = String::new();
        if reader.read_line(&mut line).map_err(|e| format!("spawner channel: {e}"))? == 0 {
            return Err("spawner channel closed".into());
        }
        let reply: Value = serde_json::from_str(&line).map_err(|e| format!("spawner reply: {e}"))?;
        if reply["ok"].as_bool() == Some(true) { Ok(reply) } else { Err(reply["error"].as_str().unwrap_or("spawner refused").to_string()) }
    }

    pub fn spawn(&self, order: &SpawnOrder) -> Result<u32, String> {
        self.ask(order.to_json()).map(|reply| reply["pid"].as_u64().unwrap_or(0) as u32)
    }

    /// Makes the guest's two directories (`host`: the app writes the files it reads; `guest`: the guest's own, where its
    /// socket goes) without starting it, so the app can put files in before the program runs. Idempotent.
    pub fn prepare(&self, id: &str, uid: u32, gid: u32) -> Result<(PathBuf, PathBuf), String> {
        self.ask(json!({"op": "prepare", "id": id, "uid": uid, "gid": gid})).map(|reply| (PathBuf::from(reply["host_dir"].as_str().unwrap_or_default()), PathBuf::from(reply["guest_dir"].as_str().unwrap_or_default())))
    }

    pub fn kill(&self, id: &str) -> Result<bool, String> {
        self.ask(json!({"op": "kill", "id": id})).map(|reply| reply["killed"].as_bool().unwrap_or(false))
    }
}

/// Serves orders until the channel closes, then stops every guest. Runs as root, in the spawner. With `parent`, a guest
/// of a translated program is made from the render parent it describes (`render_parent`).
pub fn serve(stream: UnixStream, runtime_dir: &Path, app_uid: u32, app_gid: u32, trust: &Trust, parent: Option<crate::render_parent::Setup>) {
    let guests = parent.map(|setup| Guests::with_parent(crate::render_parent::RenderParent::new(setup))).unwrap_or_default();
    let mut writer = match stream.try_clone() {
        Ok(writer) => writer,
        Err(_) => return,
    };
    for line in BufReader::new(stream).lines() {
        let Ok(line) = line else { break };
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(order) => handle(&guests, runtime_dir, app_uid, app_gid, trust, &order).map(|mut ok| { ok["ok"] = json!(true); ok }).unwrap_or_else(|error| json!({"ok": false, "error": error})),
            Err(error) => json!({"ok": false, "error": format!("bad order: {error}")}),
        };
        if writeln!(writer, "{reply}").is_err() {
            break;
        }
    }
    // The server is gone: nothing it started may keep running.
    guests.kill_all();
}

/// What a stopped guest left on disk goes with it: the app cannot empty the directory the guest wrote into. Tried again
/// for a moment while its last process ends; a guest started later under the same id is given new directories.
fn remove_dir_of(runtime_dir: &Path, id: &str) {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.')) || id.starts_with('.') {
        return;
    }
    let dir = runtime_dir.join(id);
    for _ in 0..50 {
        match std::fs::remove_dir_all(&dir) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => std::thread::sleep(Duration::from_millis(10)),
            _ => return,
        }
    }
    eprintln!("[spawner] {id}: its directory {} was not removed", dir.display());
}

fn handle(guests: &Guests, runtime_dir: &Path, app_uid: u32, app_gid: u32, trust: &Trust, order: &Value) -> Result<Value, String> {
    let text = |key: &str| order[key].as_str().map(str::to_string);
    let number = |key: &str| order[key].as_u64().unwrap_or(0);
    match order["op"].as_str() {
        Some("kill") => {
            let id = text("id").unwrap_or_default();
            let killed = guests.kill(&id);
            remove_dir_of(runtime_dir, &id);
            Ok(json!({"killed": killed}))
        }
        Some("prepare") => {
            let id = text("id").ok_or("order has no id")?;
            let (uid, gid) = (number("uid") as u32, number("gid") as u32);
            Trust::identity(uid, gid, app_uid, app_gid)?;
            spawner::restrict_shared_dirs(&crate::watchdog::SHARED_DIRS, app_gid)?;
            let prepared = spawner::prepare(runtime_dir, &id, uid, gid, app_uid, app_gid, &[])?;
            Ok(json!({"host_dir": prepared.host_dir, "guest_dir": prepared.guest_dir, "warnings": prepared.warnings}))
        }
        Some("spawn") => {
            let id = text("id").ok_or("order has no id")?;
            let executable = text("executable").ok_or("order has no executable")?;
            let args: Vec<String> = order["args"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default();
            let (uid, gid) = (number("uid") as u32, number("gid") as u32);
            let writable: Vec<PathBuf> = order["writable"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(PathBuf::from)).collect()).unwrap_or_default();
            // Nothing the order names is trusted: the user, every directory and the working directory are checked first.
            Trust::identity(uid, gid, app_uid, app_gid)?;
            let cwd = text("cwd");
            if let Some(dir) = cwd.as_deref() { trust.cwd(Path::new(dir))?; }
            for dir in &writable { trust.writable_dir(dir)?; }
            // Directories first (links refused), then the guest: the program only ever starts into directories made here.
            let shared = crate::watchdog::SHARED_DIRS;
            spawner::restrict_shared_dirs(&shared, app_gid)?;
            let writable_refs: Vec<&Path> = writable.iter().map(PathBuf::as_path).collect();
            let prepared = spawner::prepare(runtime_dir, &id, uid, gid, app_uid, app_gid, &writable_refs)?;
            let tmp = prepared.guest_dir.join("tmp");
            let args_refs: Vec<&str> = args.iter().map(String::as_str).collect();
            let spec = GuestSpec { id: &id, executable: &executable, args: &args_refs, uid, gid, max_tasks: number("max_tasks"), cwd: cwd.as_deref(), tmp_dir: tmp.to_str().ok_or("tmp path is not text")?, app_gid };
            let pid = guests.start(&spec, &|key| std::env::var(key).ok())?;
            let limits = Limits { cpu_percent: order["cpu_percent"].as_f64().unwrap_or(0.0), memory_mb: order["memory_mb"].as_f64().unwrap_or(0.0), disk_mb: order["disk_mb"].as_f64().unwrap_or(0.0), max_inodes: number("max_inodes") };
            if limits.cpu_percent > 0.0 || limits.memory_mb > 0.0 || limits.disk_mb > 0.0 {
                let mut dirs = vec![prepared.guest_dir.clone()];
                dirs.extend(writable.iter().cloned());
                let watched_id = id.clone();
                // The watchdog stops the whole user; the breach is the guest's own stderr's business here.
                guests.watched(&id, watchdog::watch(uid, dirs, limits, Duration::from_millis(watchdog::SAMPLE_MS), Box::new(move |reason| eprintln!("[spawner] {watched_id}: {reason} — stopped"))));
            }
            Ok(json!({"pid": pid, "warnings": prepared.warnings}))
        }
        other => Err(format!("unknown order {other:?}")),
    }
}

/// Gives up root: groups, gid, uid in that order, and refuses if root can still be regained.
pub fn drop_privileges(uid: u32, gid: u32) -> Result<(), String> {
    if uid == 0 || gid == 0 {
        return Err("refusing to run as root: the app user must not be uid or gid 0".into());
    }
    unsafe {
        if libc::setgroups(0, std::ptr::null()) != 0 || libc::setgid(gid) != 0 || libc::setuid(uid) != 0 {
            return Err(format!("could not drop to {uid}:{gid}: {}", std::io::Error::last_os_error()));
        }
        if libc::setuid(0) == 0 || libc::geteuid() == 0 {
            return Err("still root after dropping: refusing to continue".into());
        }
    }
    Ok(())
}

/// Forks the spawner, THEN drops root in this process. Call before any thread exists (before the async runtime).
/// Returns the client; the spawner child never returns.
pub fn fork_spawner(runtime_dir: &Path, app_uid: u32, app_gid: u32, trust: &Trust, parent: Option<crate::render_parent::Setup>) -> Result<Client, String> {
    if app_uid == 0 || app_gid == 0 || (GUEST_UID_MIN..=GUEST_UID_MAX).contains(&app_uid) || (GUEST_UID_MIN..=GUEST_UID_MAX).contains(&app_gid) {
        return Err(format!("spawner: refusing app ids {app_uid}:{app_gid}: root and the guest range are not the app"));
    }
    if unsafe { libc::geteuid() } != 0 {
        return Err("spawner: not root, so it cannot start guests as another user".into());
    }
    let (server_end, spawner_end) = UnixStream::pair().map_err(|e| format!("spawner channel: {e}"))?;
    match unsafe { libc::fork() } {
        -1 => Err(format!("fork failed: {}", std::io::Error::last_os_error())),
        0 => {
            drop(server_end);
            unsafe {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL as libc::c_ulong, 0, 0, 0);
                // Nothing of the server's environment: no secrets, nothing a guest could inherit by mistake.
                libc::clearenv();
            }
            serve(spawner_end, runtime_dir, app_uid, app_gid, trust, parent);
            std::process::exit(0);
        }
        _child => {
            drop(spawner_end);
            drop_privileges(app_uid, app_gid)?;
            Client::new(server_end)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn root() -> bool {
        unsafe { libc::geteuid() == 0 }
    }

    fn alive(pid: u32) -> bool {
        Path::new(&format!("/proc/{pid}")).exists() && !std::fs::read_to_string(format!("/proc/{pid}/stat")).map(|s| s.contains(") Z")).unwrap_or(true)
    }

    fn trust_for(data: &str) -> Trust {
        Trust { data_roots: vec![PathBuf::from(data)], cwd_roots: vec![PathBuf::from("/")] }
    }

    fn order(id: &str, uid: u32, script: &str) -> SpawnOrder {
        SpawnOrder { id: id.into(), executable: "/bin/sh".into(), args: vec!["-c".into(), script.into()], uid, gid: uid, max_tasks: 0, cwd: Some("/".into()), writable: vec![], limits: Limits::default() }
    }

    #[test]
    fn the_service_starts_a_guest_as_its_user_kills_it_and_stops_everything_when_the_channel_closes() {
        if !root() { return; }
        let runtime = tempfile::Builder::new().tempdir_in("/run").unwrap();
        let (server, spawner_end) = UnixStream::pair().unwrap();
        let runtime_path = runtime.path().to_path_buf();
        let service = std::thread::spawn(move || serve(spawner_end, &runtime_path, 1000, 1000, &trust_for("/"), None));
        let client = Client::new(server).unwrap();
        let pid = client.spawn(&order("svc.1", 20601, "exec sleep 60")).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        let owner = std::fs::read_to_string(format!("/proc/{pid}/status")).unwrap();
        assert!(owner.lines().any(|l| l.starts_with("Uid:") && l.contains("20601")), "the guest runs as its own user: {owner}");
        assert!(runtime.path().join("svc.1").join("guest").join("tmp").is_dir(), "its TMPDIR was made");
        assert!(client.kill("svc.1").unwrap());
        std::thread::sleep(Duration::from_millis(200));
        assert!(!alive(pid));
        assert!(!runtime.path().join("svc.1").exists(), "what it wrote goes with it");
        // A guest left running, then the channel closes: the service stops it.
        let second = client.spawn(&order("svc.2", 20602, "exec sleep 60")).unwrap();
        drop(client);
        service.join().unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert!(!alive(second), "nothing outlives the server");
        // Bad orders are refused, not obeyed.
        let (s2, e2) = UnixStream::pair().unwrap();
        let rp = runtime.path().to_path_buf();
        let t = std::thread::spawn(move || serve(e2, &rp, 1000, 1000, &trust_for("/"), None));
        let c2 = Client::new(s2).unwrap();
        assert!(c2.spawn(&order("../escape", 20603, "true")).is_err());
        assert!(c2.spawn(&order("svc.3", 0, "true")).is_err(), "a guest that would be root is refused");
        for uid in [1000u32, 19999, 22000] {
            assert!(c2.spawn(&order("svc.4", uid, "true")).is_err(), "uid {uid} is outside the guest range");
        }
        let mut split = order("svc.5", 20604, "true");
        split.gid = 20605;
        assert!(c2.spawn(&split).is_err(), "a guest's group is its own");
        let (host, guest) = c2.prepare("svc.6", 20606, 20606).unwrap();
        assert_eq!((host.ends_with("svc.6/host"), guest.ends_with("svc.6/guest")), (true, true));
        assert!(host.is_dir() && guest.join("tmp").is_dir(), "prepared without starting anything");
        assert!(c2.prepare("svc.6", 1000, 1000).is_err(), "prepare checks the identity like spawn does");
        drop(c2);
        t.join().unwrap();
    }

    /// Run as a child of the next test: the process drops root and reports what it is.
    #[test]
    fn drop_helper() {
        if std::env::var("FC_SERVICE_HELPER").as_deref() != Ok("drop") { return; }
        let refused_zero = drop_privileges(0, 0).is_err();
        let dropped = drop_privileges(20610, 20610);
        let root_back = unsafe { libc::setuid(0) } == 0;
        println!("HELPER dropped={} euid={} refused_zero={refused_zero} root_regained={root_back}", dropped.is_ok(), unsafe { libc::geteuid() });
    }

    #[test]
    fn dropping_root_is_final_and_refuses_uid_zero() {
        if !root() { return; }
        let out = Command::new(std::env::current_exe().unwrap()).args(["--exact", "service::tests::drop_helper", "--nocapture", "--test-threads=1"]).env("FC_SERVICE_HELPER", "drop").output().unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(text.contains("HELPER dropped=true euid=20610 refused_zero=true root_regained=false"), "{text}");
    }

    /// Run as a child of the next test: starts a guest through the spawner path, reports its pid, then waits.
    #[test]
    fn pdeath_helper() {
        if std::env::var("FC_SERVICE_HELPER").as_deref() != Ok("pdeath") { return; }
        let spec = GuestSpec { id: "pd.1", executable: "/bin/sleep", args: &["60"], uid: 20620, gid: 20620, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/x/tmp", app_gid: 1000 };
        let child = spawner::spawn(&spec, &|_| None).unwrap();
        println!("GUESTPID {}", child.id());
        std::thread::sleep(Duration::from_secs(60));
    }

    #[test]
    fn a_guest_dies_with_the_process_that_started_it() {
        if !root() { return; }
        let mut helper = Command::new(std::env::current_exe().unwrap()).args(["--exact", "service::tests::pdeath_helper", "--nocapture", "--test-threads=1"]).env("FC_SERVICE_HELPER", "pdeath").stdout(std::process::Stdio::piped()).spawn().unwrap();
        let mut lines = BufReader::new(helper.stdout.take().unwrap()).lines();
        let pid: u32 = loop {
            let line = lines.next().expect("the helper reported a guest").unwrap();
            if let Some(at) = line.find("GUESTPID ") { break line[at + 9..].trim().parse().unwrap(); }
        };
        assert!(alive(pid), "the guest is running");
        helper.kill().unwrap();
        helper.wait().unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert!(!alive(pid), "the guest died with its parent: {:?}", std::fs::read_to_string(format!("/proc/{pid}/stat")));
    }

    #[test]
    fn what_an_order_names_is_checked_against_what_the_spawner_is_configured_with() {
        let trust = Trust { data_roots: vec![PathBuf::from("/app/data/plugins")], cwd_roots: vec![PathBuf::from("/app")] };
        assert!(trust.writable_dir(Path::new("/app/data/plugins/cms")).is_ok());
        for bad in ["/etc", "/app/data/plugins", "/app/data/plugins/../../etc", "/app/data/plugins/./x", "/app/data/plugins//x", "/app/data/plugins/x/", "/app/data/plugins-evil/x", "relative/x"] {
            assert!(trust.writable_dir(Path::new(bad)).is_err(), "{bad}");
        }
        assert!(trust.cwd(Path::new("/app")).is_ok(), "the root itself is a working directory");
        assert!(trust.cwd(Path::new("/app/packages/frontend")).is_ok());
        for bad in ["/etc", "/app/../etc", "/application"] {
            assert!(trust.cwd(Path::new(bad)).is_err(), "{bad}");
        }
        assert!(Trust::identity(20001, 20001, 1000, 1000).is_ok());
        assert!(Trust::identity(20001, 20001, 20001, 1000).is_err(), "never the app's own");
    }

    #[test]
    fn the_service_refuses_directories_and_a_start_directory_outside_its_roots() {
        if !root() { return; }
        let runtime = tempfile::Builder::new().tempdir_in("/run").unwrap();
        let victim = tempfile::Builder::new().tempdir_in("/run").unwrap();
        let (server, spawner_end) = UnixStream::pair().unwrap();
        let runtime_path = runtime.path().to_path_buf();
        let trust = Trust { data_roots: vec![runtime.path().join("data")], cwd_roots: vec![PathBuf::from("/run/allowed")] };
        let service = std::thread::spawn(move || serve(spawner_end, &runtime_path, 1000, 1000, &trust, None));
        let client = Client::new(server).unwrap();
        let mut o = order("trust.1", 20630, "true");
        o.writable = vec![victim.path().to_path_buf()];
        assert!(client.spawn(&o).is_err(), "a directory outside the data root is not chowned");
        o.writable = vec![];
        o.cwd = Some("/".into());
        assert!(client.spawn(&o).is_err(), "a start directory outside the roots is refused");
        use std::os::unix::fs::MetadataExt;
        assert_eq!(std::fs::metadata(victim.path()).unwrap().uid(), 0, "nothing was given to the guest");
        drop(client);
        service.join().unwrap();
    }
}
