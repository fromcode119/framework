//! A page drawn by the native front itself: the backend's plan for it, the theme's markup from the generation's
//! program guest, the document around it from the same program, compressed as `DocumentCompression` compresses it.
//!
//! When the api plans (`planApi`), it also answers every address that is no document to draw (a redirect, a 400, the
//! holding page, a miss) and that answer is sent from here, so the backend's plan socket is never asked. Without it,
//! the backend plans.
//!
//! A page the native program cannot draw is drawn by a Node render host of the same generation, started for it
//! (`Kind::Node`): a site set to the Node renderer or to compare (whose native page is then drawn after the answer and
//! compared), a program that could not be translated or has parts lyite.js cannot run, and a native render that failed.
//!
//! Anything this cannot do for certain is not done: it returns `None` and the visitor's request goes to the backend,
//! which answers as it always has. That covers an address the api declines, a site with no theme, a failure of the api,
//! and a page no host could draw.

use crate::api_plan::{ApiOutcome, ApiPlans, Keyed};
use crate::rules::HeaderRules;
use crate::compression::{self, Encoding};
use crate::document_assets::DocumentAssets;
use crate::document_cache::{DocumentCache, Stored};
use crate::plan::{document_status, PlanClient, Planned, Program};
use crate::native_report::{Check, NativeReport};
use crate::plan::Render;
use crate::program_host::{Kind, Programs};
use serde_json::Value;
use crate::{full, Body};
use hyper::header::{HeaderMap, HeaderName, HeaderValue};
use bytes::Bytes;
use hyper::{Response, StatusCode};
use std::net::IpAddr;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

/// The site renderer settings (`ssr_renderer`) that ask for the native program: alone, or compared with Node's page.
const NATIVE: &str = "native";
const COMPARE: &str = "compare";

/// What the plan answer carries that is not the document's: the plan's own type, length and cache rule.
const PLAN_ONLY: [&str; 5] = ["x-fc-document-plan", "content-type", "content-length", "cache-control", "content-encoding"];

/// Whether the api is asked what a path that is no page answers: a root file (robots, sitemap, a well-known or
/// plugin-declared file, a site icon), the document route's own address, and the not-found page at any address the
/// storefront has no route for. Anything but a page, the site's api and the internal endpoints.
pub fn is_api_answered(path: &str) -> bool {
    !is_page_path(path) && !crate::api_proxy::is_api_path(path) && !crate::internal::ENDPOINTS.contains(&path)
}

/// Whether a path may be a page: not under `/api`, `/internal` or `/fc-` (the backend's own routes) and its last segment
/// names no file (no dot). The backend decides the rest: a path that is no document comes back from the plan as an
/// answer of its own and is passed on to it.
pub fn is_page_path(path: &str) -> bool {
    let last = path.rsplit('/').next().unwrap_or("");
    !last.contains('.') && !["/api", "/internal", "/fc-"].iter().any(|prefix| path == *prefix || path.starts_with(&format!("{prefix}/")) || (*prefix == "/fc-" && path.starts_with("/fc-")))
}

#[cfg(test)]
mod tests {
    use super::is_page_path;

    #[test]
    fn only_a_path_that_may_be_a_page_is_planned() {
        for page in ["/", "/shop", "/shop/a-b", "/bg/about"] {
            assert!(is_page_path(page), "{page}");
        }
        for other in ["/robots.txt", "/a/b.css", "/api", "/api/v1/x", "/internal/restart", "/fc-runtime/x", "/fc-document/a"] {
            assert!(!is_page_path(other), "{other}");
        }
    }

    #[test]
    fn a_compared_page_says_which_part_differed_first() {
        use serde_json::json;
        assert_eq!(super::first_difference(&json!({"html": "a", "head": "h"}), &json!({"html": "a", "head": "h"})), None);
        assert_eq!(super::first_difference(&json!({"html": "a", "head": "h"}), &json!({"html": "b", "head": "h"})), Some("html".into()));
        assert_eq!(super::first_difference(&json!({"html": "a"}), &json!({"html": "a", "styles": []})), Some("styles".into()));
        assert_eq!(super::first_difference(&json!({"html": "a"}), &json!(null)), Some(String::new()));
    }

    #[test]
    fn the_api_is_asked_about_every_other_path_but_its_own_and_the_internal_ones() {
        for asked in ["/robots.txt", "/favicon.ico", "/.well-known/security.txt", "/feeds/a.xml", "/fc-public-route/llms.txt", "/a/b.css", "/index.html", "/_next/static/x.js", "/internal/status", "/fc-document/shop"] {
            assert!(super::is_api_answered(asked), "{asked}");
        }
        for other in ["/", "/shop", "/api", "/api/v1/x", "/internal/restart", "/internal/native-status", "/internal/ssr-status"] {
            assert!(!super::is_api_answered(other), "{other}");
        }
    }
}

pub struct Native {
    /// Asked first when the launcher named it; the backend (`plan`) plans what it declines or fails to answer.
    pub api: Option<ApiPlans>,
    pub plan: PlanClient,
    pub programs: Arc<Programs>,
    pub cache: DocumentCache,
    /// This build's document assets, laid over every plan; without them only a plan that carries its own is drawn.
    pub assets: Option<DocumentAssets>,
    /// What the native renderer did for each site, for the console.
    pub report: Arc<NativeReport>,
}

/// The visitor's request as a page takes it: what was asked, by whom, and where the header rules are looked up.
pub struct Visit<'a> {
    pub path_and_query: &'a str,
    /// The path the header rules are matched against.
    pub path: &'a str,
    pub headers: &'a HeaderMap,
    /// The address this request came from, appended to the proxy chain the api resolves the visitor from.
    pub peer: Option<IpAddr>,
    /// A HEAD request: the same answer, without its body.
    pub head: bool,
    /// A request no copy may answer and none is kept from (a page asked with POST, PUT, PATCH or DELETE): drawn as the
    /// page is drawn for a GET, as the storefront draws it.
    pub fresh: bool,
}

impl Native {
    /// The visitor's answer, the site's header rules applied, a public file an answer names read from `files`; None when
    /// the backend is to answer.
    pub async fn page(&self, visit: &Visit<'_>, rules: &HeaderRules, files: &crate::static_files::StaticFiles) -> Option<Response<Body>> {
        // Negotiated once, here. A header that is not text is no header: identity.
        let accept = visit.headers.get("accept-encoding").and_then(|v| v.to_str().ok()).unwrap_or("");
        let encoding = Encoding::negotiate(accept);
        let relay = |answer: crate::visitor_answer::VisitorAnswer| Some(answer.with_public_file(|file| files.read(file)).respond(visit.path, rules, accept, visit.head));
        // What is said about this request first, which is cheap: whether a cache may serve it and the site's security
        // headers. The api is asked when it plans; what it declines or cannot answer goes to the backend whole.
        // A request no copy may serve comes back planned already, in the same call.
        let mut planned_now = None;
        let (key, site_headers) = match &self.api {
            Some(api) if visit.fresh => match api_answer(api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await)? {
                ApiOutcome::Document(planned) => {
                    let headers = match &planned { Planned::Document { headers, .. } => headers.clone(), Planned::Answer { .. } => return None };
                    planned_now = Some(planned);
                    (None, headers)
                }
                ApiOutcome::Answer(answer) => return relay(answer),
                ApiOutcome::Declined => return None,
            },
            None if visit.fresh => return None,
            Some(api) => match api_answer(api.cache_key(visit.path_and_query, visit.headers, visit.peer, encoding).await)? {
                ApiOutcome::Document(Keyed::Key { key, headers }) => (key, headers),
                ApiOutcome::Document(Keyed::Planned(planned)) => {
                    let headers = match &planned { Planned::Document { headers, .. } => headers.clone(), Planned::Answer { .. } => return None };
                    planned_now = Some(planned);
                    (None, headers)
                }
                ApiOutcome::Answer(answer) => return relay(answer),
                ApiOutcome::Declined => return None,
            },
            None => match self.plan.cache_key(visit.path_and_query, visit.headers, encoding).await {
                Ok(Some(keyed)) => keyed,
                Ok(None) => return None,
                Err(error) => {
                    eprintln!("[storefront-server] native page skipped: {error}");
                    return None;
                }
            },
        };
        if let Some(stored) = key.as_deref().and_then(|key| self.cache.get(key, encoding)) {
            return answer(stored.status, stored.body, stored.encoding, &site_headers, "hit", visit, rules);
        }
        let planned = match (planned_now, &self.api) {
            (Some(planned), _) => planned,
            (None, Some(api)) => match api_answer(api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await)? {
                ApiOutcome::Document(planned) => planned,
                ApiOutcome::Answer(answer) => return relay(answer),
                ApiOutcome::Declined => return None,
            },
            (None, None) => match self.plan.fetch(visit.path_and_query, visit.headers, encoding).await {
                Ok(planned) => planned,
                Err(error) => {
                    eprintln!("[storefront-server] native page skipped: {error}");
                    return None;
                }
            },
        };
        let Planned::Document { mut plan, render, headers } = planned else { return None };
        match &self.assets {
            Some(assets) => assets.overlay(&mut plan),
            None if !DocumentAssets::carried_by(&plan) => return None,
            None => {}
        }
        let mut render = render?;
        let site = render.site_id();
        self.report.page(&site, &render.renderer, self.programs.translates(), &render.generation_token, &render.generation_signature);
        let (native, compare) = (render.renderer == NATIVE, render.renderer == COMPARE);
        // A generation with no program is translated first (the page waits for it); one that cannot be, or has parts
        // lyite.js cannot run, is drawn by Node.
        let ready = (native || compare) && matches!(self.programs.program(&render).await, Program::Ready(_));
        let mut drawn = None;
        if native && ready {
            match draw(&self.programs, Kind::Program, &mut render, &plan).await {
                Ok(page) => drawn = Some(page),
                Err(error) => eprintln!("[storefront-server] native page not drawn, Node draws it: {error}"),
            }
        }
        let natively = drawn.is_some();
        if drawn.is_none() && self.programs.starts_node() {
            match draw(&self.programs, Kind::Node, &mut render, &plan).await {
                Ok(page) => drawn = Some(page),
                Err(error) => eprintln!("[storefront-server] the Node render host did not draw the page, the backend does: {error}"),
            }
        }
        if native {
            self.report.served(&site, natively);
        }
        let (markup, html) = drawn?;
        if compare {
            self.check(render, ready, markup, site, visit.path.to_string());
        }
        let body = Bytes::from(compression::encode(html.as_bytes(), encoding));
        let status = document_status(&plan);
        // Kept only for what the backend's own cache would keep: a key, and no cookie set on the way.
        let cacheable = key.is_some() && !headers.contains_key("set-cookie");
        if let (true, Some(key)) = (cacheable, key.as_deref()) {
            self.cache.put(key, Stored { status, encoding, body: body.clone() });
        }
        answer(status, body, encoding, &headers, if cacheable { "miss" } else { "bypass" }, visit, rules)
    }
}

impl Native {
    /// In compare mode, the native program's page for the same request is drawn after the visitor's answer and compared
    /// with the page Node drew, as the storefront checks it (`ProgramRenderCheck`); the console reads the counts.
    fn check(&self, mut render: Render, ready: bool, served: Value, site: String, path: String) {
        let (programs, report) = (self.programs.clone(), self.report.clone());
        tokio::spawn(async move {
            if !ready {
                report.checked(&site, Check::NotRendered, &path, "");
                return;
            }
            let outcome = match programs.host(&render, Kind::Program).await {
                Ok(host) => {
                    if let Some(request) = render.request.as_object_mut() {
                        request.insert("provisions".into(), host.provisions.clone());
                    }
                    match host.page(&render.request, now()).await {
                        Ok(markup) if markup.is_null() => (Check::NotRendered, String::new()),
                        Ok(markup) => match first_difference(&served, &markup) {
                            None => (Check::Identical, String::new()),
                            Some(place) => (Check::Different, place),
                        },
                        Err(_) => {
                            programs.lost(&render, &host).await;
                            (Check::Failed, String::new())
                        }
                    }
                }
                Err(_) => (Check::NotRendered, String::new()),
            };
            report.checked(&site, outcome.0, &path, &outcome.1);
        });
    }
}

/// The page's markup and document from the host of `kind` for this generation; Err (the host forgotten when it failed
/// mid-call) when it cannot.
async fn draw(programs: &Arc<Programs>, kind: Kind, render: &mut Render, plan: &Value) -> Result<(Value, String), String> {
    let host = programs.host(render, kind).await?;
    if let Some(request) = render.request.as_object_mut() {
        request.insert("provisions".into(), host.provisions.clone());
    }
    let now = now();
    let drawn = async {
        let markup = host.page(&render.request, now).await?;
        let html = host.document(plan, &markup, now).await?;
        Ok::<_, String>((markup, html))
    }
    .await;
    if drawn.is_err() {
        programs.lost(render, &host).await;
    }
    drawn
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Where two markups first differ: the first part (by name) whose value is not the same; None when they are equal.
fn first_difference(a: &Value, b: &Value) -> Option<String> {
    if a == b {
        return None;
    }
    match (a.as_object(), b.as_object()) {
        (Some(a), Some(b)) => a.keys().chain(b.keys()).find(|key| a.get(*key) != b.get(*key)).cloned().or_else(|| Some(String::new())),
        _ => Some(String::new()),
    }
}

/// What the api said; None (the backend answers the request) when it failed, the failure said in the log.
fn api_answer<T>(answer: Result<ApiOutcome<T>, String>) -> Option<ApiOutcome<T>> {
    match answer {
        Ok(answer) => Some(answer),
        Err(error) => {
            eprintln!("[storefront-server] the api did not plan this page, the backend answers it: {error}");
            None
        }
    }
}

/// A document answer: the site's headers from the backend (less what belongs to the plan's own JSON), the type and
/// encoding of this body, what the cache did, as the backend labels it, and the header rules over all of it. A HEAD
/// request gets the same headers, its length included, and no body.
fn answer(status: StatusCode, body: Bytes, encoding: Encoding, site_headers: &HeaderMap, cache: &'static str, visit: &Visit<'_>, rules: &HeaderRules) -> Option<Response<Body>> {
    let mut response = Response::builder().status(status);
    let carried = response.headers_mut()?;
    for (name, value) in site_headers.iter() {
        if !PLAN_ONLY.contains(&name.as_str()) {
            carried.append(name.clone(), value.clone());
        }
    }
    carried.insert(HeaderName::from_static("content-type"), HeaderValue::from_static("text/html; charset=utf-8"));
    carried.insert(HeaderName::from_static("vary"), HeaderValue::from_static("Accept-Encoding"));
    if let Some(value) = encoding.header_value() {
        carried.insert(HeaderName::from_static("content-encoding"), HeaderValue::from_static(value));
    }
    carried.insert(HeaderName::from_static("content-length"), HeaderValue::from(body.len()));
    carried.insert(HeaderName::from_static("x-fc-document-cache"), HeaderValue::from_static(cache));
    for (name, value) in rules.for_path(visit.path) {
        if let (Ok(name), Ok(value)) = (HeaderName::from_bytes(name.to_ascii_lowercase().as_bytes()), HeaderValue::from_str(&value)) {
            carried.insert(name, value);
        }
    }
    response.body(full(if visit.head { Bytes::new() } else { body })).ok()
}
