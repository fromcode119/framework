//! The storefront's HTTP front. It answers what needs no platform logic itself (files under `public/`,
//! the header rules every answer carries, compression of what it serves) and passes every other request to
//! the storefront backend on a private address.
//!
//!   storefront-server --listen 0.0.0.0:3000 --upstream 127.0.0.1:3100 --app /app/packages/frontend

#[allow(dead_code)]
mod compression;
#[allow(dead_code)]
mod plan;
mod proxy;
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
}

fn argument(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

pub fn full(bytes: Bytes) -> Body {
    Full::new(bytes).map_err(|never| match never {}).boxed()
}

impl Front {
    pub async fn handle(self: Arc<Self>, request: Request<Incoming>) -> Result<Response<Body>, std::convert::Infallible> {
        let path = request.uri().path().to_string();
        let accept_encoding = request.headers().get("accept-encoding").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        let if_none_match = request.headers().get("if-none-match").and_then(|v| v.to_str().ok()).map(str::to_string);
        // A page the proxy would answer (a document) is never a file; files under public/ win only for a path that names one.
        let mut response = match self.files.serve(request.method(), &path, if_none_match.as_deref(), &accept_encoding) {
            Some(answer) => {
                let mut builder = Response::builder().status(answer.status);
                for (name, value) in answer.headers {
                    builder = builder.header(name, value);
                }
                builder.body(full(answer.body)).unwrap_or_else(|_| failure(StatusCode::INTERNAL_SERVER_ERROR))
            }
            None => self.upstream.forward(request).await,
        };
        for (name, value) in self.rules.for_path(&path) {
            if let (Ok(name), Ok(value)) = (hyper::header::HeaderName::from_bytes(name.as_bytes()), hyper::header::HeaderValue::from_str(&value)) {
                response.headers_mut().insert(name, value);
            }
        }
        Ok(response)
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
fn start_spawner() -> Option<Arc<service::Client>> {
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
    Some(Arc::new(client))
}

fn main() {
    #[cfg(target_os = "linux")]
    let _spawner = start_spawner();
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap_or_else(|e| exit(&format!("cannot start the runtime: {e}"))).block_on(serve());
}

async fn serve() {
    let args: Vec<String> = std::env::args().collect();
    let listen = argument(&args, "--listen").unwrap_or_else(|| exit("--listen <host:port> is required"));
    let upstream = argument(&args, "--upstream").unwrap_or_else(|| exit("--upstream <host:port> is required"));
    let app = PathBuf::from(argument(&args, "--app").unwrap_or_else(|| exit("--app <directory> is required")));
    let rules = rules::HeaderRules::parse(include_str!("../../../config/header-rules.json")).unwrap_or_else(|e| exit(&e));
    let front = Arc::new(Front { rules, files: static_files::StaticFiles::new(&app), upstream: proxy::Upstream::new(&upstream) });

    let listener = TcpListener::bind(&listen).await.unwrap_or_else(|e| exit(&format!("cannot listen on {listen}: {e}")));
    println!("[storefront-server] listening on {listen}, backend {upstream}");
    loop {
        let (stream, _) = match listener.accept().await {
            Ok(accepted) => accepted,
            Err(_) => continue,
        };
        let front = front.clone();
        tokio::task::spawn(async move {
            let service = service_fn(move |request| front.clone().handle(request));
            let _ = http1::Builder::new().keep_alive(true).serve_connection(TokioIo::new(stream), service).await;
        });
    }
}

fn exit(message: &str) -> ! {
    eprintln!("[storefront-server] {message}");
    std::process::exit(2)
}
