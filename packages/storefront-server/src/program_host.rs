//! Native program guests, one per generation of a site's theme world, started through the spawner and kept while they
//! answer. A guest is the `template-renderer` serving the generation's translated program on a socket in its own
//! directory, as its own user, with nothing but the program, its index and its data to read (put into the directory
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
//!
//! A page the native program cannot draw (a site set to the Node renderer or to compare, a program with parts lyite.js
//! cannot run, a native render that failed) is drawn by a Node render host instead (`Kind::Node`): the storefront's
//! `theme-render-serve` bundle, started the same way through the spawner, answering the same routes on its socket. One
//! runs only while pages need it: a Node host no page has used for `NODE_IDLE` is stopped (`retire_idle`), as the
//! storefront retires a fallback world, so with every site drawn natively no Node process runs at all.
//!
//! A document with no theme's markup (a site with no theme, a page no host could draw) is drawn by a program of the
//! document alone (`document_host`), translated once like any other.
//!
//! A program guest holds its site's whole program in memory and starts in a fraction of a second, so one no page has
//! used for `PROGRAM_IDLE` is stopped too: a site nobody is being drawn for costs nothing, and pages already drawn are
//! answered from the document cache without it. The next page that has to be drawn starts it again.
//!
//! A program guest that has drawn many pages holds more than a new one would: what it freed lies between blocks still in
//! use, on pages that cannot go back to the system, the more so on a site in many languages, whose dictionaries come
//! and go. One that rests holding much more (`growth_allowed`) than the least any guest of its generation held at rest is
//! stopped too, and the next page starts a new one from the render parent, which takes a fraction of a second.
//!
//! A visitor of a site whose guest was stopped would wait for the page's data and then for the guest. So the guest its
//! last page was drawn by (`LastDrawn`) is started, and its world built, while the data is fetched (`ahead`).
//!
//! A release of a theme or a plugin gives its sites a new generation. Once every site that used a generation has been
//! drawn by a newer one (`Generations`), its host is stopped too, after `SUPERSEDED_IDLE` with no call; a page that
//! asks for it again starts it again.

use crate::generations::Generations;
use crate::last_drawn::LastDrawn;
use crate::render_body::{Part, RenderBody};
use crate::plan::{Dictionary, Program, Render};
use crate::translate::Translation;
use crate::service::{Client, SpawnOrder};
use crate::unix_http;
use crate::watchdog::Limits;
use bytes::Bytes;
use hyper::StatusCode;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// The upper half of the theme range of the guest users (the egress rule covers the range; the Node spawner hands out the lower half while both run), less the translator's (`translator_guest`).
const UID_FIRST: u32 = 21500;
const UID_COUNT: u32 = crate::translator_guest::UID - UID_FIRST;
/// What a Node host holds beside its heap, and what any host may keep on disk and run (`ThemeRenderLimits`).
const NODE_OVERHEAD_MB: u64 = 128;
const NODE_CPU_PERCENT: f64 = 150.0;
const DISK_MB: f64 = 64.0;
const PROVISIONS: &str = "provisions.json";
const SOCKET: &str = "render.sock";
const READY_TIMEOUT: Duration = Duration::from_secs(10);
/// A Node host builds its world on its first page: that call may take as long as a Node render host's boot.
const NODE_BOOT_TIMEOUT: Duration = Duration::from_secs(120);
/// How long a Node render host may go unused before it is stopped (`ThemeRenderHostPool.IDLE_RETIRE_MS`).
pub const NODE_IDLE: Duration = Duration::from_secs(10 * 60);
/// How long a program guest may go unused before it is stopped.
const PROGRAM_IDLE: Duration = Duration::from_secs(60);
/// The same while somebody whose pages no copy may answer (a signed-in visitor) is on the site: every page of theirs
/// is drawn by it, and reading one page often takes longer than `PROGRAM_IDLE`.
const PROGRAM_VISITED_IDLE: Duration = Duration::from_secs(10 * 60);
/// How much more memory of its own (`RssAnon`) a resting program guest may hold than the least a guest of its
/// generation held at rest before it is stopped, for the next page to start a new one; at least this, and a quarter of
/// that least for a large site: what it holds after one page or another differs by megabytes, and a new guest for each
/// would make visitors wait for a start again and again.
const RENEW_GROWTH_KB: u64 = 1024;
/// How long a program guest with no call under way must have gone unused to be measured: it gives back what it freed
/// once it rests.
const RENEW_REST: Duration = Duration::from_secs(5);
/// The JSON text of the parts a program guest keeps at once (`--max-shared-bytes`). A site in many languages sends a
/// dictionary for each language its pages are asked in, and a guest holds each it keeps as objects: past this the
/// one used longest ago is forgotten, and a language asked for again is stored again. The parts of the page being
/// drawn are kept whatever their size.
const PROGRAM_KEPT_BYTES: usize = 256 << 10;
/// How long the host of a superseded generation may go unused before it is stopped: long enough for pages already
/// being drawn by it, and for an api that still names it while a release rolls out.
const SUPERSEDED_IDLE: Duration = Duration::from_secs(60);
/// How long a generation must have been superseded before its translated program is deleted: it takes tens of megabytes
/// of disk, and a site put back on it within this time is drawn at once instead of after a translation.
const SUPERSEDED_KEPT: Duration = Duration::from_secs(60 * 60);
/// The Node render host's bundle, and the flags a Node render host runs with (`ThemeRenderHost.LEAN_ARGS`).
const NODE_SERVE: &str = "dist-host/theme-render-serve.cjs";
const NODE_LEAN_ARGS: [&str; 4] = ["--max-semi-space-size=1", "--single-threaded", "--jitless", "--expose-gc"];

/// What draws a page: the generation's translated program, or a Node world of the same generation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Kind {
    Program,
    Node,
}

impl Kind {
    fn id(self, what: &str, token: &str) -> String {
        match self {
            Kind::Program => format!("front-{what}-{token}"),
            Kind::Node => format!("front-node-{what}-{token}"),
        }
    }
}

/// What a Node render host is started with: Node itself and the directories its world reads.
pub struct NodeHosts {
    pub node: PathBuf,
    pub themes: PathBuf,
    pub plugins: PathBuf,
}

impl NodeHosts {
    /// From the environment the storefront reads (`THEMES_DIR`, `PLUGINS_DIR`) and Node on `PATH`; Err when this
    /// process cannot start one (then a page the native renderer cannot draw is served without the theme's markup).
    pub fn find(app: &Path, env: &dyn Fn(&str) -> Option<String>) -> Result<NodeHosts, String> {
        let dir = |key: &str| env(key).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).map(PathBuf::from).ok_or(format!("{key} is not set"));
        let (themes, plugins) = (dir("THEMES_DIR")?, dir("PLUGINS_DIR")?);
        if !app.join(NODE_SERVE).is_file() {
            return Err(format!("{} is missing", app.join(NODE_SERVE).display()));
        }
        let node = env("PATH")
            .unwrap_or_default()
            .split(':')
            .filter(|dir| dir.starts_with('/'))
            .map(|dir| Path::new(dir).join("node"))
            .find(|candidate| candidate.is_file())
            .ok_or("node is not on PATH")?;
        Ok(NodeHosts { node, themes, plugins })
    }
}

pub struct Programs {
    client: Arc<Client>,
    runtime_dir: PathBuf,
    app_dir: PathBuf,
    /// Where the storefront left each generation's program: `<root>/<token>/program.json`.
    root: PathBuf,
    hosts: tokio::sync::Mutex<HashMap<(Kind, String), Arc<Host>>>,
    uids: Mutex<HashSet<u32>>,
    generations: Mutex<Generations>,
    /// What drew the last page asked under each name, for `ahead`.
    pub last_drawn: LastDrawn,
    /// The least memory of its own a program guest of each generation held at rest, in kB.
    rested: Mutex<HashMap<String, u64>>,
    /// Translates a generation's program when none is there; None when this process cannot (it is then the storefront's).
    translation: Option<Arc<Translation>>,
    /// Held while a host is started, before `hosts`: the pages other hosts draw do not wait for that.
    starting: tokio::sync::Mutex<()>,
    /// The generations being made ready by `prepare`.
    preparing: Mutex<HashSet<String>>,
    /// Starts Node render hosts; None when this process cannot.
    node: Option<NodeHosts>,
}

/// A generation in the set of those being made ready, taken out however that ends.
struct Preparing<'a> {
    set: &'a Mutex<HashSet<String>>,
    token: String,
}

impl<'a> Preparing<'a> {
    /// None when it is being made ready already.
    fn begin(set: &'a Mutex<HashSet<String>>, token: &str) -> Option<Preparing<'a>> {
        set.lock().unwrap().insert(token.to_string()).then(|| Preparing { set, token: token.to_string() })
    }
}

impl Drop for Preparing<'_> {
    fn drop(&mut self) {
        self.set.lock().unwrap().remove(&self.token);
    }
}

pub struct Host {
    kind: Kind,
    socket: PathBuf,
    uid: u32,
    stored: Mutex<HashSet<String>>,
    /// Writes the calls, remembering the parts sent before.
    bodies: RenderBody,
    timeout: Duration,
    /// Whether the first call (which builds a Node host's world) has been answered.
    booted: std::sync::atomic::AtomicBool,
    /// Whether it has drawn a page: one that only built its world holds less than any that drew.
    drew: std::sync::atomic::AtomicBool,
    /// When a page last used it, for retiring a host no page needs.
    used: Mutex<std::time::Instant>,
    /// When it last drew a page only its visitor may see; None when it never did.
    visited: Mutex<Option<std::time::Instant>>,
    /// Its process, and how many calls to it are under way.
    pid: u32,
    calls: std::sync::atomic::AtomicUsize,
    /// What each plugin of the generation provides, sent with every render; null when it could not be measured.
    pub provisions: Value,
}

fn growth_allowed(least: u64) -> u64 {
    RENEW_GROWTH_KB.max(least / 4)
}

/// What a resting program guest holding `now` kB of its own does, given the least a guest of its generation held at
/// rest: the new least, and why it is stopped when it holds past `growth_allowed` more.
fn renewal(least: Option<u64>, now: u64) -> (u64, Option<String>) {
    match least {
        Some(least) if now > least + growth_allowed(least) => (
            least,
            Some(format!("it held {now} kB of its own, {} kB more than a guest of its generation held at rest; the next page starts a new one", now - least)),
        ),
        Some(least) => (least.min(now), None),
        None => (now, None),
    }
}

/// The memory of its own process `pid` holds (`RssAnon`), in kB; None when it cannot be read.
fn own_kb(pid: u32) -> Option<u64> {
    let status = fs::read_to_string(format!("/proc/{pid}/status")).ok()?;
    status.lines().find_map(|line| line.strip_prefix("RssAnon:")).and_then(|v| v.split_whitespace().next()).and_then(|v| v.parse().ok())
}

/// Two generations of one theme with the same plugins.
fn same_parts(one: &Render, other: &Render) -> bool {
    let plugins = |render: &Render| render.plugins.as_ref().map(|list| list.iter().cloned().collect::<HashSet<String>>());
    one.theme_slug == other.theme_slug && one.theme_owner == other.theme_owner && one.plugins.is_some() && plugins(one) == plugins(other)
}

/// Why a host of `kind` unused for `unused` is stopped now, or None while it is kept. `visited`: how long ago it drew a
/// page only its visitor may see.
fn retirement(kind: Kind, unused: Duration, visited: Option<Duration>, superseded: bool, node_idle: Duration) -> Option<String> {
    let idle = match kind {
        Kind::Program if visited.is_some_and(|ago| ago < PROGRAM_VISITED_IDLE) => PROGRAM_VISITED_IDLE,
        Kind::Program => PROGRAM_IDLE,
        Kind::Node => node_idle,
    };
    if superseded && unused >= SUPERSEDED_IDLE {
        Some("its sites are drawn by a newer generation".to_string())
    } else if unused >= idle {
        Some(format!("no page needed it for {} seconds", idle.as_secs()))
    } else {
        None
    }
}

impl Programs {
    pub fn new(client: Arc<Client>, runtime_dir: PathBuf, app_dir: PathBuf, root: PathBuf, translation: Option<Translation>, node: Option<NodeHosts>) -> Programs {
        Programs { client, runtime_dir, app_dir, root, hosts: tokio::sync::Mutex::new(HashMap::new()), starting: tokio::sync::Mutex::new(()), uids: Mutex::new(HashSet::new()), generations: Mutex::default(), last_drawn: LastDrawn::default(), rested: Mutex::default(), translation: translation.map(Arc::new), preparing: Mutex::default(), node }
    }

    /// The host that draws a document with no theme's markup in it: the program of the document alone, else a Node
    /// render host, which draws it without building a world. With it, the render that names it (to forget it by).
    pub async fn document_host(self: &Arc<Self>) -> Result<(Render, Arc<Host>), String> {
        let render = Render::document_only();
        if matches!(self.program(&render).await, Program::Ready(_)) {
            match self.host(&render, Kind::Program).await {
                Ok(host) => return Ok((render, host)),
                Err(error) => eprintln!("[storefront-server] the document program did not start, Node draws the document: {error}"),
            }
        }
        let host = self.host(&render, Kind::Node).await?;
        Ok((render, host))
    }

    /// A page of `site` is being drawn by this generation.
    pub fn draws(&self, site: &str, token: &str) {
        self.generations.lock().unwrap().draws(site, token);
    }

    /// Stops every program guest no page has used for `PROGRAM_IDLE`, every Node render host unused for `idle`, and
    /// every host of a superseded generation unused for `SUPERSEDED_IDLE`; how many were stopped.
    pub async fn retire_idle(&self, idle: Duration) -> usize {
        let _none_starting = self.starting.lock().await;
        let mut hosts = self.hosts.lock().await;
        let stale: Vec<((Kind, String), String)> = {
            let generations = self.generations.lock().unwrap();
            hosts
                .iter()
                .filter_map(|((kind, token), host)| {
                    let unused = host.used.lock().unwrap().elapsed();
                    let visited = host.visited.lock().unwrap().map(|at| at.elapsed());
                    let why = retirement(*kind, unused, visited, generations.superseded(token), idle).or_else(|| {
                        let now = host.resting_kb(unused)?;
                        let mut rested = self.rested.lock().unwrap();
                        let (least, why) = renewal(rested.get(token).copied(), now);
                        rested.insert(token.clone(), least);
                        why
                    })?;
                    Some(((*kind, token.clone()), why))
                })
                .collect()
        };
        {
            let generations = self.generations.lock().unwrap();
            self.rested.lock().unwrap().retain(|token, _| !generations.superseded(token));
        }
        for (key, why) in &stale {
            if let Some(host) = hosts.remove(key) {
                self.stop(&key.0.id("program", &key.1), &host);
                let what = if key.0 == Kind::Node { "Node render host" } else { "native program host" };
                println!("[storefront-server] {what} for {} retired: {why}", key.1);
            }
        }
        // `starting` is held: none is being started from a program deleted here.
        let old = self.generations.lock().unwrap().take_superseded_for(SUPERSEDED_KEPT);
        for token in old.iter().filter(|token| !hosts.keys().any(|(_, held)| held == *token)) {
            match fs::remove_dir_all(self.root.join(token)) {
                Ok(()) => println!("[storefront-server] translated program of {token} deleted: no site has used it for {} min", SUPERSEDED_KEPT.as_secs() / 60),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => eprintln!("[storefront-server] translated program of {token} not deleted: {error}"),
            }
        }
        stale.len()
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

    /// Whether a page of this generation would wait for its program: not translated yet, or still being made ready.
    /// Never for long: one that could not be translated is drawn another way (`Translation`).
    pub fn in_the_making(&self, render: &Render) -> bool {
        self.preparing.lock().unwrap().contains(&render.generation_token)
            || self.translation.as_ref().is_some_and(|translation| translation.would_translate(render, &self.root))
    }

    /// Translates the generation's program, measures what its plugins provide and starts its guest, so the next page is
    /// drawn at once. A generation already being made ready is left to that.
    pub async fn prepare(self: &Arc<Self>, render: &Render, now: u64) {
        let Some(_preparing) = Preparing::begin(&self.preparing, &render.generation_token) else { return };
        if !matches!(self.program(render).await, Program::Ready(_)) {
            return;
        }
        if let Ok(host) = self.host(render, Kind::Program).await {
            let _ = host.boot(&render.request, now).await;
        }
    }

    /// The guest drawing this generation's pages of `kind`, started if there is none: its translated program, or a Node
    /// world. Err when it cannot be started (no program, no Node here) or would not answer.
    pub async fn host(self: &Arc<Self>, render: &Render, kind: Kind) -> Result<Arc<Host>, String> {
        let program = match kind {
            Kind::Program => match render.program(&self.root) {
                Program::Ready(program) => Some(program),
                _ => return Err("no translated program for this generation".into()),
            },
            Kind::Node if self.node.is_none() => return Err("this process cannot start a Node render host".into()),
            Kind::Node => None,
        };
        let key = (kind, render.generation_token.clone());
        if let Some(host) = self.started(&key).await {
            return Ok(host);
        }
        let _one = self.starting.lock().await;
        // Another page may have started it meanwhile.
        if let Some(host) = self.started(&key).await {
            return Ok(host);
        }
        let kept = match &program {
            Some(program) => program.with_file_name(PROVISIONS),
            None => self.root.join(&render.generation_token).join(PROVISIONS),
        };
        // The document alone has no plugins to measure.
        let provisions = if render.is_document_only() { Value::Null } else { self.provisions(render, kind, program.as_deref(), &kept).await };
        let id = kind.id("program", &render.generation_token);
        let host = Arc::new(self.start(&id, kind, render, program.as_deref(), provisions).await?);
        if let Err(error) = host.wait_ready().await {
            self.stop(&id, &host);
            return Err(error);
        }
        if kind == Kind::Node {
            println!("[storefront-server] Node render host started for {}", render.generation_signature);
        }
        self.hosts.lock().await.insert(key, host.clone());
        Ok(host)
    }

    async fn started(&self, key: &(Kind, String)) -> Option<Arc<Host>> {
        let host = self.hosts.lock().await.get(key).cloned()?;
        *host.used.lock().unwrap() = std::time::Instant::now();
        Some(host)
    }

    /// The generation that drew the last page asked under `name`, to draw this one of `render` as well while the program
    /// of `render` is being made: its guest has its world built and draws whatever page it is given. Only for the same
    /// theme with the same plugins, whatever their versions.
    pub async fn standing_in(&self, render: &Render, name: &str) -> Option<Render> {
        if !self.in_the_making(render) {
            return None;
        }
        let last = self.last_drawn.get(name).filter(|last| same_parts(last, render))?;
        let host = self.started(&(Kind::Program, last.generation_token.clone())).await?;
        host.booted.load(std::sync::atomic::Ordering::SeqCst).then(|| Render { request: render.request.clone(), ..last })
    }

    /// Starts the program guest that drew the last page asked under `name` and builds its world, when none is running: a
    /// page is being planned that it will most likely draw. Nothing depends on it: the page starts and builds what is
    /// not there yet itself, and says why when it cannot.
    pub async fn ahead(self: &Arc<Self>, name: &str, now: u64) {
        let Some(render) = self.last_drawn.get(name) else { return };
        if self.hosts.lock().await.contains_key(&(Kind::Program, render.generation_token.clone())) {
            return;
        }
        if let Ok(host) = self.host(&render, Kind::Program).await {
            let _ = host.boot(&render.request, now).await;
        }
    }

    async fn start(self: &Arc<Self>, id: &str, kind: Kind, render: &Render, program: Option<&Path>, provisions: Value) -> Result<Host, String> {
        let this = self.clone();
        // Only what names the generation goes along: its request is most of a page's memory.
        let render = render.without_request();
        let (id, program) = (id.to_string(), program.map(Path::to_path_buf));
        tokio::task::spawn_blocking(move || this.launch(&id, kind, &render, program.as_deref(), provisions)).await.map_err(|e| e.to_string())?
    }

    fn stop(&self, id: &str, host: &Host) {
        let _ = self.client.kill(id);
        // Its copy of the program goes with it: the next guest is given a new one, and a superseded generation none.
        clear(&self.runtime_dir.join(id).join("host"));
        self.uids.lock().unwrap().remove(&host.uid);
    }

    /// What each plugin of the generation provides: kept beside the program once measured, else measured now by a guest
    /// of `kind` that is stopped after answering. Null when it cannot be (the world then loads every plugin at boot).
    async fn provisions(self: &Arc<Self>, render: &Render, kind: Kind, program: Option<&Path>, kept: &Path) -> Value {
        if let Some(value) = fs::read(kept).ok().and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok()) {
            return value;
        }
        let id = kind.id("probe", &render.generation_token);
        let measured = async {
            let guest = self.start(&id, kind, render, program, Value::Null).await?;
            let answer = async {
                guest.wait_ready().await?;
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
                let (body, parts) = guest.bodies.page(&render.request, None, None, now)?;
                let bytes = guest.call("/logic/probe", body, &parts).await?;
                json_or_null("/logic/probe", &bytes)
            }
            .await;
            self.stop(&id, &guest);
            answer
        }
        .await;
        match measured {
            Ok(value) => {
                // Written beside and moved into place, so a half-written list is never read.
                let partial = kept.with_file_name(format!("{PROVISIONS}.{}", std::process::id()));
                let written = (|| {
                    if let Some(dir) = kept.parent().filter(|dir| !dir.is_dir()) {
                        crate::translate::owned_root(&self.root)?;
                        fs::DirBuilder::new().mode(0o711).create(dir).map_err(|e| e.to_string())?;
                    }
                    fs::write(&partial, serde_json::to_vec(&value).unwrap_or_default()).and_then(|_| fs::rename(&partial, kept)).map_err(|e| e.to_string())
                })();
                if written.is_err() {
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
        let key = (host.kind, render.generation_token.clone());
        if hosts.get(&key).is_some_and(|held| Arc::ptr_eq(held, host)) {
            hosts.remove(&key);
            self.stop(&host.kind.id("program", &render.generation_token), host);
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

    fn launch(&self, id: &str, kind: Kind, render: &Render, program: Option<&Path>, provisions: Value) -> Result<Host, String> {
        let (timeout, memory_mb) = (Duration::from_millis(render.timeout_ms), render.memory_mb);
        let uid = self.free_uid(&render.generation_token)?;
        let started = (|| {
            let id = id.to_string();
            let (host_dir, guest_dir) = self.client.prepare(&id, uid, uid)?;
            let socket = format!("unix:{}/{SOCKET}", guest_dir.display());
            let (executable, args) = match (kind, program) {
                (Kind::Program, Some(program)) => {
                    let name = program.file_name().and_then(|n| n.to_str()).ok_or("program has no name")?;
                    let from = program.parent().ok_or("program has no directory")?;
                    for entry in fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))?.flatten() {
                        let file = entry.file_name().to_string_lossy().to_string();
                        if file == name || file.starts_with(&format!("{name}.")) || file == "program.data" {
                            install(&entry.path(), &host_dir.join(&file))?;
                        }
                    }
                    let args = vec![
                        "serve".into(), format!("{}/no-templates", host_dir.display()),
                        "--program".into(), format!("{}/{name}", host_dir.display()),
                        "--listen".into(), socket,
                        "--socket-mode".into(), "666".into(),
                        "--timeout".into(), format!("{}", (timeout.as_secs_f64()).max(1.0)),
                        "--max-shared-bytes".into(), PROGRAM_KEPT_BYTES.to_string(),
                    ];
                    (self.app_dir.join("dist-host").join("template-renderer"), args)
                }
                (Kind::Node, _) => {
                    let node = self.node.as_ref().ok_or("this process cannot start a Node render host")?;
                    // A site's own theme is read from a copy only this host can enter.
                    let themes = if render.theme_owner.is_empty() { node.themes.clone() } else {
                        clear(&host_dir);
                        crate::theme_location::copy(&node.themes, render, &host_dir)?;
                        crate::theme_location::share_libraries(&self.app_dir, &host_dir)?;
                        host_dir.clone()
                    };
                    let mut args: Vec<String> = NODE_LEAN_ARGS.iter().map(|a| a.to_string()).collect();
                    if let Some(mb) = memory_mb {
                        args.push(format!("--max-old-space-size={mb}"));
                    }
                    args.extend([
                        self.app_dir.join(NODE_SERVE).to_string_lossy().to_string(),
                        "--listen".into(), socket,
                        "--socket-mode".into(), "666".into(),
                        "--themes".into(), themes.to_string_lossy().to_string(),
                        "--plugins".into(), node.plugins.to_string_lossy().to_string(),
                        "--app".into(), self.app_dir.to_string_lossy().to_string(),
                    ]);
                    (node.node.clone(), args)
                }
                (Kind::Program, None) => return Err("no translated program for this generation".into()),
            };
            let order = SpawnOrder {
                id,
                executable: executable.to_string_lossy().to_string(),
                args,
                uid, gid: uid, max_tasks: crate::translator_guest::MAX_TASKS, cwd: Some(self.app_dir.to_string_lossy().to_string()), writable: vec![], limits: limits(kind, memory_mb),
            };
            let pid = self.client.spawn(&order)?;
            Ok::<_, String>(Host {
                kind,
                socket: guest_dir.join(SOCKET),
                uid,
                stored: Mutex::new(HashSet::new()),
                bodies: RenderBody::default(),
                timeout,
                booted: std::sync::atomic::AtomicBool::new(kind == Kind::Program),
                drew: std::sync::atomic::AtomicBool::new(false),
                used: Mutex::new(std::time::Instant::now()),
                visited: Mutex::new(None),
                pid,
                calls: std::sync::atomic::AtomicUsize::new(0),
                provisions,
            })
        })();
        if started.is_err() {
            self.uids.lock().unwrap().remove(&uid);
        }
        started
    }
}

/// What a host may use of the machine, the same for every theme. The memory is the operator's setting, none from an api
/// that does not say. A program guest stops each render at its deadline itself and draws several at once, so its CPU is
/// not bounded here.
fn limits(kind: Kind, memory_mb: Option<u64>) -> Limits {
    let (overhead, cpu_percent) = if kind == Kind::Node { (NODE_OVERHEAD_MB, NODE_CPU_PERCENT) } else { (0, 0.0) };
    Limits { cpu_percent, memory_mb: memory_mb.map_or(0.0, |mb| (mb + overhead) as f64), disk_mb: DISK_MB, max_inodes: 0 }
}

/// A guest's answer as JSON. A program that returns `null` answers with no bytes, as React draws `null` as nothing: a
/// page the theme has no layout for (its "not found") is that, not a failure.
fn json_or_null(route: &str, answer: &[u8]) -> Result<Value, String> {
    if answer.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_slice(answer).map_err(|e| format!("{route}: not JSON: {e}"))
}

/// Deletes what is in `dir`, a directory of this process's, and leaves the directory. What cannot be deleted stays.
pub fn clear(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        let _ = if entry.file_type().is_ok_and(|kind| kind.is_dir()) { fs::remove_dir_all(&path) } else { fs::remove_file(&path) };
    }
}

/// `from` (a file, or a directory tree) put at `to`, nothing followed through a link; whatever was at `to` is removed
/// first. A file every guest may read and only this process write is given a second name there, as a program is tens of
/// megabytes and is never written again once it is in its place; any other is copied, 0644.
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
        use std::os::unix::fs::MetadataExt;
        let readable_only = meta.uid() == unsafe { libc::geteuid() } && meta.mode() & 0o7777 == 0o644;
        // Refused between two file systems: copied then.
        if readable_only && fs::hard_link(from, to).is_ok() {
            return Ok(());
        }
        let mut file = fs::OpenOptions::new().write(true).create_new(true).mode(0o644).custom_flags(libc::O_NOFOLLOW).open(to).map_err(|e| format!("{}: {e}", to.display()))?;
        // Streamed: a program is megabytes, and read whole it would stay with the allocator.
        let mut source = fs::File::open(from).map_err(|e| format!("{}: {e}", from.display()))?;
        std::io::copy(&mut source, &mut file).map_err(|e| format!("{}: {e}", to.display()))?;
    }
    Ok(())
}

impl Host {
    /// It drew a page only its visitor may see: the next one of theirs is drawn by it too.
    pub fn visited(&self) {
        *self.visited.lock().unwrap() = Some(std::time::Instant::now());
    }

    /// The memory of its own this program guest holds, in kB, when it rests: no call under way and none for `RENEW_REST`.
    /// None while it draws, before it has drawn, or when it is not a program guest.
    fn resting_kb(&self, unused: Duration) -> Option<u64> {
        let drew = self.drew.load(std::sync::atomic::Ordering::SeqCst);
        if self.kind != Kind::Program || !drew || unused < RENEW_REST || self.calls.load(std::sync::atomic::Ordering::SeqCst) > 0 {
            return None;
        }
        own_kb(self.pid)
    }

    async fn wait_ready(&self) -> Result<(), String> {
        let started = tokio::time::Instant::now();
        let deadline = started + READY_TIMEOUT;
        loop {
            if let Ok((StatusCode::OK, _)) = unix_http::exchange(&self.socket, "GET", "/health", None, Duration::from_millis(500)).await {
                return Ok(());
            }
            if tokio::time::Instant::now() >= deadline {
                return Err("the program guest did not answer in time".into());
            }
            // A program guest listens a few milliseconds after it is made, and a visitor is waiting for it.
            let pause = if started.elapsed() < Duration::from_millis(100) { 2 } else { 25 };
            tokio::time::sleep(Duration::from_millis(pause)).await;
        }
    }

    /// The page's theme markup parts as the program draws them for `request` (null when the page has none).
    pub async fn page(&self, request: &Value, dictionary: Option<&Dictionary>, now: u64) -> Result<Value, String> {
        let (body, parts) = self.bodies.page(request, Some(&self.provisions), dictionary, now)?;
        let answer = self.call("/logic/page", body, &parts).await?;
        self.drew.store(true, std::sync::atomic::Ordering::SeqCst);
        json_or_null("/logic/page", &answer)
    }

    /// Builds the world the generation's pages are drawn in, with no page drawn; `request` names the generation.
    async fn boot(&self, request: &Value, now: u64) -> Result<(), String> {
        let (body, parts) = self.bodies.page(request, Some(&self.provisions), None, now)?;
        self.call("/logic/boot", body, &parts).await.map(|_| ())
    }

    /// The document's HTML for a plan and the page's markup parts.
    pub async fn document(&self, plan: &Value, markup: &Value, dictionary: Option<&Dictionary>, now: u64) -> Result<String, String> {
        let (body, parts) = RenderBody::document(plan, markup, dictionary, now)?;
        // A string a program returns is sent as it is, not as a JSON string.
        let html = self.call("/logic/document", body, &parts).await?;
        String::from_utf8(html.to_vec()).map_err(|e| format!("/logic/document: not text: {e}"))
    }

    async fn call(&self, route: &str, body: Bytes, parts: &[Part]) -> Result<Bytes, String> {
        /// Counts a call under way, and marks the host used when it ends, so it is measured only once it has rested.
        struct UnderWay<'a>(&'a Host);
        impl Drop for UnderWay<'_> {
            fn drop(&mut self) {
                *self.0.used.lock().unwrap() = std::time::Instant::now();
                self.0.calls.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
            }
        }
        self.calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let _under_way = UnderWay(self);
        self.store(parts, false).await?;
        *self.used.lock().unwrap() = std::time::Instant::now();
        let booted = self.booted.load(std::sync::atomic::Ordering::SeqCst);
        let timeout = if booted { self.timeout } else { NODE_BOOT_TIMEOUT.max(self.timeout) };
        let (mut status, mut answer) = unix_http::exchange(&self.socket, "POST", route, Some(body.clone()), timeout).await?;
        if status == StatusCode::CONFLICT {
            // The guest forgot a part: store them all again, once.
            self.store(parts, true).await?;
            (status, answer) = unix_http::exchange(&self.socket, "POST", route, Some(body), timeout).await?;
        }
        if !booted && route == "/logic/page" && status == StatusCode::OK {
            self.booted.store(true, std::sync::atomic::Ordering::SeqCst);
        }
        if status != StatusCode::OK {
            return Err(format!("{route} answered {status}: {}", String::from_utf8_lossy(&answer).chars().take(300).collect::<String>()));
        }
        Ok(answer)
    }

    async fn store(&self, parts: &[Part], all: bool) -> Result<(), String> {
        for part in parts {
            if !all && self.stored.lock().unwrap().contains(&part.name) {
                continue;
            }
            let (status, _) = unix_http::exchange(&self.socket, "PUT", &format!("/shared/{}", part.name), Some(part.text.clone()), self.timeout).await?;
            if status == StatusCode::NO_CONTENT {
                self.stored.lock().unwrap().insert(part.name.clone());
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_generation_is_made_ready_by_one_at_a_time_and_is_done_however_that_ends() {
        let set = Mutex::new(HashSet::new());
        let first = Preparing::begin(&set, "aaa");
        assert!(first.is_some() && Preparing::begin(&set, "aaa").is_none());
        assert!(Preparing::begin(&set, "bbb").is_some());
        drop(first);
        assert!(set.lock().unwrap().is_empty());
    }

    #[test]
    fn only_the_same_theme_with_the_same_plugins_stands_in() {
        let render = |theme: &str, plugins: Option<&[&str]>| Render { theme_slug: theme.into(), plugins: plugins.map(|list| list.iter().map(|slug| slug.to_string()).collect()), ..Render::document_only() };
        let shop = render("shop", Some(&["cart", "forms"]));
        assert!(same_parts(&shop, &render("shop", Some(&["forms", "cart"]))));
        assert!(!same_parts(&shop, &render("other", Some(&["cart", "forms"]))));
        assert!(!same_parts(&shop, &render("shop", Some(&["cart", "forms", "new"]))), "its blocks would be missing");
        assert!(!same_parts(&render("shop", None), &render("shop", None)));
        assert!(!same_parts(&shop, &Render { theme_owner: "a".into(), ..shop.clone() }), "another's theme of the same name");
    }

    #[test]
    fn clearing_a_directory_deletes_what_is_in_it_and_not_what_a_link_in_it_names() {
        let root = std::env::temp_dir().join(format!("program-host-clear-{}", std::process::id()));
        let (dir, outside) = (root.join("host"), root.join("outside"));
        fs::create_dir_all(dir.join("program.data")).unwrap();
        fs::create_dir_all(&outside).unwrap();
        for file in [dir.join("program.json"), dir.join("program.data/0.txt"), outside.join("kept")] {
            fs::write(file, "x").unwrap();
        }
        std::os::unix::fs::symlink(&outside, dir.join("link")).unwrap();
        clear(&dir);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        assert!(outside.join("kept").is_file());
        clear(&root.join("never-made"));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_resting_guest_is_stopped_once_it_holds_much_more_than_the_least_its_generation_held_at_rest() {
        assert_eq!(renewal(None, 5000), (5000, None));
        assert_eq!(renewal(Some(5000), 3000), (3000, None));
        assert_eq!(renewal(Some(3000), 3000 + RENEW_GROWTH_KB), (3000, None));
        let (least, why) = renewal(Some(3000), 3001 + RENEW_GROWTH_KB);
        assert_eq!(least, 3000);
        assert!(why.unwrap().contains("1025 kB more"));
        assert_eq!(renewal(Some(22_000), 22_000 + 5_500), (22_000, None), "a large site's guests differ by more");
        assert!(renewal(Some(22_000), 22_000 + 5_501).1.is_some());
    }

    #[test]
    fn a_page_with_no_markup_is_null_and_a_broken_answer_an_error() {
        assert_eq!(json_or_null("/logic/page", b""), Ok(Value::Null));
        assert_eq!(json_or_null("/logic/page", b"null"), Ok(Value::Null));
        assert!(json_or_null("/logic/page", b"{\"a\":").unwrap_err().contains("/logic/page: not JSON"));
    }

    #[test]
    fn a_program_is_put_in_its_place_without_copying_it_and_anything_else_is_copied() {
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        let dir = tempfile::tempdir().unwrap();
        let (from, to) = (dir.path().join("from"), dir.path().join("to"));
        fs::create_dir_all(from.join("program.data")).unwrap();
        for (file, mode) in [("program.json", 0o644), ("program.data/0.txt", 0o644), ("private", 0o600)] {
            fs::write(from.join(file), file).unwrap();
            fs::set_permissions(from.join(file), fs::Permissions::from_mode(mode)).unwrap();
        }
        std::os::unix::fs::symlink(from.join("private"), from.join("link")).unwrap();
        for _ in 0..2 {
            install(&from, &to).unwrap();
        }
        let inode = |p: PathBuf| fs::metadata(p).unwrap().ino();
        for file in ["program.json", "program.data/0.txt"] {
            assert_eq!(inode(to.join(file)), inode(from.join(file)), "{file}");
        }
        assert_ne!(inode(to.join("private")), inode(from.join("private")));
        assert_eq!(fs::metadata(to.join("private")).unwrap().mode() & 0o777, 0o644);
        assert!(!to.join("link").exists());
        clear(&to);
        assert_eq!(fs::read_to_string(from.join("program.data/0.txt")).unwrap(), "program.data/0.txt");
    }

    #[test]
    fn the_own_memory_of_a_process_is_read() {
        assert!(own_kb(std::process::id()).is_some_and(|kb| kb > 0));
        assert!(own_kb(u32::MAX).is_none());
    }

    #[test]
    fn an_unused_host_is_stopped_and_a_used_one_kept() {
        let (now, idle, long) = (Duration::from_secs(1), PROGRAM_IDLE, Duration::from_secs(3600));
        assert!(retirement(Kind::Program, now, None, false, NODE_IDLE).is_none());
        assert!(retirement(Kind::Program, idle, None, false, NODE_IDLE).is_some());
        assert!(retirement(Kind::Node, idle, None, false, NODE_IDLE).is_none());
        assert!(retirement(Kind::Node, long, None, false, NODE_IDLE).is_some());
        assert!(retirement(Kind::Node, SUPERSEDED_IDLE, None, true, NODE_IDLE).is_some());
        assert!(retirement(Kind::Program, now, None, true, NODE_IDLE).is_none());
    }

    #[test]
    fn a_program_a_signed_in_visitor_uses_waits_longer_for_their_next_page() {
        let (reading, gone) = (Duration::from_secs(5 * 60), PROGRAM_VISITED_IDLE);
        assert!(retirement(Kind::Program, reading, Some(reading), false, NODE_IDLE).is_none());
        assert!(retirement(Kind::Program, reading, None, false, NODE_IDLE).is_some(), "nobody signed in");
        assert!(retirement(Kind::Program, gone, Some(gone), false, NODE_IDLE).is_some(), "they are gone");
        assert!(retirement(Kind::Program, reading, Some(reading), true, NODE_IDLE).is_some(), "superseded");
        assert!(retirement(Kind::Program, reading, Some(PROGRAM_VISITED_IDLE * 2), false, NODE_IDLE).is_some());
    }

    #[test]
    fn a_node_host_is_started_only_with_node_its_bundle_and_the_bundle_directories() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path().join("app");
        let bin = dir.path().join("bin");
        fs::create_dir_all(app.join("dist-host")).unwrap();
        fs::create_dir_all(&bin).unwrap();
        let path = format!("relative:{}", bin.display());
        let env = |key: &str| match key { "THEMES_DIR" => Some("/x/themes".to_string()), "PLUGINS_DIR" => Some("/x/plugins".to_string()), "PATH" => Some(path.clone()), _ => None };
        assert!(NodeHosts::find(&app, &env).is_err(), "no bundle");
        fs::write(app.join(NODE_SERVE), "").unwrap();
        assert!(NodeHosts::find(&app, &env).is_err(), "no node on PATH");
        fs::write(bin.join("node"), "").unwrap();
        let found = NodeHosts::find(&app, &env).unwrap();
        assert_eq!((found.node, found.themes, found.plugins), (bin.join("node"), PathBuf::from("/x/themes"), PathBuf::from("/x/plugins")));
        assert!(NodeHosts::find(&app, &|key| env(key).filter(|_| key != "PLUGINS_DIR")).is_err(), "no plugins directory");
        assert_eq!(Kind::Node.id("program", "0123456789ab"), "front-node-program-0123456789ab");
        assert_eq!(Kind::Program.id("probe", "0123456789ab"), "front-probe-0123456789ab", "as before");
    }
}
