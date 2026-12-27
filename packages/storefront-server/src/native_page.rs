//! A page drawn by the native front itself: the api's plan for it, the theme's markup from the generation's program
//! guest, the document around it from the same program, compressed as `DocumentCompression` compresses it. The api
//! also answers every address that is no document to draw (a redirect, a 400, the holding page, a miss, a root file)
//! and that answer is sent from here.
//!
//! A page the native program cannot draw is drawn by a Node render host of the same generation, started for it
//! (`Kind::Node`): a site set to the Node renderer or to compare (whose native page is then drawn after the answer and
//! compared), a program that could not be translated or has parts lyite.js cannot run, and a native render that failed.
//!
//! A page drawn for one visitor is answered in two parts when it can be (`opened_page`).
//!
//! The guest a page will most likely be drawn by is started while the api plans the page (`ahead`), not after.
//!
//! After a theme or a plugin was installed the site's program is made anew. Until it is, a public page is answered as it
//! was last drawn if the site's content is the same (`meanwhile`), and any other is drawn by the program the site had until now (`stood_in`).
//!
//! A site with no theme, and a page no host could draw, get the document alone, with no markup in it, for the browser
//! to draw. While the api cannot be reached a public page is answered as it is kept here (`without_api`). When there is
//! none, or a page cannot be made, the visitor is told so with a 503 no cache may keep.

use crate::agent_markdown;
use crate::api_plan::{ApiOutcome, ApiPlans, Keyed};
use crate::rules::HeaderRules;
use crate::compression::{self, Encoding};
use crate::document_assets::DocumentAssets;
use crate::document_cache::{DocumentCache, Stored};
use crate::last_drawn::LastDrawn;
use crate::missing_pages::MissingPages;
use crate::openings::Openings;
use crate::ready_pages::ReadyPages;
use crate::plan::{document_status, Dictionary, Planned, Program};
use crate::native_report::{Check, NativeReport};
use crate::page_css;
use crate::plan::Render;
use crate::without_api::WithoutApi;
use crate::program_host::{Kind, Programs};
use serde_json::Value;
use crate::{failure, full, method_answer, Body};
use hyper::header::{HeaderMap, HeaderName, HeaderValue};
use bytes::Bytes;
use hyper::{Method, Response, StatusCode};
use std::net::IpAddr;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// The site renderer settings (`ssr_renderer`) that ask for the native program: alone, or compared with Node's page.
const NATIVE: &str = "native";
const COMPARE: &str = "compare";
/// How long the api may take to say what a page is kept under before it is taken to be planning the page instead, which
/// it does in the same call for a request no copy may serve (`Visit::may_be_planned_at_once`).
const PLANNING: Duration = Duration::from_millis(30);

/// What the plan answer carries that is not the document's: the plan's own type, length and cache rule.
const PLAN_ONLY: [&str; 5] = ["x-fc-document-plan", "content-type", "content-length", "cache-control", "content-encoding"];

#[cfg(test)]
mod tests {
    #[test]
    fn only_a_request_no_copy_may_serve_can_be_planned_at_once() {
        use hyper::header::HeaderMap;
        let (plain, mut known) = (HeaderMap::new(), HeaderMap::new());
        known.insert("cookie", "a=b".parse().unwrap());
        let ask = |path_and_query, headers| super::Visit { path_and_query, path: "/", headers, peer: None, head: false, fresh: false, refresh: false }.may_be_planned_at_once();
        assert!(!ask("/", &plain));
        assert!(ask("/?from=ad", &plain));
        assert!(ask("/", &known));
    }

    #[test]
    fn a_compared_page_says_which_part_differed_first() {
        use serde_json::json;
        assert_eq!(super::first_difference(&json!({"html": "a", "head": "h"}), &json!({"html": "a", "head": "h"})), None);
        assert_eq!(super::first_difference(&json!({"html": "a", "head": "h"}), &json!({"html": "b", "head": "h"})), Some("html".into()));
        assert_eq!(super::first_difference(&json!({"html": "a"}), &json!({"html": "a", "styles": []})), Some("styles".into()));
        assert_eq!(super::first_difference(&json!({"html": "a"}), &json!(null)), Some(String::new()));
    }
}

pub struct Native {
    pub api: ApiPlans,
    pub programs: Arc<Programs>,
    pub cache: DocumentCache,
    /// What a page drawn for one visitor begins with while it is being made.
    pub openings: Openings,
    /// The public pages drawn again when their site changes.
    pub ready: ReadyPages,
    /// Each site as the api last described it.
    pub without_api: WithoutApi,
    /// Who asks for page after page that is not there.
    pub missing: MissingPages,
    /// This build's document assets, laid over every plan.
    pub assets: DocumentAssets,
    /// What the native renderer did for each site, for the console.
    pub report: Arc<NativeReport>,
}

/// A page as HTML, with what decides how it is answered. `whole`: not a page served without the theme's markup because no
/// host could draw it.
pub struct Drawn {
    pub status: StatusCode,
    pub html: String,
    pub whole: bool,
    pub headers: HeaderMap,
    pub markdown: bool,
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
    /// Asked by this server itself to keep the page ready (`ready_pages`), not by a visitor.
    pub refresh: bool,
}

impl Visit<'_> {
    /// Whether the api may answer the first question with the plan: only for a request whose query or cookie a kept copy
    /// may not serve (`DocumentCacheKey.cacheable`). Any other gets its key, and a page drawn before starts nothing.
    fn may_be_planned_at_once(&self) -> bool {
        self.path_and_query.contains('?') || self.headers.contains_key("cookie")
    }

    fn accept(&self) -> &str {
        // A header that is not text is no header: identity.
        self.headers.get("accept-encoding").and_then(|v| v.to_str().ok()).unwrap_or("")
    }
}

/// The key a page's Markdown is kept under, beside its HTML's.
fn markdown_key(key: &str) -> String {
    format!("{key}|{}", agent_markdown::CONTENT_TYPE)
}

impl Native {
    /// The visitor's answer, the site's header rules applied, a public file an answer names read from `files`.
    pub async fn page(self: &Arc<Self>, visit: &Visit<'_>, rules: &HeaderRules, files: &crate::static_files::StaticFiles) -> Response<Body> {
        match self.answered(visit, rules, files).await {
            Ok(answer) => answer,
            Err(error) => match self.as_it_was(visit, rules) {
                Some(answer) => {
                    eprintln!("[storefront-server] {} answered as it was kept: the api did not plan this page: {error}", visit.path);
                    answer
                }
                None => unavailable(&format!("the api did not plan this page: {error}"), visit, rules),
            },
        }
    }

    /// The public page kept here, while the api cannot say whether it still is one.
    fn as_it_was(&self, visit: &Visit<'_>, rules: &HeaderRules) -> Option<Response<Body>> {
        let encoding = Encoding::negotiate(visit.accept());
        let (keys, headers) = self.without_api.keys(visit, encoding)?;
        let kept = keys.iter().find_map(|key| self.cache.get(key, encoding)).filter(|kept| kept.status == StatusCode::OK)?;
        Some(answer(kept.status, kept.body, kept.encoding, Format::Html, &headers, "stale", visit, rules))
    }

    /// What the api said of an address no page is drawn for: a page kept for it is of a site that has changed since.
    fn no_page(&self, visit: &Visit<'_>) {
        let encoding = Encoding::negotiate(visit.accept());
        if self.without_api.keys(visit, encoding).is_some_and(|(keys, _)| keys.iter().any(|key| self.cache.holds(key))) {
            self.without_api.forget(visit);
        }
    }

    /// Err when the api could not say.
    async fn answered(self: &Arc<Self>, visit: &Visit<'_>, rules: &HeaderRules, files: &crate::static_files::StaticFiles) -> Result<Response<Body>, String> {
        // Negotiated once, here.
        let encoding = Encoding::negotiate(visit.accept());
        let relay = |answer: crate::visitor_answer::VisitorAnswer| answer.with_public_file(|file| files.read(file)).respond(visit.path, rules, visit.accept(), visit.head);
        // The page is made in this very call; any other asks for its turn once it is known not to be kept.
        let mut turn = if visit.fresh || visit.may_be_planned_at_once() { self.missing.turn(visit).await } else { None };
        // What is said about this request first, which is cheap: whether a cache may serve it and the site's security
        // headers. A request no copy may serve comes back planned already, in the same call.
        let outcome = match visit.fresh {
            true => {
                self.ahead(visit);
                self.api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await?.map(Keyed::Planned)
            }
            false => {
                let opening = self.opening(visit);
                let asked = self.api.cache_key(visit.path_and_query, visit.headers, visit.peer, encoding, opening.is_some());
                tokio::pin!(asked);
                let said = if visit.may_be_planned_at_once() {
                    match tokio::time::timeout(PLANNING, &mut asked).await {
                        Ok(said) => said?,
                        Err(_) => {
                            self.ahead(visit);
                            asked.await?
                        }
                    }
                } else {
                    asked.await?
                };
                match (said, opening) {
                    (ApiOutcome::Document(Keyed::Opened(opened)), Some(opening)) => return Ok(self.opened(opened, &opening, encoding, visit, rules)),
                    (said, _) => said,
                }
            }
        };
        let (key, planned) = match outcome {
            ApiOutcome::Document(Keyed::Planned(planned)) => (None, planned),
            ApiOutcome::Document(Keyed::Opened(_)) => return Err("the api opened a page nobody asked it to open".into()),
            ApiOutcome::Document(Keyed::Key { key, headers, markdown }) => {
                if let Some(key) = &key {
                    self.without_api.described(visit, key, &headers);
                }
                // A request for Markdown is kept under a key of its own, so a page kept for a browser never answers it.
                let kept = key.as_deref().map(|key| if markdown { markdown_key(key) } else { key.to_string() });
                if let Some((kept, stored)) = kept.as_deref().and_then(|key| Some((key, self.cache.get(key, encoding)?))) {
                    if stored.status == StatusCode::OK && !stored.markdown {
                        self.ready.seen(visit, encoding, kept);
                    }
                    let format = if stored.markdown { Format::Markdown } else { Format::Html };
                    return Ok(answer(stored.status, stored.body, stored.encoding, format, &headers, "hit", visit, rules));
                }
                if turn.is_none() {
                    turn = self.missing.turn(visit).await;
                }
                self.ahead(visit);
                match self.api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await? {
                    ApiOutcome::Document(planned) => (key, planned),
                    ApiOutcome::Answer(answer) => {
                        self.no_page(visit);
                        return Ok(relay(answer));
                    }
                    ApiOutcome::Declined => return Ok(not_found(visit, rules)),
                }
            }
            ApiOutcome::Answer(answer) => {
                self.no_page(visit);
                return Ok(relay(answer));
            }
            ApiOutcome::Declined => return Ok(not_found(visit, rules)),
        };
        if let Some(kept) = key.as_deref().and_then(|key| self.meanwhile(&planned, key, encoding, visit)) {
            return Ok(answer(kept.status, kept.body, kept.encoding, Format::Html, &planned.headers, "stale", visit, rules));
        }
        let missing = document_status(&planned.plan) == StatusCode::NOT_FOUND;
        let answer = self.document(planned, key, encoding, visit, rules).await;
        if missing {
            self.missing.missed(visit);
        }
        drop(turn);
        Ok(answer)
    }

    /// The page as it was last drawn, while the program that will draw it is being made: an installed theme or plugin
    /// gives the site a new one, which takes seconds on a large site. The api has just said that the page is still there
    /// and public. None when nothing needs waiting for, this page was not drawn before, or the site's content has changed.
    fn meanwhile(&self, planned: &Planned, key: &str, encoding: Encoding, visit: &Visit<'_>) -> Option<Stored> {
        let render = planned.render.as_ref().filter(|render| render.renderer == NATIVE)?;
        if planned.markdown || document_status(&planned.plan) != StatusCode::OK || !self.programs.in_the_making(render) {
            return None;
        }
        let kept = self.cache.last(key, encoding).filter(|kept| kept.status == StatusCode::OK)?;
        self.ready.seen(visit, encoding, key);
        self.prepare(render);
        Some(kept)
    }

    /// The program this page would be drawn by, made now if a page would have to wait for it.
    pub async fn make_program(&self, visit: &Visit<'_>) {
        let encoding = Encoding::negotiate(visit.accept());
        let Ok(ApiOutcome::Document(planned)) = self.api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await else { return };
        if let Some(render) = planned.render.filter(|render| render.renderer == NATIVE && self.programs.in_the_making(render)) {
            self.programs.prepare(&render, now()).await;
        }
    }

    /// The key a public page would be kept under now; None when no copy may serve it. Err when the api could not say.
    pub async fn kept_under(&self, visit: &Visit<'_>) -> Result<Option<String>, String> {
        let encoding = Encoding::negotiate(visit.accept());
        Ok(match self.api.cache_key(visit.path_and_query, visit.headers, visit.peer, encoding, false).await? {
            ApiOutcome::Document(Keyed::Key { key, headers, markdown: false }) => {
                if let Some(key) = &key {
                    self.without_api.described(visit, key, &headers);
                }
                key
            }
            ApiOutcome::Answer(_) => {
                self.no_page(visit);
                None
            }
            _ => None,
        })
    }

    /// The page drawn and kept, unless it is kept already: the key it is kept under. None when it is no page a copy may
    /// serve any more.
    /// `ahead`: nobody asked for it yet, so it is drawn only where the cache has room.
    pub async fn redraw(&self, visit: &Visit<'_>, ahead: bool) -> Result<Option<String>, String> {
        let encoding = Encoding::negotiate(visit.accept());
        let Some(key) = self.kept_under(visit).await? else { return Ok(None) };
        if self.cache.get(&key, encoding).is_some() || (ahead && !self.cache.has_room_ahead(&key)) {
            return Ok(Some(key));
        }
        let ApiOutcome::Document(planned) = self.api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await? else { return Ok(None) };
        let answer = self.document(planned, Some(key.clone()), encoding, visit, &HeaderRules::default()).await;
        Ok((answer.status() == StatusCode::OK || answer.status().is_server_error()).then_some(key))
    }

    /// The program that drew the last page asked under this name is made ready beside the call that plans this one.
    fn ahead(&self, visit: &Visit<'_>) {
        let (programs, name) = (self.programs.clone(), LastDrawn::name(visit.headers));
        tokio::spawn(async move { programs.ahead(&name, now()).await });
    }

    /// A method that does not read, asked of an address that is no page: an address the storefront has no route for
    /// shows its not-found page to every method, and a route of its own takes only reads.
    pub async fn other_method(&self, visit: &Visit<'_>, method: &Method, rules: &HeaderRules) -> Response<Body> {
        let encoding = Encoding::negotiate(visit.accept());
        match self.api.fetch(visit.path_and_query, visit.headers, visit.peer, encoding).await {
            Ok(ApiOutcome::Document(planned)) if document_status(&planned.plan) == StatusCode::NOT_FOUND => match method_answer::for_page(method) {
                Some(refused) => with_rules(refused, visit.path, rules),
                None => self.document(planned, None, encoding, visit, rules).await,
            },
            Ok(ApiOutcome::Declined) => not_found(visit, rules),
            Ok(_) => with_rules(method_answer::for_route(method), visit.path, rules),
            Err(error) => unavailable(&format!("the api did not plan this page: {error}"), visit, rules),
        }
    }

    /// The planned page, drawn and kept under `key` when it may be.
    async fn document(&self, planned: Planned, key: Option<String>, encoding: Encoding, visit: &Visit<'_>, rules: &HeaderRules) -> Response<Body> {
        let Drawn { status, html, whole, headers, markdown } = match self.drawn(planned, key.is_none(), visit).await {
            Ok(drawn) => drawn,
            Err(error) => return unavailable(&format!("the page could not be drawn: {error}"), visit, rules),
        };
        // Markdown when the api said so (an AI agent, on a site that offers it); otherwise the page as every browser gets it.
        let format = if markdown { Format::Markdown } else { Format::Html };
        let text = match format {
            Format::Markdown => agent_markdown::from_html(&html),
            Format::Html => page_css::trimmed(&html),
        };
        let body = Bytes::from(compression::encode(text.as_bytes(), encoding));
        // Kept only for what a document cache keeps: a key, and no cookie set on the way.
        let cacheable = whole && key.is_some() && !headers.contains_key("set-cookie");
        if let (true, Some(key)) = (cacheable, key.as_deref()) {
            if status == StatusCode::OK && !markdown {
                self.ready.seen(visit, encoding, key);
            }
            // Under the key this request asked by, whichever format it got.
            let key = if markdown { markdown_key(key) } else { key.to_string() };
            self.cache.put(&key, Stored { status, encoding, body: body.clone(), markdown: matches!(format, Format::Markdown) });
        }
        answer(status, body, encoding, format, &headers, if cacheable { "miss" } else { "bypass" }, visit, rules)
    }

    /// The planned page as HTML. `personal`: drawn for this visitor alone, so the next page there may be opened ahead.
    pub async fn drawn(&self, planned: Planned, uncached: bool, visit: &Visit<'_>) -> Result<Drawn, String> {
        let personal = uncached && visit.headers.contains_key("cookie");
        let Planned { mut plan, render, dictionary, headers, markdown } = planned;
        self.assets.overlay(&mut plan);
        // A page with a theme whose markup no host could draw is served without it, and is not kept; nor is one another
        // generation's program stood in for.
        let (drawn, whole) = match render {
            Some(render) => match self.stood_in(&render, &plan, dictionary.as_ref(), visit, personal).await {
                Some(html) => (Some((html, false)), false),
                None => (self.themed(render, &plan, dictionary.as_ref(), visit, personal).await.map(|html| (html, true)), false),
            },
            None => (None, true),
        };
        let (html, whole) = match drawn {
            Some(drawn) => drawn,
            None => (self.bare(&plan, dictionary.as_ref()).await?, whole),
        };
        let status = document_status(&plan);
        if personal && status == StatusCode::OK && !markdown {
            self.openings.learn(&LastDrawn::name(visit.headers), visit.path_and_query, &html);
        }
        Ok(Drawn { status, html, whole, headers, markdown })
    }

    /// The page drawn by the program the site had until now, while its new one is being made; None when nothing needs
    /// waiting for or no program can stand in. A page being made ready waits for the new one.
    async fn stood_in(&self, render: &Render, plan: &Value, dictionary: Option<&Dictionary>, visit: &Visit<'_>, personal: bool) -> Option<String> {
        if render.renderer != NATIVE || visit.refresh {
            return None;
        }
        let before = self.programs.standing_in(render, &LastDrawn::name(visit.headers)).await?;
        self.prepare(render);
        draw(&self.programs, Kind::Program, &before, plan, dictionary, personal).await.ok().map(|(_, html)| html)
    }

    /// Makes the program of `render` ready beside what is being answered.
    fn prepare(&self, render: &Render) {
        let (programs, render) = (self.programs.clone(), render.clone());
        tokio::spawn(async move { programs.prepare(&render, now()).await });
    }

    /// The page with the theme's markup in it; None when no host could draw it. `personal`: no copy may answer this
    /// visitor, so their next page is drawn as well.
    async fn themed(&self, render: Render, plan: &Value, dictionary: Option<&Dictionary>, visit: &Visit<'_>, personal: bool) -> Option<String> {
        let site = render.site_id();
        self.programs.draws(&site, &render.generation_token);
        self.report.page(&site, &render.renderer, self.programs.translates(), &render.generation_token, &render.generation_signature);
        let (native, compare) = (render.renderer == NATIVE, render.renderer == COMPARE);
        // A generation with no program is translated first (the page waits for it); one that cannot be, or has parts
        // lyite.js cannot run, is drawn by Node.
        let ready = (native || compare) && matches!(self.programs.program(&render).await, Program::Ready(_));
        let mut drawn = None;
        if native && ready {
            match draw(&self.programs, Kind::Program, &render, plan, dictionary, personal).await {
                Ok(page) => drawn = Some(page),
                Err(error) => eprintln!("[storefront-server] native page not drawn, Node draws it: {error}"),
            }
        }
        let natively = drawn.is_some();
        match natively {
            true => self.programs.last_drawn.drew(&LastDrawn::name(visit.headers), &render),
            false => self.programs.last_drawn.forget(&LastDrawn::name(visit.headers)),
        }
        if drawn.is_none() {
            match draw(&self.programs, Kind::Node, &render, plan, dictionary, personal).await {
                Ok(page) => drawn = Some(page),
                Err(error) => eprintln!("[storefront-server] the Node render host did not draw the page, it is served without the theme's markup: {error}"),
            }
        }
        if native {
            self.report.served(&site, natively);
        }
        let (markup, html) = drawn?;
        if compare {
            self.check(render, dictionary.cloned(), ready, markup, site, visit.path.to_string());
        }
        Some(html)
    }

    /// The document alone, with no theme's markup in it.
    async fn bare(&self, plan: &Value, dictionary: Option<&Dictionary>) -> Result<String, String> {
        let (render, host) = self.programs.document_host().await?;
        let html = host.document(plan, &Value::Null, dictionary, now()).await;
        if html.is_err() {
            self.programs.lost(&render, &host).await;
        }
        html
    }
}

impl Native {
    /// In compare mode, the native program's page for the same request is drawn after the visitor's answer and compared
    /// with the page Node drew, as the storefront checks it (`ProgramRenderCheck`); the console reads the counts.
    fn check(&self, mut render: Render, dictionary: Option<Dictionary>, ready: bool, served: Value, site: String, path: String) {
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
                    match host.page(&render.request, dictionary.as_ref(), now()).await {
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
async fn draw(programs: &Arc<Programs>, kind: Kind, render: &Render, plan: &Value, dictionary: Option<&Dictionary>, personal: bool) -> Result<(Value, String), String> {
    let host = programs.host(render, kind).await?;
    if personal {
        host.visited();
    }
    let now = now();
    let drawn = async {
        let markup = host.page(&render.request, dictionary, now).await?;
        let html = host.document(plan, &markup, dictionary, now).await?;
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

pub fn with_rules(mut response: Response<Body>, path: &str, rules: &HeaderRules) -> Response<Body> {
    for (name, value) in rules.for_path(path) {
        if let (Ok(name), Ok(value)) = (HeaderName::from_bytes(name.to_ascii_lowercase().as_bytes()), HeaderValue::from_str(&value)) {
            response.headers_mut().insert(name, value);
        }
    }
    response
}

fn not_found(visit: &Visit<'_>, rules: &HeaderRules) -> Response<Body> {
    with_rules(failure(StatusCode::NOT_FOUND), visit.path, rules)
}

/// The visitor's answer when the page cannot be made now: a 503 no cache may keep, asking to try again shortly. Why is
/// said in the log, not to the visitor.
fn unavailable(reason: &str, visit: &Visit<'_>, rules: &HeaderRules) -> Response<Body> {
    eprintln!("[storefront-server] {} answered 503: {reason}", visit.path);
    let mut response = with_rules(failure(StatusCode::SERVICE_UNAVAILABLE), visit.path, rules);
    response.headers_mut().insert(HeaderName::from_static("cache-control"), HeaderValue::from_static("no-store"));
    response.headers_mut().insert(HeaderName::from_static("retry-after"), HeaderValue::from_static("5"));
    if visit.head {
        *response.body_mut() = full(Bytes::new());
    }
    response
}

/// What a document is answered as.
#[derive(Clone, Copy)]
pub enum Format {
    Html,
    Markdown,
}

/// A document answer: the site's headers from the api (less what belongs to the plan's own JSON), the type and
/// encoding of this body, what the cache did, and the header rules over all of it. A HEAD request gets the same headers,
/// its length included, and no body.
#[allow(clippy::too_many_arguments)]
fn answer(status: StatusCode, body: Bytes, encoding: Encoding, format: Format, site_headers: &HeaderMap, cache: &'static str, visit: &Visit<'_>, rules: &HeaderRules) -> Response<Body> {
    let length = body.len();
    let mut response = headed(status, full(if visit.head { Bytes::new() } else { body }), encoding, format, site_headers, cache);
    response.headers_mut().insert(HeaderName::from_static("content-length"), HeaderValue::from(length));
    with_rules(response, visit.path, rules)
}

/// `body` with a document's own headers: `answer` without its length and the header rules.
pub fn headed(status: StatusCode, body: Body, encoding: Encoding, format: Format, site_headers: &HeaderMap, cache: &'static str) -> Response<Body> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let carried = response.headers_mut();
    for (name, value) in site_headers.iter() {
        if !PLAN_ONLY.contains(&name.as_str()) {
            carried.append(name.clone(), value.clone());
        }
    }
    let content_type = match format {
        Format::Html => "text/html; charset=utf-8",
        Format::Markdown => agent_markdown::CONTENT_TYPE,
    };
    carried.insert(HeaderName::from_static("content-type"), HeaderValue::from_static(content_type));
    // The same address answers HTML or Markdown by what the client accepts and which agent it is, so a cache must
    // tell them apart.
    carried.insert(HeaderName::from_static("vary"), HeaderValue::from_static("Accept, Accept-Encoding, User-Agent"));
    if let Some(value) = encoding.header_value() {
        carried.insert(HeaderName::from_static("content-encoding"), HeaderValue::from_static(value));
    }
    carried.insert(HeaderName::from_static("x-fc-document-cache"), HeaderValue::from_static(cache));
    response
}
