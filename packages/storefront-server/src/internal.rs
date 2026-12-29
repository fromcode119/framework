//! The storefront's own internal endpoints, called by the api (never by a browser) with the shared internal secret,
//! as the storefront's Node routes answer them (`InternalRestartRoute`, `InternalNativeStatusRoute`,
//! `InternalSsrStatusRoute`, behind `InternalServiceGate`):
//!
//! - `POST /internal/restart`: answers, then this process exits so its supervisor starts it again (the console's
//!   Settings → Infrastructure restart).
//! - `GET /internal/native-status?site=<id>`: what the native renderer did for that site (`NativeReport`).
//! - `GET /internal/ssr-status`: what this process can see of the server bundles it draws from, and one sentence
//!   saying what is wrong when something is.
//!
//! The secret is the environment's `INTERNAL_SERVICE_SECRET`, else the one the launcher handed over with the api's
//! address, else the file the api writes it to; with none, every call is refused with 503 and the reason.

use crate::native_report::{iso, NativeReport};
use crate::{full, Body};
use bytes::Bytes;
use hyper::header::{HeaderMap, HeaderName, HeaderValue};
use hyper::{Method, Response, StatusCode};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

pub const RESTART: &str = "/internal/restart";
pub const NATIVE_STATUS: &str = "/internal/native-status";
pub const SSR_STATUS: &str = "/internal/ssr-status";
/// The endpoints, each called by the api with the internal secret; never a page.
pub const ENDPOINTS: [&str; 3] = [RESTART, NATIVE_STATUS, SSR_STATUS];

pub const HEADER: &str = "x-fromcode-internal-secret";
pub const ENV_KEY: &str = "INTERNAL_SERVICE_SECRET";
const APP: &str = "frontend";
/// Long enough for the answer to leave, short enough that the operator sees the app cycle (`ProcessRestartService`).
const EXIT_DELAY: Duration = Duration::from_millis(500);
const CONFIG_TIMEOUT: Duration = Duration::from_secs(5);

pub struct Internal {
    /// From the environment, or handed over by the launcher; read again from `secret_file` while there is none.
    secret: Option<String>,
    secret_file: Option<PathBuf>,
    started_at: u64,
    pub report: Arc<NativeReport>,
    themes_dir: String,
    plugins_dir: String,
    /// The api's `/system/frontend`, which names the active theme; None when the api's address is not known here.
    config_url: Option<String>,
    /// This build's runtime script (`/fc-runtime/runtime-<hash>.js`), '' when not built.
    runtime_script: String,
}

pub struct InternalConfig {
    pub secret: Option<String>,
    pub secret_file: Option<PathBuf>,
    pub started_at: u64,
    pub report: Arc<NativeReport>,
    pub env: Box<dyn Fn(&str) -> Option<String>>,
    pub config_url: Option<String>,
    pub runtime_script: String,
}

impl Internal {
    pub fn new(config: InternalConfig) -> Internal {
        let env = |key: &str| (config.env)(key).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
        Internal {
            secret: env(ENV_KEY).or(config.secret.filter(|s| !s.trim().is_empty()).map(|s| s.trim().to_string())),
            secret_file: config.secret_file,
            started_at: config.started_at,
            report: config.report,
            themes_dir: env("THEMES_DIR").unwrap_or_default(),
            plugins_dir: env("PLUGINS_DIR").unwrap_or_default(),
            config_url: config.config_url,
            runtime_script: config.runtime_script,
        }
    }

    fn secret(&self) -> Option<String> {
        self.secret.clone().or_else(|| self.secret_file.as_ref().and_then(|file| std::fs::read_to_string(file).ok()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()))
    }

    /// The answer to one of `ENDPOINTS`; the caller applies the site's header rules.
    pub async fn answer(&self, path: &str, method: &Method, query: Option<&str>, headers: &HeaderMap) -> Response<Body> {
        let read = method == Method::GET || method == Method::HEAD;
        let response = match path {
            RESTART if method == Method::POST => self.refusal(headers, Some(json!({"restarting": false}))).unwrap_or_else(|| self.restart()),
            NATIVE_STATUS if read => self.refusal(headers, None).unwrap_or_else(|| json_answer(StatusCode::OK, self.native_status(query))),
            SSR_STATUS if read => match self.refusal(headers, None) {
                Some(refused) => refused,
                None => json_answer(StatusCode::OK, self.ssr_status(headers).await),
            },
            _ => Response::builder().status(StatusCode::METHOD_NOT_ALLOWED).body(full(Bytes::new())).unwrap(),
        };
        if method == Method::HEAD {
            let (head, _) = response.into_parts();
            return Response::from_parts(head, full(Bytes::new()));
        }
        response
    }

    /// None when the call may proceed; otherwise the answer that says why it may not (`InternalServiceGate.refusal`).
    fn refusal(&self, headers: &HeaderMap, body: Option<Value>) -> Option<Response<Body>> {
        let mut answer = match body {
            Some(Value::Object(fields)) => fields,
            _ => Map::new(),
        };
        answer.insert("app".into(), json!(APP));
        let Some(expected) = self.secret() else {
            answer.insert("reason".into(), json!(format!("{ENV_KEY} is not available to the {APP} app: it is neither set in its environment nor readable from the api's data/internal/internal-service-secret. Set the same value on the api, admin and frontend services, or mount the api's data/internal directory read-only.")));
            return Some(json_answer(StatusCode::SERVICE_UNAVAILABLE, Value::Object(answer)));
        };
        let presented = headers.get(HEADER).map(HeaderValue::as_bytes).unwrap_or_default();
        if !same(presented, expected.as_bytes()) {
            answer.insert("reason".into(), json!("Not authorized."));
            return Some(json_answer(StatusCode::FORBIDDEN, Value::Object(answer)));
        }
        None
    }

    fn restart(&self) -> Response<Body> {
        eprintln!("[storefront-server] Restart requested (frontend restart requested by the api) — exiting in {}ms so the supervisor restarts this app.", EXIT_DELAY.as_millis());
        tokio::spawn(async {
            tokio::time::sleep(EXIT_DELAY).await;
            std::process::exit(0);
        });
        json_answer(StatusCode::OK, json!({"app": APP, "restarting": true, "exitInMs": EXIT_DELAY.as_millis() as u64, "reason": ""}))
    }

    fn native_status(&self, query: Option<&str>) -> Value {
        let site = query
            .into_iter()
            .flat_map(|q| q.split('&'))
            .filter_map(|pair| pair.split_once('=').or(Some((pair, ""))))
            .find(|(key, _)| *key == "site")
            .map(|(_, value)| percent_encoding::percent_decode_str(&value.replace('+', " ")).decode_utf8_lossy().to_string())
            .unwrap_or_default();
        json!({"app": APP, "processStartedAt": iso(self.started_at), "site": self.report.for_site(&site)})
    }

    async fn ssr_status(&self, headers: &HeaderMap) -> Value {
        let (theme, dir) = self.active_theme(headers).await;
        let entry = if !theme.is_empty() && !self.themes_dir.is_empty() { dir.join("ui-ssr").join("entry.mjs").to_string_lossy().to_string() } else { String::new() };
        let runtime_hash = self.runtime_script.rsplit('/').next().and_then(|file| file.strip_prefix("runtime-")).and_then(|rest| rest.strip_suffix(".js")).filter(|hash| !hash.is_empty() && hash.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')).unwrap_or("");
        json!({
            "app": APP,
            "themesDir": self.themes_dir,
            "pluginsDir": self.plugins_dir,
            "activeTheme": theme,
            "themeSsrEntry": entry,
            "themeSsrEntryExists": !entry.is_empty() && PathBuf::from(&entry).exists(),
            "pluginSsrBundles": self.plugin_bundles(),
            "runtimeScript": self.runtime_script,
            "runtimeHash": runtime_hash,
            "diagnosis": self.diagnose(&theme, &entry),
        })
    }

    /// The active theme of the api's frontend config, asked as the request names its host, and where it is: the platform's,
    /// or that site's own. '' when none resolves.
    async fn active_theme(&self, headers: &HeaderMap) -> (String, PathBuf) {
        let Some(url) = self.config_url.as_deref() else { return Default::default() };
        let mut ask: Vec<(HeaderName, HeaderValue)> = Vec::new();
        if let Some(secret) = self.secret().and_then(|s| HeaderValue::from_str(&s).ok()) {
            ask.push((HeaderName::from_static(HEADER), secret));
        }
        if let Some(host) = headers.get("x-forwarded-host").or_else(|| headers.get("host")) {
            ask.push((HeaderName::from_static("x-forwarded-host"), host.clone()));
        }
        match crate::warm::get(url, &ask, CONFIG_TIMEOUT).await {
            Ok((status, body)) if status.is_success() => serde_json::from_slice::<Value>(&body).ok().map(|config| self.located(&config)).unwrap_or_default(),
            _ => Default::default(),
        }
    }

    fn located(&self, config: &Value) -> (String, PathBuf) {
        let slug = config["activeTheme"]["slug"].as_str().unwrap_or_default().to_string();
        let site = match &config["site"]["id"] {
            Value::String(id) => id.clone(),
            Value::Number(id) => id.to_string(),
            _ => String::new(),
        };
        let place = |owner: String| crate::theme_location::dir(Path::new(&self.themes_dir), &crate::plan::Render { theme_slug: slug.clone(), theme_owner: owner, ..crate::plan::Render::document_only() });
        let shared = place(String::new());
        if shared.exists() || !crate::theme_location::is_owner(&site) {
            return (slug, shared);
        }
        let own = place(site);
        if own.exists() { (slug, own) } else { (slug, shared) }
    }

    /// Plugin slugs that ship a server bundle this process can see, by name, as the storefront lists them.
    fn plugin_bundles(&self) -> Vec<String> {
        if self.plugins_dir.is_empty() {
            return Vec::new();
        }
        let Ok(entries) = std::fs::read_dir(&self.plugins_dir) else { return Vec::new() };
        entries
            .flatten()
            .filter(|entry| entry.file_type().map(|t| t.is_dir()).unwrap_or(false))
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|slug| PathBuf::from(&self.plugins_dir).join(slug).join("ui-ssr").join("entry.mjs").exists())
            .collect::<std::collections::BTreeSet<String>>()
            .into_iter()
            .collect()
    }

    fn diagnose(&self, theme: &str, entry: &str) -> String {
        if self.themes_dir.is_empty() {
            return "THEMES_DIR is not set on this frontend process, so it cannot read any theme. Server rendering is off for every page. Set THEMES_DIR (and mount the themes volume) on the frontend service.".into();
        }
        if !PathBuf::from(&self.themes_dir).exists() {
            return format!("THEMES_DIR is set to \"{}\" but that directory does not exist in this container — the themes volume is not mounted here. Server rendering is off for every page.", self.themes_dir);
        }
        if theme.is_empty() {
            return "No active theme resolved from the api config, so there is nothing to render.".into();
        }
        if !PathBuf::from(entry).exists() {
            return format!("The active theme \"{theme}\" has no server bundle at {entry} in THIS container. Either the installed theme package ships no ui-ssr/, or the api installed it into a directory this process does not share. Server rendering is off for every page.");
        }
        "The active theme's server bundle is present and readable.".into()
    }
}

/// Whether two secrets are the same, in time that does not depend on how many leading bytes matched.
fn same(presented: &[u8], expected: &[u8]) -> bool {
    if expected.is_empty() || presented.len() != expected.len() {
        return false;
    }
    presented.iter().zip(expected).fold(0u8, |diff, (a, b)| diff | (a ^ b)) == 0
}

fn json_answer(status: StatusCode, body: Value) -> Response<Body> {
    Response::builder().status(status).header("content-type", "application/json").body(full(Bytes::from(body.to_string()))).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use http_body_util::BodyExt;

    fn internal(secret: Option<&str>, file: Option<PathBuf>) -> Internal {
        Internal::new(InternalConfig {
            secret: secret.map(str::to_string),
            secret_file: file,
            started_at: 0,
            report: Arc::new(NativeReport::new(None)),
            env: Box::new(|key| (key == "THEMES_DIR").then(|| "/nowhere/themes".to_string())),
            config_url: None,
            runtime_script: "/fc-runtime/runtime-AbC_1.js".into(),
        })
    }

    async fn call(internal: &Internal, path: &str, method: Method, query: Option<&str>, secret: Option<&str>) -> (StatusCode, Value) {
        let mut headers = HeaderMap::new();
        if let Some(secret) = secret {
            headers.insert(HEADER, HeaderValue::from_str(secret).unwrap());
        }
        let answer = internal.answer(path, &method, query, &headers).await;
        let status = answer.status();
        let body = answer.into_body().collect().await.unwrap().to_bytes();
        (status, if body.is_empty() { Value::Null } else { serde_json::from_slice(&body).unwrap() })
    }

    #[tokio::test]
    async fn every_endpoint_is_refused_without_the_secret_and_says_why() {
        let none = internal(None, None);
        let (status, body) = call(&none, RESTART, Method::POST, None, Some("x")).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body.as_object().unwrap().keys().collect::<Vec<_>>(), ["restarting", "app", "reason"]);
        assert_eq!(body["restarting"], json!(false));
        let set = internal(Some("s3cret"), None);
        for (path, method) in [(RESTART, Method::POST), (NATIVE_STATUS, Method::GET), (SSR_STATUS, Method::GET)] {
            let (status, body) = call(&set, path, method.clone(), None, Some("s3cres")).await;
            assert_eq!((status, &body["reason"]), (StatusCode::FORBIDDEN, &json!("Not authorized.")), "{path}");
            let (status, _) = call(&set, path, method, None, None).await;
            assert_eq!(status, StatusCode::FORBIDDEN, "{path} with no header");
        }
        assert_eq!(call(&set, RESTART, Method::GET, None, Some("s3cret")).await.0, StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(call(&set, SSR_STATUS, Method::POST, None, Some("s3cret")).await.0, StatusCode::METHOD_NOT_ALLOWED);
    }

    #[tokio::test]
    async fn the_secret_is_read_from_the_file_the_api_writes_while_none_was_given() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("internal-service-secret");
        let internal = internal(None, Some(file.clone()));
        assert_eq!(call(&internal, NATIVE_STATUS, Method::GET, None, Some("later")).await.0, StatusCode::SERVICE_UNAVAILABLE);
        std::fs::write(&file, "later\n").unwrap();
        let (status, body) = call(&internal, NATIVE_STATUS, Method::GET, Some("site=s%201"), Some("later")).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, json!({"app": "frontend", "processStartedAt": "1970-01-01T00:00:00.000Z", "site": null}));
    }

    #[tokio::test]
    async fn the_native_status_is_the_named_sites_alone() {
        let internal = internal(Some("k"), None);
        internal.report.page("s 1", "native", true, "0123456789ab", "theme:t@1");
        internal.report.page("other", "native", true, "0123456789ab", "theme:t@1");
        let (_, body) = call(&internal, NATIVE_STATUS, Method::GET, Some("x=1&site=s%201"), Some("k")).await;
        assert_eq!(body["site"]["mode"], json!("native"));
        let (_, body) = call(&internal, NATIVE_STATUS, Method::GET, None, Some("k")).await;
        assert_eq!(body["site"], Value::Null, "no site named, none reported");
    }

    #[tokio::test]
    async fn the_ssr_status_says_what_this_process_sees_and_head_has_no_body() {
        let internal = internal(Some("k"), None);
        let (status, body) = call(&internal, SSR_STATUS, Method::GET, None, Some("k")).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["app"], json!("frontend"));
        assert_eq!(body["runtimeHash"], json!("AbC_1"));
        assert_eq!(body["pluginSsrBundles"], json!([]));
        assert!(body["diagnosis"].as_str().unwrap().contains("that directory does not exist"));
        let (status, body) = call(&internal, SSR_STATUS, Method::HEAD, None, Some("k")).await;
        assert_eq!((status, body), (StatusCode::OK, Value::Null));
    }

    #[test]
    fn secrets_compare_whole() {
        assert!(same(b"abc", b"abc"));
        assert!(!same(b"abd", b"abc"));
        assert!(!same(b"ab", b"abc"));
        assert!(!same(b"", b""));
    }
}
