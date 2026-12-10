//! The storefront's HTTP front. It answers what needs no platform logic itself (files under `public/`,
//! the header rules every answer carries, compression of what it serves) and passes every other request to
//! the storefront backend on a private address.
//!
//!   storefront-server --listen 0.0.0.0:3000 --upstream 127.0.0.1:3100 --app /app/packages/frontend

#[allow(dead_code)]
mod compression;
#[allow(dead_code)]
mod plan;
#[allow(dead_code)]
mod api_plan;
#[allow(dead_code)]
mod document_assets;
#[allow(dead_code)]
mod visitor_answer;
mod proxy;
mod api_proxy;
mod internal;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod native_report;
#[cfg(target_os = "linux")]
mod native_page;
#[cfg(target_os = "linux")]
mod document_cache;
#[cfg(target_os = "linux")]
mod program_host;
#[cfg(target_os = "linux")]
mod translate;
mod warm;
#[allow(dead_code)]
mod unix_http;
mod rules;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod spawner;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod watchdog;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod guests;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod reaper;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod service;
#[allow(dead_code)]
mod build;
mod static_files;
mod trailing_slash;
#[cfg(target_os = "linux")]
mod spawner_config;

use bytes::Bytes;
use http_body_util::{combinators::BoxBody, BodyExt, Full};
use hyper::body::Incoming;
use hyper::server::conn::http1;
use hyper::service::service_fn;
use hyper::{Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::net::TcpListener;

pub type Body = BoxBody<Bytes, Box<dyn std::error::Error + Send + Sync>>;

pub struct Front {
    pub rules: rules::HeaderRules,
    pub files: static_files::StaticFiles,
    pub upstream: proxy::Upstream,
    /// The site's `/api/*`, passed to the api when the launcher named where it is (`planApi`); else the backend's.
    pub api: Option<api_proxy::ApiProxy>,
    /// The internal endpoints the api calls with the shared secret (restart, native and server-rendering status).
    pub internal: internal::Internal,
    /// Draws the home page itself when the launcher gave it the plan socket and the programs directory and a spawner runs.
    #[cfg(target_os = "linux")]
    pub native: Option<native_page::Native>,
}

fn argument(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

pub fn full(bytes: Bytes) -> Body {
    Full::new(bytes).map_err(|never| match never {}).boxed()
}

impl Front {
    /// `peer` is the address the request came from (the gateway in front of this process).
    pub async fn handle(self: Arc<Self>, request: Request<Incoming>, #[allow(unused_variables)] peer: Option<std::net::IpAddr>) -> Result<Response<Body>, std::convert::Infallible> {
        let path = request.uri().path().to_string();
        if let Some(answer) = trailing_slash::redirect(&path, request.uri().query()) {
            return Ok(answer);
        }
        if internal::ENDPOINTS.contains(&path.as_str()) {
            let answer = self.internal.answer(&path, request.method(), request.uri().query(), request.headers()).await;
            return Ok(self.with_rules(answer, &path));
        }
        let accept_encoding = request.headers().get("accept-encoding").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        let method = request.method().clone();
        #[allow(unused_variables)]
        let read = matches!(method, hyper::Method::GET | hyper::Method::HEAD);
        #[cfg(target_os = "linux")]
        if let Some(native) = self.native.as_ref().filter(|_| native_page::is_page_path(&path)) {
            // A page asked with OPTIONS is a 400 with no body, as the storefront answers it.
            if method == hyper::Method::OPTIONS {
                let response = Response::builder().status(StatusCode::BAD_REQUEST).body(full(Bytes::new())).unwrap_or_else(|_| failure(StatusCode::INTERNAL_SERVER_ERROR));
                return Ok(self.with_rules(response, &path));
            }
            let target = request.uri().path_and_query().map(|p| p.as_str().to_string()).unwrap_or_else(|| "/".into());
            let fresh = matches!(method, hyper::Method::POST | hyper::Method::PUT | hyper::Method::PATCH | hyper::Method::DELETE);
            if read || fresh {
                let visit = native_page::Visit { path_and_query: &target, path: &path, headers: request.headers(), peer, head: method == hyper::Method::HEAD, fresh };
                if let Some(page) = native.page(&visit, &self.rules, &self.files).await {
                    return Ok(page);
                }
            }
        }
        let if_none_match = request.headers().get("if-none-match").and_then(|v| v.to_str().ok()).map(str::to_string);
        // A page the proxy would answer (a document) is never a file; files under public/ win only for a path that names one.
        // A file is answered here, so the site's header rules are applied here. What the backend answers already carries
        // them (or, for a redirect or holding page from its proxy, deliberately does not, as under Next).
        if let Some(answer) = self.files.serve(request.method(), &path, if_none_match.as_deref(), &accept_encoding) {
            let mut builder = Response::builder().status(answer.status);
            for (name, value) in answer.headers {
                builder = builder.header(name, value);
            }
            let response = builder.body(full(answer.body)).unwrap_or_else(|_| failure(StatusCode::INTERNAL_SERVER_ERROR));
            return Ok(self.with_rules(response, &path));
        }
        if let Some(api) = self.api.as_ref().filter(|_| api_proxy::is_api_path(&path)) {
            return Ok(self.with_rules(api.forward(request, peer).await, &path));
        }
        #[cfg(target_os = "linux")]
        if let Some(native) = self.native.as_ref().filter(|_| read && native_page::is_api_answered(&path)) {
            let target = request.uri().path_and_query().map(|p| p.as_str().to_string()).unwrap_or_else(|| "/".into());
            let visit = native_page::Visit { path_and_query: &target, path: &path, headers: request.headers(), peer, head: method == hyper::Method::HEAD, fresh: false };
            if let Some(answer) = native.page(&visit, &self.rules, &self.files).await {
                return Ok(answer);
            }
        }
        let response = self.upstream.forward(request).await;
        Ok(response)
    }
}

impl Front {
    /// `response` with the site's header rules over its own headers, as the storefront applies them to a routed answer.
    fn with_rules(&self, mut response: Response<Body>, path: &str) -> Response<Body> {
        for (name, value) in self.rules.for_path(path) {
            if let (Ok(name), Ok(value)) = (hyper::header::HeaderName::from_bytes(name.to_ascii_lowercase().as_bytes()), hyper::header::HeaderValue::from_str(&value)) {
                response.headers_mut().insert(name, value);
            }
        }
        response
    }
}

pub fn failure(status: StatusCode) -> Response<Body> {
    Response::builder()
        .status(status)
        .header("content-type", "text/plain; charset=utf-8")
        .body(full(Bytes::from(status.canonical_reason().unwrap_or("Error").to_string())))
        .unwrap()
}

/// The spawner is forked BEFORE the runtime exists: a fork of a process with threads leaves only the calling thread
/// in the child, and the child must not inherit a half-built async runtime. The server then drops root inside
/// `fork_spawner`, so everything after this line runs as the app.
#[cfg(target_os = "linux")]
fn start_spawner() -> Option<(Arc<service::Client>, PathBuf)> {
    let config = match spawner_config::read(&|key| std::env::var(key).ok(), &spawner_config::lookup_user) {
        Ok(Some(config)) => config,
        Ok(None) => return None,
        Err(error) => exit(&format!("spawner: {error}")),
    };
    let trust = config.trust.into_trust();
    let client = service::fork_spawner(&config.runtime_dir, config.app_uid, config.app_gid, &trust).unwrap_or_else(|e| exit(&format!("spawner: {e}")));
    // Orphans of guests (a grandchild whose parent died) reparent to the server, which reaps them and keeps their CPU.
    if let Err(error) = reaper::adopt_orphans(std::time::Duration::from_millis(500)) {
        exit(&error);
    }
    Some((Arc::new(client), config.runtime_dir))
}

/// What the launcher sends once the sites are warm (`StorefrontFrontProcess.open`): where to listen, where the backend
/// is, the socket plans are asked on, and where the translated programs are. The front is started earlier, as root, so it can fork its spawner.
struct Open {
    listen: String,
    upstream: String,
    plan_socket: String,
    programs: String,
    /// Where the api plans pages and what to send it (`{ url, headers }`); absent when plans are the backend's alone.
    plan_api: Option<serde_json::Value>,
    /// What to read to warm every site before taking visitors (`IStorefrontWarmUp`); absent when the launcher warmed them.
    warm_up: Option<serde_json::Value>,
    /// Where the api writes the internal secret, read while none was handed over.
    secret_file: Option<String>,
}

/// Waits for the launcher's `open` line on stdin, then watches stdin: its end means the launcher is gone, and so is the front.
fn await_open() -> Open {
    use std::io::BufRead;
    let mut line = String::new();
    if std::io::stdin().lock().read_line(&mut line).unwrap_or(0) == 0 {
        exit("the launcher went away before it opened the front");
    }
    let order: serde_json::Value = serde_json::from_str(&line).unwrap_or_else(|e| exit(&format!("bad open line: {e}")));
    let text = |key: &str| order[key].as_str().map(str::to_string).unwrap_or_else(|| exit(&format!("the open line has no {key}")));
    let open = Open { listen: text("listen"), upstream: text("upstream"), plan_socket: text("planSocket"), programs: text("programs"), plan_api: order.get("planApi").filter(|v| v.is_object()).cloned(), warm_up: order.get("warmUp").filter(|v| v.is_object()).cloned(), secret_file: order.get("secretFile").and_then(|v| v.as_str()).map(str::to_string) };
    std::thread::spawn(|| {
        let mut sink = String::new();
        while std::io::stdin().lock().read_line(&mut sink).unwrap_or(0) > 0 {
            sink.clear();
        }
        exit("the launcher is gone");
    });
    open
}

fn main() {
    let started_at = native_report::now_ms();
    #[cfg(target_os = "linux")]
    let spawner = start_spawner();
    let args: Vec<String> = std::env::args().collect();
    let open = args.iter().any(|a| a == "--await-open").then(await_open);
    #[cfg(target_os = "linux")]
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap_or_else(|e| exit(&format!("cannot start the runtime: {e}")));
    #[cfg(target_os = "linux")]
    runtime.block_on(serve(spawner, open, started_at));
    #[cfg(not(target_os = "linux"))]
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap_or_else(|e| exit(&format!("cannot start the runtime: {e}"))).block_on(serve(open, started_at));
}

async fn serve(#[cfg(target_os = "linux")] spawner: Option<(Arc<service::Client>, PathBuf)>, open: Option<Open>, started_at: u64) {
    let args: Vec<String> = std::env::args().collect();
    let listen = open.as_ref().map(|o| o.listen.clone()).or_else(|| argument(&args, "--listen")).unwrap_or_else(|| exit("--listen <host:port> is required"));
    let upstream = open.as_ref().map(|o| o.upstream.clone()).or_else(|| argument(&args, "--upstream")).unwrap_or_else(|| exit("--upstream <host:port> is required"));
    #[cfg(target_os = "linux")]
    let plan_socket = open.as_ref().map(|o| o.plan_socket.clone()).or_else(|| argument(&args, "--plan-socket"));
    let app = PathBuf::from(argument(&args, "--app").unwrap_or_else(|| exit("--app <directory> is required")));
    let rules = rules::HeaderRules::parse(include_str!("../../../config/header-rules.json")).unwrap_or_else(|e| exit(&e));
    let programs_dir = open.as_ref().map(|o| o.programs.clone()).or_else(|| argument(&args, "--programs"));
    let report = Arc::new(native_report::NativeReport::new(programs_dir.as_ref().map(PathBuf::from)));
    let assets = document_assets::DocumentAssets::load(&app);
    // The home page is drawn here only when everything it takes was given: the plan socket, where the programs are, a spawner.
    #[cfg(target_os = "linux")]
    let native = match (plan_socket, programs_dir.clone(), spawner.clone()) {
        (Some(socket), Some(programs), Some((client, runtime_dir))) => Some(native_page::Native {
            api: open.as_ref().and_then(|o| o.plan_api.as_ref()).and_then(|api| {
                let url = api.get("url").and_then(|v| v.as_str()).unwrap_or("");
                let headers = api.get("headers").and_then(|v| v.as_object()).cloned().unwrap_or_default();
                api_plan::ApiPlans::new(url, &headers).inspect_err(|e| eprintln!("[storefront-server] plans come from the backend alone: {e}")).ok()
            }),
            plan: plan::PlanClient::new(std::path::Path::new(&socket)),
            programs: Arc::new(program_host::Programs::new(
                client,
                runtime_dir,
                app.clone(),
                PathBuf::from(programs),
                translate::Translation::new(&app, &|key| std::env::var(key).ok(), report.clone())
                    .inspect_err(|e| eprintln!("[storefront-server] programs are not translated here, only those the storefront left are drawn: {e}"))
                    .ok(),
                program_host::NodeHosts::find(&app, &|key| std::env::var(key).ok())
                    .inspect_err(|e| eprintln!("[storefront-server] no Node render host is started here, the backend draws what the native program cannot: {e}"))
                    .ok(),
            )),
            cache: document_cache::DocumentCache::default(),
            assets: assets.clone().inspect_err(|e| eprintln!("[storefront-server] no build document assets, only plans that carry them are drawn: {e}")).ok(),
            report: report.clone(),
        }),
        _ => None,
    };
    let api = open.as_ref().and_then(|o| o.plan_api.as_ref()).and_then(|api| api.get("url").and_then(|v| v.as_str())).and_then(|url| {
        api_proxy::ApiProxy::at_plan_api(url).inspect_err(|e| eprintln!("[storefront-server] the site's api goes through the backend: {e}")).ok()
    });
    let internal = internal::Internal::new(internal::InternalConfig {
        secret: open.as_ref().and_then(|o| o.plan_api.as_ref()).and_then(|api| api.get("headers")).and_then(|h| h.get(internal::HEADER)).and_then(|v| v.as_str()).map(str::to_string),
        secret_file: open.as_ref().and_then(|o| o.secret_file.as_ref()).map(PathBuf::from),
        started_at,
        report,
        env: Box::new(|key| std::env::var(key).ok()),
        config_url: open.as_ref().and_then(|o| o.warm_up.as_ref()).and_then(|w| w.get("siteConfigUrl")).and_then(|v| v.as_str()).map(str::to_string),
        runtime_script: assets.as_ref().ok().map(|a| a.runtime_script()).unwrap_or_default(),
    });
    let front = Arc::new(Front { rules, files: static_files::StaticFiles::new(&app), upstream: proxy::Upstream::new(&upstream), api, internal, #[cfg(target_os = "linux")] native });

    // The sites are warmed through this front on a private address before the public one is taken, so a new container
    // refuses visitors until then and a rolling deploy keeps sending them to the old one meanwhile.
    if let Some(warm) = open.as_ref().and_then(|o| o.warm_up.as_ref()) {
        match warm::WarmUp::from_json(warm) {
            Ok(warm) => match TcpListener::bind("127.0.0.1:0").await {
                Ok(private) => {
                    let local = private.local_addr().map(|a| a.to_string()).unwrap_or_default();
                    let serving = tokio::task::spawn(accept(private, front.clone()));
                    warm.run(&local).await;
                    serving.abort();
                }
                Err(error) => eprintln!("[storefront-server] the sites are not warmed: {error}"),
            },
            Err(error) => eprintln!("[storefront-server] the sites are not warmed: {error}"),
        }
    }
    // A Node render host no page needs is stopped, so with every site drawn natively no Node process runs.
    #[cfg(target_os = "linux")]
    if let Some(native) = front.native.as_ref() {
        let programs = native.programs.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(std::time::Duration::from_secs(30));
            loop {
                tick.tick().await;
                programs.retire_idle(program_host::NODE_IDLE).await;
            }
        });
    }
    let listener = TcpListener::bind(&listen).await.unwrap_or_else(|e| exit(&format!("cannot listen on {listen}: {e}")));
    println!("[storefront-server] listening on {listen}, backend {upstream}");
    accept(listener, front).await;
}

async fn accept(listener: TcpListener, front: Arc<Front>) {
    loop {
        let (stream, address) = match listener.accept().await {
            Ok(accepted) => accepted,
            Err(_) => continue,
        };
        let front = front.clone();
        tokio::task::spawn(async move {
            let service = service_fn(move |request| front.clone().handle(request, Some(address.ip())));
            let _ = http1::Builder::new().keep_alive(true).serve_connection(TokioIo::new(stream), service).await;
        });
    }
}

fn exit(message: &str) -> ! {
    eprintln!("[storefront-server] {message}");
    std::process::exit(2)
}
