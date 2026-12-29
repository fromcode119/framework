//! The storefront's HTTP server. With `FRONTEND_SERVER=front` it is the whole storefront: it serves the files under
//! `public/`, passes `/api/*` and everything platform logic decides to the api, and draws every page itself from the
//! api's plan (`native_page`), with no Node process unless a site needs a Node render host. With any other value it
//! replaces itself with the Next server (`next_server`), so one container command serves both.
//!
//!   storefront-server --app /app/packages/frontend

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod agent_markdown;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod agent_contacts;
mod agent_facts;
#[allow(dead_code)]
mod compression;
mod config;
#[allow(dead_code)]
mod plan;
mod api_connections;
#[allow(dead_code)]
mod api_plan;
#[allow(dead_code)]
mod document_assets;
#[allow(dead_code)]
mod visitor_answer;
mod api_proxy;
mod internal;
mod next_server;
mod method_answer;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod native_report;
#[cfg(target_os = "linux")]
mod native_page;
mod page_css;
#[cfg(target_os = "linux")]
mod document_cache;
#[cfg(target_os = "linux")]
mod program_host;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod generations;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod render_body;
#[cfg(target_os = "linux")]
mod guest_output;
mod theme_location;
#[cfg(target_os = "linux")]
mod translator_guest;
#[cfg(target_os = "linux")]
mod translate;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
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
mod without_api;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod guests;
#[cfg(target_os = "linux")]
mod render_parent;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod ready_pages;
mod reaper;
#[cfg(target_os = "linux")]
#[allow(dead_code)]
mod service;
#[allow(dead_code)]
mod build;
#[cfg(target_os = "linux")]
mod last_drawn;
#[cfg(target_os = "linux")]
mod listed_pages;
#[cfg(target_os = "linux")]
mod missing_pages;
#[cfg(target_os = "linux")]
mod open_pages;
mod openings;
#[cfg(target_os = "linux")]
mod opened_page;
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
use std::sync::Arc;
use tokio::net::TcpListener;

pub type Body = BoxBody<Bytes, Box<dyn std::error::Error + Send + Sync>>;

pub struct Front {
    pub rules: rules::HeaderRules,
    pub files: static_files::StaticFiles,
    /// The site's `/api/*`, passed to the api.
    pub api: api_proxy::ApiProxy,
    /// The internal endpoints the api calls with the shared secret (restart, native and server-rendering status).
    pub internal: internal::Internal,
    /// Draws the pages and sends what the api answers for every other address.
    #[cfg(target_os = "linux")]
    pub native: Arc<native_page::Native>,
}

pub fn full(bytes: Bytes) -> Body {
    Full::new(bytes).map_err(|never| match never {}).boxed()
}

impl Front {
    /// `peer` is the address the request came from (the gateway in front of this process).
    pub async fn handle(self: Arc<Self>, request: Request<Incoming>, peer: Option<std::net::IpAddr>) -> Result<Response<Body>, std::convert::Infallible> {
        let path = request.uri().path().to_string();
        if let Some(answer) = trailing_slash::redirect(&path, request.uri().query()) {
            return Ok(answer);
        }
        if internal::ENDPOINTS.contains(&path.as_str()) {
            let answer = self.internal.answer(&path, request.method(), request.uri().query(), request.headers()).await;
            return Ok(self.with_rules(answer, &path));
        }
        if api_proxy::is_api_path(&path) {
            return Ok(self.with_rules(self.api.forward(request, peer).await, &path));
        }
        let method = request.method().clone();
        let read = matches!(method, hyper::Method::GET | hyper::Method::HEAD);
        if !method_answer::is_page_path(&path) {
            let accept_encoding = request.headers().get("accept-encoding").and_then(|v| v.to_str().ok()).unwrap_or("");
            let if_none_match = request.headers().get("if-none-match").and_then(|v| v.to_str().ok());
            // A file is answered here, so the site's header rules are applied here.
            if let Some(answer) = self.files.serve(&hyper::Method::GET, &path, if_none_match, accept_encoding) {
                let response = if read {
                    let mut builder = Response::builder().status(answer.status);
                    for (name, value) in answer.headers {
                        builder = builder.header(name, value);
                    }
                    let body = if method == hyper::Method::HEAD { Bytes::new() } else { answer.body };
                    builder.body(full(body)).unwrap_or_else(|_| failure(StatusCode::INTERNAL_SERVER_ERROR))
                } else {
                    method_answer::not_allowed("GET, HEAD")
                };
                return Ok(self.with_rules(response, &path));
            }
        } else if let Some(refused) = method_answer::for_page(&method) {
            return Ok(self.with_rules(refused, &path));
        }
        #[cfg(target_os = "linux")]
        {
            let target = request.uri().path_and_query().map(|p| p.as_str().to_string()).unwrap_or_else(|| "/".into());
            let visit = native_page::Visit { path_and_query: &target, path: &path, headers: request.headers(), peer, head: method == hyper::Method::HEAD, fresh: !read, refresh: false };
            if read || method_answer::is_page_path(&path) {
                Ok(self.native.page(&visit, &self.rules, &self.files).await)
            } else {
                Ok(self.native.other_method(&visit, &method, &self.rules).await)
            }
        }
        #[cfg(not(target_os = "linux"))]
        {
            let _ = peer;
            Ok(self.with_rules(failure(StatusCode::SERVICE_UNAVAILABLE), &path))
        }
    }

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
fn start_spawner(app: &std::path::Path) -> (Arc<service::Client>, std::path::PathBuf) {
    let env = |key: &str| config::spawner_setting(key, app, &|key| std::env::var(key).ok());
    let config = match spawner_config::read(&env, &spawner_config::lookup_user) {
        Ok(Some(config)) => config,
        Ok(None) => exit("spawner: no runtime directory"),
        Err(error) => exit(&format!("spawner: {error}")),
    };
    let trust = config.trust.into_trust();
    // Program guests are made from one render parent of this build; a build it cannot trust starts each alone.
    let parent = Some(render_parent::Setup::in_app(app));
    let client = service::fork_spawner(&config.runtime_dir, config.app_uid, config.app_gid, &trust, parent).unwrap_or_else(|e| exit(&format!("spawner: {e}")));
    // Orphans of guests (a grandchild whose parent died) reparent to the server, which reaps them and keeps their CPU.
    if let Err(error) = reaper::adopt_orphans(std::time::Duration::from_millis(500)) {
        exit(&error);
    }
    (Arc::new(client), config.runtime_dir)
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if !next_server::is_front(std::env::var("FRONTEND_SERVER").ok().as_deref()) {
        exit(&next_server::run(&config::app_directory(&args)));
    }
    let started_at = native_report::now_ms();
    let config = config::Config::read(&args, &|key| std::env::var(key).ok()).unwrap_or_else(|e| exit(&e));
    #[cfg(target_os = "linux")]
    let spawner = start_spawner(&config.app);
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap_or_else(|e| exit(&format!("cannot start the runtime: {e}")));
    #[cfg(target_os = "linux")]
    runtime.block_on(serve(spawner, config, started_at));
    #[cfg(not(target_os = "linux"))]
    runtime.block_on(async {
        let _ = (config, started_at);
        exit("FRONTEND_SERVER=front runs on Linux only");
    });
}

/// The internal secret, waited for while the api has not written it yet (it does on its first boot, and compose
/// starts both together). Without it no page can be planned, so the container stops and is started again.
#[cfg(target_os = "linux")]
async fn await_secret(config: &config::Config) -> String {
    let until = tokio::time::Instant::now() + warm::API_WAIT;
    loop {
        if let Some(secret) = config.secret_now() {
            return secret;
        }
        if tokio::time::Instant::now() >= until {
            exit(&format!("no internal secret: INTERNAL_SERVICE_SECRET is not set and {} was not written", config.secret_file.display()));
        }
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
    }
}

#[cfg(target_os = "linux")]
async fn serve((client, runtime_dir): (Arc<service::Client>, std::path::PathBuf), config: config::Config, started_at: u64) {
    use tokio::signal::unix::{signal, SignalKind};
    // A stop (`docker stop`, a rolling deploy) ends the process at once; the spawner and every guest go with it.
    for kind in [SignalKind::terminate(), SignalKind::interrupt()] {
        let mut stop = signal(kind).unwrap_or_else(|e| exit(&format!("cannot watch for a stop: {e}")));
        tokio::spawn(async move {
            stop.recv().await;
            std::process::exit(0);
        });
    }
    let env = |key: &str| std::env::var(key).ok();
    let rules = rules::HeaderRules::parse(include_str!("../../../config/header-rules.json")).unwrap_or_else(|e| exit(&e));
    // Where translated programs are kept: a directory of the app user's own (`NativeProgramRoot`).
    let programs_dir = std::env::temp_dir().join(format!("fromcode-native-{}", unsafe { libc::geteuid() }));
    let report = Arc::new(native_report::NativeReport::new(Some(programs_dir.clone())));
    let assets = document_assets::DocumentAssets::load(&config.app).unwrap_or_else(|e| exit(&format!("no build document assets: {e}")));
    let secret = await_secret(&config).await;
    let secret_header = hyper::header::HeaderValue::from_str(&secret).unwrap_or_else(|_| exit("the internal secret is not a header value"));
    let mut auth = serde_json::Map::new();
    auth.insert(internal::HEADER.into(), serde_json::Value::String(secret.clone()));
    let plan_url = config.url(config::PLAN_PATH);
    let native = Arc::new(native_page::Native {
        api: api_plan::ApiPlans::new(&plan_url, &auth).unwrap_or_else(|e| exit(&e)),
        programs: Arc::new(program_host::Programs::new(
            client.clone(),
            runtime_dir,
            config.app.clone(),
            programs_dir,
            translate::Translation::new(Some(client), &config.app, &env, report.clone())
                .inspect_err(|e| eprintln!("[storefront-server] no program is translated here, pages are drawn by Node render hosts: {e}"))
                .ok(),
            program_host::NodeHosts::find(&config.app, &env)
                .inspect_err(|e| eprintln!("[storefront-server] no Node render host can be started here: {e}"))
                .ok(),
        )),
        cache: document_cache::DocumentCache::default(),
        openings: openings::Openings::default(),
        ready: ready_pages::ReadyPages::default(),
        without_api: without_api::WithoutApi::default(),
        missing: missing_pages::MissingPages::default(),
        assets: assets.clone(),
        report: report.clone(),
    });
    let internal = internal::Internal::new(internal::InternalConfig {
        secret: Some(secret),
        secret_file: Some(config.secret_file.clone()),
        started_at,
        report,
        env: Box::new(|key| std::env::var(key).ok()),
        config_url: Some(config.url(config::SITE_CONFIG_PATH)),
        runtime_script: assets.runtime_script(),
    });
    let api = api_proxy::ApiProxy::at_plan_api(&plan_url).unwrap_or_else(|e| exit(&e));
    let front = Arc::new(Front { rules, files: static_files::StaticFiles::new(&config.app), api, internal, native });

    let internal_headers = vec![(hyper::header::HeaderName::from_static(internal::HEADER), secret_header)];
    let revisions = ready_pages::Revisions::new(config.url(config::REVISIONS_PATH), internal_headers.clone());
    let mut listed = listed_pages::ListedPages::new(config.url(config::ROUTING_PATH), internal_headers.clone());
    let open_pages = open_pages::OpenPages::new(config.url(config::OPEN_PAGES_PATH), internal_headers.clone());
    // The sites are warmed through this front on a private address before the public one is taken, so a new container
    // refuses visitors until then and a rolling deploy keeps sending them to the old one meanwhile.
    match TcpListener::bind("127.0.0.1:0").await {
        Ok(private) => {
            let local = private.local_addr().map(|a| a.to_string()).unwrap_or_default();
            let serving = tokio::task::spawn(accept(private, front.clone()));
            warm::WarmUp::new(&config, internal_headers).run(&local).await;
            serving.abort();
            open_pages.restore(&front.native).await;
        }
        Err(error) => eprintln!("[storefront-server] the sites are not warmed: {error}"),
    }
    // A render host no page needs is stopped, so only sites being drawn hold memory and with every site drawn natively
    // no Node process runs, and so is the host of a generation every site has moved on from. On the same
    // tick (the first one right after the warm-up) the memory that is free now goes back to the system.
    let programs = front.native.programs.clone();
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(std::time::Duration::from_secs(30));
        loop {
            tick.tick().await;
            programs.retire_idle(program_host::NODE_IDLE).await;
            return_free_memory();
        }
    });
    let native = front.native.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(ready_pages::TICK).await;
            native.make_ready(&revisions).await;
            listed.turn(&native, &revisions).await;
        }
    });
    let native = front.native.clone();
    tokio::spawn(async move {
        let mut left = Vec::new();
        loop {
            tokio::time::sleep(open_pages::EVERY).await;
            left = open_pages.leave(&native, left).await;
        }
    });
    let listener = TcpListener::bind(&config.listen).await.unwrap_or_else(|e| exit(&format!("cannot listen on {}: {e}", config.listen)));
    println!("[storefront-server] listening on {}, api {}", config.listen, config.api);
    accept(listener, front).await;
}

/// Gives the allocator's free memory back to the system. Pages drawn at once need several times what the server holds
/// at rest, and glibc keeps all of that for itself after: it only ever returns the top of its heap, and not even that
/// once a few large buffers have raised its threshold. A call takes a few milliseconds.
#[cfg(target_os = "linux")]
fn return_free_memory() {
    #[cfg(target_env = "gnu")]
    unsafe {
        libc::malloc_trim(0);
    }
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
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
