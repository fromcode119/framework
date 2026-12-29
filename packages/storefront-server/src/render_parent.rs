//! The render parent: one `template-renderer parent` that loads the document's program (built with the image) and
//! draws one document with it, and from which every program guest is made (`fork`) instead of being started on its
//! own. A guest made this way shares with every other one what the parent loaded and ran, and keeps only its own
//! program and what it makes: measured on one site, 3.8 MB of its own instead of 5.4 MB started alone. It runs as its
//! own user, with the same environment, directories and limits as a guest started alone, and ends with the parent.
//!
//! The parent runs as root, since it makes each guest as that guest's user, so everything it reads before a guest is
//! made is checked first to be root's and writable by no one else: the binary, its data, the document program, the
//! prelude that program links to and the request it draws first. A build that is not root's (a development checkout)
//! or is not there leaves every guest started alone, as before.

use crate::spawner::GuestSpec;
use serde_json::{json, Map, Value};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::MetadataExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// How long the parent may take to load and draw its first document, and to answer an order.
const READY_TIMEOUT: Duration = Duration::from_secs(60);
const ANSWER_TIMEOUT: Duration = Duration::from_secs(10);
/// A parent that could not start is not tried again before this; guests start alone meanwhile.
const RETRY_AFTER: Duration = Duration::from_secs(60);

/// What the parent runs and reads, all in the app's build.
#[derive(Clone, Debug)]
pub struct Setup {
    pub binary: PathBuf,
    pub program: PathBuf,
    /// The requests the parent answers before it makes any guest: the document, then the world's framework code
    /// (`ProgramWorld.warm`), so every guest shares what answering them made.
    pub warms: Vec<PathBuf>,
    /// Every file or directory the parent reads as root: each must be root's and writable by no one else.
    pub reads: Vec<PathBuf>,
}

impl Setup {
    /// The parent of the storefront build in `app` (`packages/frontend`).
    pub fn in_app(app: &Path) -> Setup {
        let host = app.join("dist-host");
        let (binary, program) = (host.join("template-renderer"), host.join("lyite-document").join("program.json"));
        let warms = vec![app.join("lyite").join("document-warm.http"), app.join("lyite").join("world-warm.http")];
        let mut reads = vec![binary.clone(), host.join("lyite-icu.dat"), host.join("lyite-document"), host.join("lyite-prelude")];
        reads.extend(warms.iter().cloned());
        Setup { binary, program, warms, reads }
    }

    /// Every path the parent reads, and every directory above one, is root's, not a link, and writable by root alone.
    /// A directory is checked with everything in it. No link is followed anywhere: a path that leads through one is
    /// refused, so what is checked is what the parent opens.
    pub fn check(&self) -> Result<(), String> {
        for path in &self.reads {
            if fs::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))? != *path {
                return Err(format!("{} leads through a link", path.display()));
            }
            let mut above = path.parent();
            while let Some(dir) = above {
                root_only(dir)?;
                above = dir.parent();
            }
            root_tree(path)?;
        }
        Ok(())
    }
}

fn root_only(path: &Path) -> Result<fs::Metadata, String> {
    let meta = fs::symlink_metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if meta.file_type().is_symlink() {
        return Err(format!("{} is a link", path.display()));
    }
    if meta.uid() != 0 || meta.mode() & 0o022 != 0 {
        return Err(format!("{} is not root's alone (owner {}, mode {:o})", path.display(), meta.uid(), meta.mode() & 0o7777));
    }
    Ok(meta)
}

fn root_tree(path: &Path) -> Result<(), String> {
    let meta = root_only(path)?;
    if meta.is_dir() {
        for entry in fs::read_dir(path).map_err(|e| format!("{}: {e}", path.display()))? {
            root_tree(&entry.map_err(|e| e.to_string())?.path())?;
        }
    } else if !meta.is_file() {
        return Err(format!("{} is not a file or a directory", path.display()));
    }
    Ok(())
}

struct Running {
    child: Child,
    stdin: ChildStdin,
    answers: Receiver<Value>,
}

impl Running {
    fn ask(&mut self, order: Value) -> Result<Value, String> {
        let id = order["id"].clone();
        writeln!(self.stdin, "{order}").and_then(|_| self.stdin.flush()).map_err(|e| format!("render parent: {e}"))?;
        let answer = self.answers.recv_timeout(ANSWER_TIMEOUT).map_err(|_| "render parent: no answer".to_string())?;
        if answer["id"] != id {
            return Err(format!("render parent: an answer for {} came to {}", answer["id"], id));
        }
        Ok(answer)
    }

    fn end(mut self) {
        drop(self.stdin);
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default)]
struct State {
    running: Option<Running>,
    failed_at: Option<Instant>,
    made: u64,
}

pub struct RenderParent {
    setup: Setup,
    state: Mutex<State>,
}

impl RenderParent {
    pub fn new(setup: Setup) -> RenderParent {
        RenderParent { setup, state: Mutex::new(State::default()) }
    }

    /// Whether a guest of this program is one the parent makes: the renderer serving a program, nothing else.
    pub fn makes(&self, spec: &GuestSpec) -> bool {
        Path::new(spec.executable) == self.setup.binary && spec.args.first() == Some(&"serve")
    }

    /// Makes the guest from the parent, started first if it is not running. Returns its pid and the name the parent
    /// knows it by (to stop it). Err when there is no parent to make it: the caller then starts it alone.
    pub fn start(&self, spec: &GuestSpec, env: &[(String, String)]) -> Result<(u32, String), String> {
        let mut state = self.state.lock().unwrap();
        if state.running.as_mut().is_some_and(|running| !matches!(running.child.try_wait(), Ok(None))) {
            if let Some(running) = state.running.take() {
                running.end();
            }
        }
        if state.running.is_none() {
            if state.failed_at.is_some_and(|at| at.elapsed() < RETRY_AFTER) {
                return Err("render parent: not running".into());
            }
            match self.launch(env) {
                Ok(running) => {
                    state.running = Some(running);
                    state.failed_at = None;
                }
                Err(error) => {
                    state.failed_at = Some(Instant::now());
                    return Err(error);
                }
            }
        }
        state.made += 1;
        // A name of its own each time: a guest stopped under the same id may not be collected yet.
        let name = format!("{}#{}", spec.id, state.made);
        let mut order = json!({"op": "start", "id": name, "args": spec.args, "uid": spec.uid, "gid": spec.gid, "cwd": spec.cwd,
                               "env": env.iter().map(|(k, v)| (k.clone(), Value::String(v.clone()))).collect::<Map<_, _>>()});
        if spec.max_tasks > 0 {
            order["max_tasks"] = json!(spec.max_tasks);
        }
        let running = state.running.as_mut().expect("running");
        match running.ask(order) {
            Ok(answer) if answer["ok"] == true => Ok((answer["pid"].as_u64().unwrap_or(0) as u32, name)),
            Ok(answer) => Err(format!("render parent: {}", answer["error"].as_str().unwrap_or("refused"))),
            Err(error) => {
                if let Some(running) = state.running.take() {
                running.end();
            }
                state.failed_at = Some(Instant::now());
                Err(error)
            }
        }
    }

    /// Stops a guest it made, by the name `start` returned.
    pub fn stop(&self, name: &str) {
        let mut state = self.state.lock().unwrap();
        if let Some(running) = state.running.as_mut() {
            if running.ask(json!({"op": "stop", "id": name})).is_err() {
                if let Some(running) = state.running.take() {
                running.end();
            }
            }
        }
    }

    /// Ends the parent, and with it every guest it made.
    pub fn stop_all(&self) {
        let running = self.state.lock().unwrap().running.take();
        if let Some(running) = running {
            running.end();
        }
    }

    fn launch(&self, env: &[(String, String)]) -> Result<Running, String> {
        if unsafe { libc::geteuid() } != 0 {
            return Err("render parent: not root, so it cannot make a guest as another user".into());
        }
        self.setup.check().map_err(|e| format!("render parent: {e}"))?;
        let mut command = Command::new(&self.setup.binary);
        command.args(["parent", "--program"]).arg(&self.setup.program);
        for warm in &self.setup.warms {
            command.arg("--warm").arg(warm);
        }
        command
            .env_clear()
            .envs(env.iter().filter(|(key, _)| key != "TMPDIR").cloned())
            .current_dir("/")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        unsafe {
            command.pre_exec(|| {
                // Apart from the guests started alone (see `spawner::spawn`). Those made here share its session, and what
                // they run is drawn by the renderer, which offers a program no way to signal a process.
                if libc::setsid() < 0 {
                    return Err(std::io::Error::last_os_error());
                }
                // Nothing the spawner holds open reaches the parent (see `spawner::spawn`).
                const CLOSE_RANGE_CLOEXEC: u32 = 4;
                if libc::syscall(libc::SYS_close_range, 3u32, u32::MAX, CLOSE_RANGE_CLOEXEC) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
                if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL as libc::c_ulong, 0, 0, 0) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let mut child = command.spawn().map_err(|e| format!("render parent: {e}"))?;
        crate::reaper::manage(child.id());
        let (stdin, stdout, stderr) = (child.stdin.take(), child.stdout.take(), child.stderr.take());
        let (Some(stdin), Some(stdout), Some(stderr)) = (stdin, stdout, stderr) else {
            let _ = child.kill();
            let _ = child.wait();
            return Err("render parent: no pipes".into());
        };
        std::thread::spawn(move || {
            for line in BufReader::new(stderr).split(b'\n').map_while(Result::ok) {
                eprintln!("[render parent] {}", String::from_utf8_lossy(&line));
            }
        });
        let (send, answers) = mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(said) = serde_json::from_str::<Value>(&line) else { continue };
                // A guest that ended is collected by the parent; the spawner learns of it when it stops or replaces it.
                if said.get("exited").is_none() && send.send(said).is_err() {
                    break;
                }
            }
        });
        match answers.recv_timeout(READY_TIMEOUT) {
            Ok(ready) if ready["ready"] == true => {
                eprintln!("[spawner] render parent {} ready: program guests are made from it", child.id());
                Ok(Running { child, stdin, answers })
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                Err("render parent: did not start".into())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::guests::Guests;
    use std::os::unix::fs::PermissionsExt;

    /// The renderer to test with (`RENDER_PARENT_TEST_BIN`, its ICU data beside it): only as root, and only with one.
    fn renderer() -> Option<PathBuf> {
        let binary = PathBuf::from(std::env::var("RENDER_PARENT_TEST_BIN").ok()?);
        (unsafe { libc::geteuid() } == 0 && binary.is_file()).then_some(binary)
    }

    fn parent_of(pid: u32) -> Option<u32> {
        let stat = fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
        stat[stat.rfind(')')? + 2..].split(' ').nth(1)?.parse().ok()
    }

    fn running(pid: u32) -> bool {
        fs::read_to_string(format!("/proc/{pid}/stat")).is_ok_and(|stat| !stat[stat.rfind(')').unwrap_or(0) + 2..].starts_with('Z'))
    }

    fn settle(what: impl Fn() -> bool) -> bool {
        for _ in 0..100 {
            if what() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        false
    }

    /// A build laid out as the image lays it out, with a document program of its own.
    fn build(binary: &Path) -> (tempfile::TempDir, Setup) {
        let dir = tempfile::Builder::new().tempdir_in("/run").unwrap();
        fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o755)).unwrap();
        let app = dir.path().join("frontend");
        let host = app.join("dist-host");
        for sub in ["lyite-document", "lyite-prelude"] {
            fs::create_dir_all(host.join(sub)).unwrap();
        }
        fs::create_dir_all(app.join("lyite")).unwrap();
        fs::copy(binary, host.join("template-renderer")).unwrap();
        fs::copy(binary.with_file_name("lyite-icu.dat"), host.join("lyite-icu.dat")).unwrap();
        let source = dir.path().join("source");
        fs::create_dir_all(&source).unwrap();
        fs::write(source.join("document.ts"), "export function document(request: any): string {\n  return '<p>' + request.text + '</p>';\n}\nexport function warm(): boolean {\n  return true;\n}\n").unwrap();
        fs::write(source.join("tsconfig.json"), r#"{"compilerOptions":{"module":"esnext","moduleResolution":"bundler","target":"esnext","noLib":true,"types":[]},"include":["document.ts"]}"#).unwrap();
        fs::write(source.join("build.json"), format!(r#"{{"tsconfig":"tsconfig.json","entries":[{{"file":"document.ts","export":"document"}},{{"file":"document.ts","export":"warm"}}],"out":{:?}}}"#, host.join("lyite-document/program.json").to_string_lossy())).unwrap();
        let built = Command::new(host.join("template-renderer")).arg("build").arg(source.join("build.json")).output().unwrap();
        assert!(built.status.success(), "{}", String::from_utf8_lossy(&built.stderr));
        fs::write(app.join("lyite/document-warm.http"), "POST /logic/document\n{\"args\":[{\"text\":\"first\"}]}\n").unwrap();
        fs::write(app.join("lyite/world-warm.http"), "POST /logic/warm\n{\"args\":[]}\n").unwrap();
        (dir, Setup::in_app(&app))
    }

    fn guest<'a>(setup: &'a Setup, id: &'a str, uid: u32, args: &'a [&'a str]) -> GuestSpec<'a> {
        GuestSpec { id, executable: setup.binary.to_str().unwrap(), args, uid, gid: uid, max_tasks: 0, cwd: Some("/"), tmp_dir: "/run/test-guest/tmp", app_gid: 1000 }
    }

    #[test]
    fn a_program_guest_is_made_from_the_parent_as_its_own_user_and_stops_with_it() {
        let Some(binary) = renderer() else { return };
        let (dir, setup) = build(&binary);
        // Where a guest of any user may make its socket.
        let sockets = dir.path().join("sockets");
        fs::create_dir(&sockets).unwrap();
        fs::set_permissions(&sockets, fs::Permissions::from_mode(0o1777)).unwrap();
        let socket = sockets.join("s.sock");
        let program = setup.program.to_str().unwrap().to_string();
        let listen = format!("unix:{}", socket.display());
        let templates = dir.path().join("source").to_str().unwrap().to_string();
        let args = ["serve", &templates, "--program", &program, "--listen", &listen];
        let guests = Guests::with_parent(RenderParent::new(setup.clone()));
        let made = guests.start(&guest(&setup, "made.1", 20711, &args), &|_| None).unwrap();
        let parent = parent_of(made).unwrap();
        assert_ne!(parent, std::process::id(), "made by the render parent, not started here");
        // The pid is answered at the fork; the user is taken right after, before anything of the guest's runs.
        let user = |pid: u32| fs::read_to_string(format!("/proc/{pid}/status")).unwrap_or_default();
        assert!(settle(|| user(made).lines().any(|l| l.starts_with("Uid:") && l.split_whitespace().skip(1).all(|v| v == "20711"))), "{}", user(made));
        let status = user(made);
        assert!(status.lines().any(|l| l.starts_with("Groups:") && l.split_whitespace().count() == 1), "no supplementary groups: {status}");
        assert!(settle(|| socket.exists()), "the guest serves");
        // Its output is its own pipe to the parent, never the parent's answers to the spawner; it reads nothing.
        let fd = |pid: u32, n: u32| fs::read_link(format!("/proc/{pid}/fd/{n}")).unwrap();
        assert_eq!(fd(made, 0), PathBuf::from("/dev/null"));
        assert_ne!(fd(made, 1), fd(parent, 1), "the guest cannot write the parent's answers");
        assert_ne!(fd(made, 2), fd(parent, 1));
        // Replaced under the same id at once: the predecessor goes and the new one is made by the same parent.
        let _ = fs::remove_file(&socket);
        let again = guests.start(&guest(&setup, "made.1", 20711, &args), &|_| None).unwrap();
        assert_ne!(again, made);
        assert!(settle(|| !running(made)), "the predecessor is gone");
        assert_eq!(parent_of(again), Some(parent));
        assert!(guests.kill("made.1"));
        assert!(settle(|| !running(again)), "stopped");
        let last = guests.start(&guest(&setup, "made.2", 20712, &args), &|_| None).unwrap();
        guests.kill_all();
        assert!(settle(|| !running(last) && !running(parent)), "the parent and what it made end with the spawner's guests");
    }

    #[test]
    fn a_build_that_is_not_roots_alone_starts_every_guest_alone() {
        let Some(binary) = renderer() else { return };
        let (dir, setup) = build(&binary);
        std::os::unix::fs::chown(&setup.warms[0], Some(1000), None).unwrap();
        assert!(setup.check().unwrap_err().contains("document-warm.http"));
        let program = setup.program.to_str().unwrap().to_string();
        let listen = format!("unix:{}", dir.path().join("t.sock").display());
        let templates = dir.path().join("source").to_str().unwrap().to_string();
        let args = ["serve", &templates, "--program", &program, "--listen", &listen];
        let guests = Guests::with_parent(RenderParent::new(setup.clone()));
        let alone = guests.start(&guest(&setup, "alone.1", 20713, &args), &|_| None).unwrap();
        assert_eq!(parent_of(alone), Some(std::process::id()), "started here, alone");
        guests.kill_all();
        // A program the parent does not make (not the renderer serving) is started alone too.
        std::os::unix::fs::chown(&setup.warms[0], Some(0), None).unwrap();
        let parent = RenderParent::new(setup.clone());
        assert!(!parent.makes(&GuestSpec { executable: "/bin/sleep", args: &["serve"], ..guest(&setup, "x.1", 20714, &[]) }));
        assert!(!parent.makes(&guest(&setup, "x.1", 20714, &["build"])));
        // A build reached through a link is refused, even when the link and what it leads to are root's.
        let linked = dir.path().join("linked");
        std::os::unix::fs::symlink(setup.binary.parent().unwrap().parent().unwrap(), &linked).unwrap();
        assert!(Setup::in_app(&linked).check().unwrap_err().contains("link"));
        // A group-writable directory above the build is refused.
        fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o775)).unwrap();
        assert!(setup.check().is_err());
    }
}
