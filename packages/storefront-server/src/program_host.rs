//! Native program guests, one per generation of a site's theme world, started through the spawner and kept while they
//! answer. A guest is the `template-renderer` serving the generation's translated program on a socket in its own
//! directory, as its own user, with nothing but the program, its index and its data to read (copied into the directory
//! only its group can enter: a path another guest could guess would let it read this site's program).
//!
//! A render sends the request without its two large, rarely changing parts, which the guest keeps by name
//! (`serverTranslations`, `config`): stored once with `PUT /shared/<name>`, referenced by every render after, stored
//! again on a 409 (the guest restarted or forgot it). The names are a hash of the part's JSON, so a changed part is a new
//! name and an old one is never read by mistake.
//!
//! What each plugin provides (`provisions`, which lets the program load a plugin only when a page needs it) is measured
//! once per generation by a guest of the program started for that alone (`/logic/probe`: a bundle registers only when
//! it is first evaluated, so the guest that measures is not the one that renders), kept beside the program and sent
//! with every render, as a part kept by name.

use crate::plan::{Program, Render};
use crate::translate::Translation;
use crate::service::{Client, SpawnOrder};
use crate::unix_http;
use crate::watchdog::Limits;
use bytes::Bytes;
use hyper::StatusCode;
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// The upper half of the theme range of the guest users (the egress rule covers the range; the Node spawner hands out the lower half while both run).
const UID_FIRST: u32 = 21500;
const UID_COUNT: u32 = 500;
const KEPT: [&str; 3] = ["serverTranslations", "config", "provisions"];
const PROVISIONS: &str = "provisions.json";
const SOCKET: &str = "render.sock";
const READY_TIMEOUT: Duration = Duration::from_secs(10);

pub struct Programs {
    client: Arc<Client>,
    runtime_dir: PathBuf,
    app_dir: PathBuf,
    /// Where the storefront left each generation's program: `<root>/<token>/program.json`.
    root: PathBuf,
    hosts: tokio::sync::Mutex<HashMap<String, Arc<Host>>>,
    uids: Mutex<HashSet<u32>>,
    /// Translates a generation's program when none is there; None when this process cannot (it is then the storefront's).
    translation: Option<Arc<Translation>>,
}

pub struct Host {
    socket: PathBuf,
    uid: u32,
    stored: Mutex<HashSet<String>>,
    timeout: Duration,
    /// What each plugin of the generation provides, sent with every render; null when it could not be measured.
    pub provisions: Value,
}

impl Programs {
    pub fn new(client: Arc<Client>, runtime_dir: PathBuf, app_dir: PathBuf, root: PathBuf, translation: Option<Translation>) -> Programs {
        Programs { client, runtime_dir, app_dir, root, hosts: tokio::sync::Mutex::new(HashMap::new()), uids: Mutex::new(HashSet::new()), translation: translation.map(Arc::new) }
    }

    /// Whether this process has the native renderer's translator and prelude (`available` in the console's report).
    pub fn translates(&self) -> bool {
        self.translation.is_some()
    }

    /// Whether a page may be drawn natively at all: the generation's program, translated now if none is there and
    /// this process translates.
    pub async fn program(&self, render: &Render) -> Program {
        match &self.translation {
            Some(translation) => translation.ensure(render, &self.root).await,
            None => render.program(&self.root),
        }
    }

    /// The guest serving this generation's program, started if there is none. Err when there is no program or it would not start.
    pub async fn host(self: &Arc<Self>, render: &Render) -> Result<Arc<Host>, String> {
        let Program::Ready(program) = render.program(&self.root) else { return Err("no translated program for this generation".into()) };
        let mut hosts = self.hosts.lock().await;
        if let Some(host) = hosts.get(&render.generation_token) {
            return Ok(host.clone());
        }
        let provisions = self.provisions(render, &program).await;
        let host = Arc::new(self.start(&format!("front-program-{}", render.generation_token), render, &program, provisions).await?);
        if let Err(error) = host.wait_ready().await {
            self.stop(&format!("front-program-{}", render.generation_token), &host);
            return Err(error);
        }
        hosts.insert(render.generation_token.clone(), host.clone());
        Ok(host)
    }

    async fn start(self: &Arc<Self>, id: &str, render: &Render, program: &Path, provisions: Value) -> Result<Host, String> {
        let this = self.clone();
        let (id, token, program, timeout) = (id.to_string(), render.generation_token.clone(), program.to_path_buf(), Duration::from_millis(render.timeout_ms));
        tokio::task::spawn_blocking(move || this.launch(&id, &token, &program, timeout, provisions)).await.map_err(|e| e.to_string())?
    }

    fn stop(&self, id: &str, host: &Host) {
        let _ = self.client.kill(id);
        self.uids.lock().unwrap().remove(&host.uid);
    }

    /// What each plugin of the generation provides: kept beside the program once measured, else measured now by a guest
    /// of the program that is stopped after answering. Null when it cannot be (the program then loads every plugin at boot).
    async fn provisions(self: &Arc<Self>, render: &Render, program: &Path) -> Value {
        let kept = program.with_file_name(PROVISIONS);
        if let Some(value) = fs::read(&kept).ok().and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok()) {
            return value;
        }
        let id = format!("front-probe-{}", render.generation_token);
        let measured = async {
            let guest = self.start(&id, render, program, Value::Null).await?;
            let answer = async {
                guest.wait_ready().await?;
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
                let bytes = guest.call("/logic/probe", &render.request, now).await?;
                serde_json::from_slice::<Value>(&bytes).map_err(|e| format!("/logic/probe: not JSON: {e}"))
            }
            .await;
            self.stop(&id, &guest);
            answer
        }
        .await;
        match measured {
            Ok(value) => {
                // Written beside and moved into place, so a half-written list is never read.
                let partial = program.with_file_name(format!("{PROVISIONS}.{}", std::process::id()));
                if fs::write(&partial, serde_json::to_vec(&value).unwrap_or_default()).and_then(|_| fs::rename(&partial, &kept)).is_err() {
                    let _ = fs::remove_file(&partial);
                }
                println!("[storefront-server] what each plugin provides measured for {}", render.generation_signature);
                value
            }
            Err(error) => {
                eprintln!("[storefront-server] what each plugin provides not measured for {}, the program loads them all: {error}", render.generation_signature);
                Value::Null
            }
        }
    }

    /// Forgets a guest that stopped answering, so the next render starts a new one.
    pub async fn lost(&self, render: &Render, host: &Arc<Host>) {
        let mut hosts = self.hosts.lock().await;
        if hosts.get(&render.generation_token).is_some_and(|held| Arc::ptr_eq(held, host)) {
            hosts.remove(&render.generation_token);
            self.uids.lock().unwrap().remove(&host.uid);
            let _ = self.client.kill(&format!("front-program-{}", render.generation_token));
        }
    }

    fn free_uid(&self, token: &str) -> Result<u32, String> {
        let mut held = self.uids.lock().unwrap();
        let start = u32::from_str_radix(&token[..8], 16).unwrap_or(0) % UID_COUNT;
        for step in 0..UID_COUNT {
            let uid = UID_FIRST + (start + step) % UID_COUNT;
            if held.insert(uid) {
                return Ok(uid);
            }
        }
        Err(format!("no free render-host user: {UID_COUNT} hosts are resident"))
    }

    fn launch(&self, id: &str, token: &str, program: &Path, timeout: Duration, provisions: Value) -> Result<Host, String> {
        let uid = self.free_uid(token)?;
        let started = (|| {
            let id = id.to_string();
            let (host_dir, guest_dir) = self.client.prepare(&id, uid, uid)?;
            let name = program.file_name().and_then(|n| n.to_str()).ok_or("program has no name")?;
            let from = program.parent().ok_or("program has no directory")?;
            for entry in fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))?.flatten() {
                let file = entry.file_name().to_string_lossy().to_string();
                if file == name || file.starts_with(&format!("{name}.")) || file == "program.data" {
                    install(&entry.path(), &host_dir.join(&file))?;
                }
            }
            let order = SpawnOrder {
                id,
                executable: self.app_dir.join("dist-host").join("template-renderer").to_string_lossy().to_string(),
                args: vec![
                    "serve".into(), format!("{}/no-templates", host_dir.display()),
                    "--program".into(), format!("{}/{name}", host_dir.display()),
                    "--listen".into(), format!("unix:{}/{SOCKET}", guest_dir.display()),
                    "--socket-mode".into(), "666".into(),
                    "--timeout".into(), format!("{}", (timeout.as_secs_f64()).max(1.0)),
                ],
                uid, gid: uid, max_tasks: 0, cwd: Some(self.app_dir.to_string_lossy().to_string()), writable: vec![], limits: Limits::default(),
            };
            self.client.spawn(&order)?;
            Ok::<_, String>(Host { socket: guest_dir.join(SOCKET), uid, stored: Mutex::new(HashSet::new()), timeout, provisions })
        })();
        if started.is_err() {
            self.uids.lock().unwrap().remove(&uid);
        }
        let _ = &self.runtime_dir;
        started
    }
}

/// `from` (a file, or a directory tree) copied to `to` with fresh files, 0644, nothing followed through a link; whatever
/// was at `to` is removed first.
fn install(from: &Path, to: &Path) -> Result<(), String> {
    let remove = |p: &Path| match fs::symlink_metadata(p) {
        Ok(m) if m.is_dir() => fs::remove_dir_all(p),
        Ok(_) => fs::remove_file(p),
        Err(_) => Ok(()),
    };
    remove(to).map_err(|e| format!("{}: {e}", to.display()))?;
    let meta = fs::symlink_metadata(from).map_err(|e| format!("{}: {e}", from.display()))?;
    if meta.is_dir() {
        fs::create_dir(to).map_err(|e| format!("{}: {e}", to.display()))?;
        fs::set_permissions(to, std::os::unix::fs::PermissionsExt::from_mode(0o755)).map_err(|e| e.to_string())?;
        for entry in fs::read_dir(from).map_err(|e| e.to_string())?.flatten() {
            install(&entry.path(), &to.join(entry.file_name()))?;
        }
    } else if meta.is_file() {
        let mut file = fs::OpenOptions::new().write(true).create_new(true).mode(0o644).custom_flags(libc::O_NOFOLLOW).open(to).map_err(|e| format!("{}: {e}", to.display()))?;
        file.write_all(&fs::read(from).map_err(|e| format!("{}: {e}", from.display()))?).map_err(|e| e.to_string())?;
    }
    Ok(())
}

impl Host {
    async fn wait_ready(&self) -> Result<(), String> {
        let deadline = tokio::time::Instant::now() + READY_TIMEOUT;
        loop {
            if let Ok((StatusCode::OK, _)) = unix_http::exchange(&self.socket, "GET", "/health", None, Duration::from_millis(500)).await {
                return Ok(());
            }
            if tokio::time::Instant::now() >= deadline {
                return Err("the program guest did not answer in time".into());
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }

    /// The page's theme markup parts as the program draws them for `request` (null when the page has none).
    pub async fn page(&self, request: &Value, now: u64) -> Result<Value, String> {
        let answer = self.call("/logic/page", request, now).await?;
        serde_json::from_slice(&answer).map_err(|e| format!("/logic/page: not JSON: {e}"))
    }

    /// The document's HTML for a plan and the page's markup parts.
    pub async fn document(&self, plan: &Value, markup: &Value, now: u64) -> Result<String, String> {
        let request = json!({"plan": plan, "markup": markup});
        // A string a program returns is sent as it is, not as a JSON string.
        let html = self.call("/logic/document", &request, now).await?;
        String::from_utf8(html.to_vec()).map_err(|e| format!("/logic/document: not text: {e}"))
    }

    async fn call(&self, route: &str, request: &Value, now: u64) -> Result<Bytes, String> {
        let mut rest = request.clone();
        let mut parts: Vec<(String, String, String)> = Vec::new();
        if let Some(object) = rest.as_object_mut() {
            for key in KEPT {
                if let Some(value) = object.get(key).filter(|v| v.is_object()) {
                    let text = serde_json::to_string(value).map_err(|e| e.to_string())?;
                    let name = format!("{key}-{}", hex(&Sha1::digest(text.as_bytes()))[..20].to_string());
                    parts.push((key.to_string(), name, text));
                    object.remove(key);
                }
            }
        }
        let shared: Vec<Value> = parts.iter().map(|(key, name, _)| json!({"arg": 0, "key": key, "name": name})).collect();
        let body = Bytes::from(serde_json::to_vec(&json!({"args": [rest], "now": now, "shared": shared})).map_err(|e| e.to_string())?);
        self.store(&parts, false).await?;
        let (mut status, mut answer) = unix_http::exchange(&self.socket, "POST", route, Some(body.clone()), self.timeout).await?;
        if status == StatusCode::CONFLICT {
            // The guest forgot a part: store them all again, once.
            self.store(&parts, true).await?;
            (status, answer) = unix_http::exchange(&self.socket, "POST", route, Some(body), self.timeout).await?;
        }
        if status != StatusCode::OK {
            return Err(format!("{route} answered {status}: {}", String::from_utf8_lossy(&answer).chars().take(300).collect::<String>()));
        }
        Ok(answer)
    }

    async fn store(&self, parts: &[(String, String, String)], all: bool) -> Result<(), String> {
        for (_, name, text) in parts {
            if !all && self.stored.lock().unwrap().contains(name) {
                continue;
            }
            let (status, _) = unix_http::exchange(&self.socket, "PUT", &format!("/shared/{name}"), Some(Bytes::from(text.clone())), self.timeout).await?;
            if status == StatusCode::NO_CONTENT {
                self.stored.lock().unwrap().insert(name.clone());
            }
        }
        Ok(())
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
