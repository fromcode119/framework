//! The site as the api last described it, so its public pages still open while the api is away: it is restarting, or
//! fails. Every page is asked of the api first, a kept one too, for the key it is under; without an answer the visitor of
//! every site got a 503 for as long as the restart took, with the page lying ready here.
//!
//! A page is answered this way only as it last was: under the revision and settings the api named last for its site, with
//! the headers the api gave for that very page then, and no longer than `KEPT_FOR` after the api last spoke of the site.
//! It is the page anybody would get, a visitor with a session included. An address with a query is not looked up, as only
//! the api knows which of it matters. A site the api has since answered as closed is forgotten under all its names.

use crate::compression::Encoding;
use crate::document_cache::state_of;
use crate::last_drawn::LastDrawn;
use crate::native_page::Visit;
use hyper::header::HeaderMap;
use hyper::StatusCode;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// How many names are remembered, as in `last_drawn`, and how many pages of each.
const NAMES: usize = 512;
const PAGES: usize = 512;
/// How long after its last word the api is taken to be only away. A site people open is asked about every minute.
const KEPT_FOR: Duration = Duration::from_secs(15 * 60);
/// `CookieConstants.LOCALE`.
const LOCALE_COOKIE: &str = "fc_locale";

struct Site {
    /// The key's first part: the site's origin as the api has it.
    origin: String,
    state: String,
    said: Instant,
    /// The headers each page leaves with, by its path: a page's policy is its own. Equal ones are held once.
    pages: HashMap<String, Arc<HeaderMap>>,
}

#[derive(Default)]
pub struct WithoutApi {
    sites: Mutex<HashMap<String, Site>>,
}

/// The name a request asks under, over the scheme it came by: each has an origin, and a key, of its own.
fn asked(visit: &Visit<'_>) -> String {
    let scheme = visit.headers.get("x-forwarded-proto").and_then(|v| v.to_str().ok()).unwrap_or("");
    format!("{scheme}|{}", LastDrawn::name(visit.headers))
}

/// The languages a page may be kept in for this visitor: the one they chose, then the site's own.
fn languages(visit: &Visit<'_>) -> Vec<String> {
    let cookies = visit.headers.get("cookie").and_then(|v| v.to_str().ok()).unwrap_or("");
    let chosen = cookies.split(';').filter_map(|cookie| cookie.trim().split_once('=')).find(|(name, _)| *name == LOCALE_COOKIE).map(|(_, value)| value.to_string());
    chosen.into_iter().filter(|value| !value.is_empty() && !value.contains('|')).chain([String::new()]).collect()
}

fn encoded(encoding: Encoding) -> &'static str {
    encoding.header_value().unwrap_or("")
}

impl WithoutApi {
    /// The api gave this key, and these headers, for a public page.
    pub fn described(&self, visit: &Visit<'_>, key: &str, headers: &HeaderMap) {
        let Some((origin, _)) = key.split_once('|') else { return };
        let (name, state) = (asked(visit), state_of(key));
        let mut sites = self.sites.lock().unwrap();
        // The site has changed, under its other names too: what it was is no longer known to be so.
        if sites.get(&name).is_some_and(|site| site.state != state) {
            Self::forget(&mut sites, &name);
        }
        if sites.len() >= NAMES && !sites.contains_key(&name) {
            sites.clear();
        }
        let site = sites.entry(name).or_insert_with(|| Site { origin: origin.into(), state: state.into(), said: Instant::now(), pages: HashMap::new() });
        if site.origin != origin || site.pages.len() >= PAGES {
            site.origin = origin.into();
            site.pages.clear();
        }
        site.said = Instant::now();
        let mut headers = headers.clone();
        // A cookie is one visitor's.
        headers.remove("set-cookie");
        if site.pages.get(visit.path).is_some_and(|kept| **kept == headers) {
            return;
        }
        let headers = site.pages.values().find(|kept| ***kept == headers).cloned().unwrap_or_else(|| Arc::new(headers));
        site.pages.insert(visit.path.into(), headers);
    }

    /// The keys this page would be under if the site is as it last was, the best first, and the headers it leaves with.
    pub fn keys(&self, visit: &Visit<'_>, encoding: Encoding) -> Option<(Vec<String>, Arc<HeaderMap>)> {
        if visit.fresh || visit.path_and_query.contains('?') {
            return None;
        }
        let sites = self.sites.lock().unwrap();
        let site = sites.get(&asked(visit)).filter(|site| site.said.elapsed() < KEPT_FOR)?;
        let headers = site.pages.get(visit.path)?.clone();
        let (origin, state) = (&site.origin, &site.state);
        Some((languages(visit).iter().map(|language| format!("{origin}|{}||{language}|{}|{state}", visit.path, encoded(encoding))).collect(), headers))
    }

    /// The api answered this address with something other than a page.
    pub fn no_page(&self, visit: &Visit<'_>, status: StatusCode) {
        let name = asked(visit);
        let mut sites = self.sites.lock().unwrap();
        let closed = status.is_server_error() || status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN;
        if !closed {
            // This page moved or is gone, or it never was one.
            if let Some(site) = sites.get_mut(&name) {
                site.pages.remove(visit.path);
            }
            return;
        }
        Self::forget(&mut sites, &name);
    }

    /// The api will not speak of this site at all: it is closed, or there is none under this name.
    pub fn refused(&self, visit: &Visit<'_>) {
        Self::forget(&mut self.sites.lock().unwrap(), &asked(visit));
    }

    /// The site under this name and every other: they share its state.
    fn forget(sites: &mut HashMap<String, Site>, name: &str) {
        if let Some(gone) = sites.remove(name) {
            sites.retain(|_, site| site.state != gone.state);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(of: &[(&'static str, &str)]) -> HeaderMap {
        of.iter().map(|(name, value)| (hyper::header::HeaderName::from_static(name), value.parse().unwrap())).collect()
    }

    fn visit<'a>(path_and_query: &'a str, headers: &'a HeaderMap) -> Visit<'a> {
        Visit { path_and_query, path: path_and_query.split('?').next().unwrap(), headers, peer: None, head: false, fresh: false, refresh: false }
    }

    #[test]
    fn a_page_is_looked_up_as_its_site_last_was() {
        let sites = WithoutApi::default();
        let plain = headers(&[("host", "shop.x"), ("x-forwarded-proto", "https")]);
        let policy = |of: &str| headers(&[("content-security-policy", of), ("set-cookie", "a=b")]);
        assert!(sites.keys(&visit("/a", &plain), Encoding::Brotli).is_none(), "the api never described this site");
        sites.described(&visit("/", &plain), "https://shop.x|/|||br|r1|f1", &policy("x"));
        sites.described(&visit("/a", &plain), "https://shop.x|/a|||gzip|r2|f2", &policy("y"));
        // An address of no route has no policy: it is not the other pages'.
        sites.described(&visit("/odd.x", &plain), "https://shop.x|/odd.x|||br|r2|f2", &HeaderMap::new());
        assert!(sites.keys(&visit("/", &plain), Encoding::Brotli).is_none(), "not asked since the site changed");
        let (keys, sent) = sites.keys(&visit("/a", &plain), Encoding::Brotli).unwrap();
        assert_eq!(keys, ["https://shop.x|/a|||br|r2|f2"]);
        assert_eq!((sent.len(), sent["content-security-policy"].to_str().unwrap()), (1, "y"));
        let chose = headers(&[("host", "shop.x"), ("x-forwarded-proto", "https"), ("cookie", "_ga=1; my_locale=fr; fc_locale=de; session=s")]);
        assert_eq!(sites.keys(&visit("/a", &chose), Encoding::Identity).unwrap().0, ["https://shop.x|/a||de||r2|f2", "https://shop.x|/a||||r2|f2"]);
        assert!(sites.keys(&visit("/a?page=2", &plain), Encoding::Brotli).is_none());
        for other in [headers(&[("host", "other.x"), ("x-forwarded-proto", "https")]), headers(&[("host", "shop.x"), ("x-forwarded-proto", "http")])] {
            assert!(sites.keys(&visit("/a", &other), Encoding::Brotli).is_none());
        }
    }

    #[test]
    fn a_page_that_moved_is_forgotten_alone_and_a_closed_site_under_all_its_names() {
        let sites = WithoutApi::default();
        let (shop, www, other) = (headers(&[("host", "shop.x")]), headers(&[("host", "www.shop.x")]), headers(&[("host", "other.x")]));
        for (by, state) in [(&shop, "r1|f1"), (&www, "r1|f1"), (&other, "r7|f7")] {
            for path in ["/", "/a"] {
                sites.described(&visit(path, by), &format!("https://s.x|{path}|||br|{state}"), &HeaderMap::new());
            }
        }
        let known = |path: &str, by: &HeaderMap| sites.keys(&visit(path, by), Encoding::Brotli).is_some();
        sites.no_page(&visit("/a", &shop), StatusCode::TEMPORARY_REDIRECT);
        assert!(!known("/a", &shop) && known("/", &shop) && known("/a", &www));
        sites.no_page(&visit("/never/kept?x=1", &shop), StatusCode::SERVICE_UNAVAILABLE);
        assert!(!known("/", &shop) && !known("/", &www) && known("/", &other));
        sites.refused(&visit("/", &other));
        assert!(!known("/", &other));
    }

    #[test]
    fn a_site_that_changed_and_then_closed_is_not_answered_for_under_its_other_name() {
        let sites = WithoutApi::default();
        let (shop, www) = (headers(&[("host", "shop.x")]), headers(&[("host", "www.shop.x")]));
        for by in [&shop, &www] {
            sites.described(&visit("/", by), "https://s.x|/|||br|r1|f1", &HeaderMap::new());
        }
        // Closing it moves its state first; only then does the api say that it is closed.
        sites.described(&visit("/", &shop), "https://s.x|/|||br|r2|f2", &HeaderMap::new());
        sites.no_page(&visit("/", &shop), StatusCode::SERVICE_UNAVAILABLE);
        for by in [&shop, &www] {
            assert!(sites.keys(&visit("/", by), Encoding::Brotli).is_none());
        }
    }

    #[test]
    fn a_site_the_api_has_not_spoken_of_for_long_is_not_answered_for() {
        let sites = WithoutApi::default();
        let plain = headers(&[("host", "shop.x")]);
        sites.described(&visit("/", &plain), "https://shop.x|/|||br|r1|f1", &HeaderMap::new());
        let Some(long_ago) = Instant::now().checked_sub(KEPT_FOR) else { return };
        sites.sites.lock().unwrap().values_mut().for_each(|site| site.said = long_ago);
        assert!(sites.keys(&visit("/", &plain), Encoding::Brotli).is_none());
    }

    /// An api that answers a key, the holding page, or nothing at all, as `says` stands.
    async fn api(says: std::sync::Arc<std::sync::atomic::AtomicU8>) -> String {
        use hyper::{server::conn::http1, service::service_fn, Response};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move {
            loop {
                let (stream, _) = listener.accept().await.unwrap();
                let says = says.clone();
                tokio::spawn(async move {
                    let service = service_fn(move |_| {
                        let says = says.load(std::sync::atomic::Ordering::SeqCst);
                        async move {
                            let (mark, body) = match says {
                                0 => ("key", r#"{"cacheKey":"https://shop.x|/||||r1|f1","headers":{"content-security-policy":"x"}}"#.to_string()),
                                1 => ("answer", r#"{"answer":{"status":503,"headers":{},"body":"closed","ownHeadersWin":false}}"#.to_string()),
                                3 => return Ok(Response::builder().status(404).body(http_body_util::Full::new(bytes::Bytes::new())).unwrap()),
                                _ => return Err(std::io::Error::other("gone")),
                            };
                            Ok(Response::builder().status(200).header("x-fc-document-plan", mark).body(http_body_util::Full::new(bytes::Bytes::from(body))).unwrap())
                        }
                    });
                    let _ = http1::Builder::new().serve_connection(hyper_util::rt::TokioIo::new(stream), service).await;
                });
            }
        });
        format!("http://{address}/plan")
    }

    #[tokio::test]
    async fn a_kept_public_page_opens_while_the_api_is_away_and_not_once_its_site_was_closed() {
        use crate::document_cache::{DocumentCache, Stored};
        use std::sync::atomic::{AtomicU8, Ordering};
        use std::sync::Arc;
        let says = Arc::new(AtomicU8::new(2));
        let (spawner, _other) = std::os::unix::net::UnixStream::pair().unwrap();
        let nowhere = std::path::PathBuf::from("/nonexistent");
        let native = Arc::new(crate::native_page::Native {
            api: crate::api_plan::ApiPlans::new(&api(says.clone()).await, &serde_json::Map::new()).unwrap(),
            programs: Arc::new(crate::program_host::Programs::new(Arc::new(crate::service::Client::new(spawner).unwrap()), nowhere.clone(), nowhere.clone(), nowhere.clone(), None, None)),
            cache: DocumentCache::default(),
            openings: Default::default(),
            ready: Default::default(),
            without_api: Default::default(),
            missing: Default::default(),
            assets: crate::document_assets::DocumentAssets::none(),
            report: Default::default(),
        });
        native.cache.put("https://shop.x|/||||r1|f1", Stored { status: hyper::StatusCode::OK, encoding: Encoding::Identity, body: "the page".into(), markdown: false });
        let (rules, files) = (crate::rules::HeaderRules::default(), crate::static_files::StaticFiles::new(&nowhere));
        let plain = headers(&[("host", "shop.x"), ("x-forwarded-proto", "https")]);
        let member = headers(&[("host", "shop.x"), ("x-forwarded-proto", "https"), ("cookie", "session=s")]);
        let ask = |path: &'static str, by: HeaderMap| {
            let (native, rules, files) = (&native, &rules, &files);
            async move {
                let answer = native.page(&visit(path, &by), rules, files).await;
                (answer.status().as_u16(), answer.headers().get("x-fc-document-cache").map(|v| v.to_str().unwrap().to_string()), answer.headers().get("content-security-policy").is_some())
            }
        };
        assert_eq!(ask("/", plain.clone()).await.0, 503, "a site the api never described");
        says.store(0, Ordering::SeqCst);
        assert_eq!(ask("/", plain.clone()).await, (200, Some("hit".into()), true));
        says.store(2, Ordering::SeqCst);
        assert_eq!(ask("/", plain.clone()).await, (200, Some("stale".into()), true));
        assert_eq!(ask("/", member).await, (200, Some("stale".into()), true));
        assert_eq!(ask("/other", plain.clone()).await.0, 503, "a page not kept");
        assert_eq!(ask("/?page=2", plain.clone()).await.0, 503);
        says.store(1, Ordering::SeqCst);
        assert_eq!(ask("/other", plain.clone()).await.0, 503, "closed, learnt at another address");
        says.store(2, Ordering::SeqCst);
        assert_eq!(ask("/", plain.clone()).await, (503, None, false), "a closed site does not open because the api went away");
        says.store(0, Ordering::SeqCst);
        assert_eq!(ask("/", plain.clone()).await.0, 200);
        says.store(3, Ordering::SeqCst);
        assert_eq!(ask("/", plain.clone()).await.0, 503, "the api is there and knows no such site");
        says.store(2, Ordering::SeqCst);
        assert_eq!(ask("/", plain).await.0, 503);
    }
}
