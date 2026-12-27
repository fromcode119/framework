//! The site as the api last described it, so its public pages still open while the api is away: it is restarting, or
//! fails. Every page is asked of the api first, a kept one too, for the key it is under; without an answer the visitor of
//! every site got a 503 for as long as the restart took, with the page lying ready here.
//!
//! A page is answered this way only as the site last was: under the revision and settings the api named last, with the
//! headers it gave then. It is the page anybody would get, a visitor with a session included. An address with a query is not looked
//! up, as only the api knows which of it matters, and a site that has since answered such a page with anything else (it
//! was closed, the page moved) is forgotten.

use crate::compression::Encoding;
use crate::document_cache::state_of;
use crate::last_drawn::LastDrawn;
use crate::native_page::Visit;
use hyper::header::HeaderMap;
use std::collections::HashMap;
use std::sync::Mutex;

/// How many names are remembered, as in `last_drawn`.
const NAMES: usize = 512;

#[derive(Clone)]
struct Site {
    /// The key's first part: the site's origin as the api has it.
    origin: String,
    state: String,
    headers: HeaderMap,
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
    let chosen = cookies.split(';').filter_map(|cookie| cookie.trim().split_once('=')).find(|(name, _)| name.ends_with("locale")).map(|(_, value)| value.to_string());
    chosen.into_iter().filter(|value| !value.is_empty() && !value.contains('|')).chain([String::new()]).collect()
}

fn encoded(encoding: Encoding) -> &'static str {
    encoding.header_value().unwrap_or("")
}

impl WithoutApi {
    /// The api gave this key, and these headers, for a public page.
    pub fn described(&self, visit: &Visit<'_>, key: &str, headers: &HeaderMap) {
        let Some((origin, _)) = key.split_once('|') else { return };
        let (name, mut headers) = (asked(visit), headers.clone());
        // A cookie is one visitor's.
        headers.remove("set-cookie");
        let mut sites = self.sites.lock().unwrap();
        if sites.len() >= NAMES && !sites.contains_key(&name) {
            sites.clear();
        }
        sites.insert(name, Site { origin: origin.into(), state: state_of(key).into(), headers });
    }

    /// The keys this page would be under if the site is as it last was, the best first, and the headers it leaves with.
    pub fn keys(&self, visit: &Visit<'_>, encoding: Encoding) -> Option<(Vec<String>, HeaderMap)> {
        if visit.fresh || visit.path_and_query.contains('?') {
            return None;
        }
        let Site { origin, state, headers } = self.sites.lock().unwrap().get(&asked(visit))?.clone();
        Some((languages(visit).iter().map(|language| format!("{origin}|{}||{language}|{}|{state}", visit.path, encoded(encoding))).collect(), headers))
    }

    pub fn forget(&self, visit: &Visit<'_>) {
        self.sites.lock().unwrap().remove(&asked(visit));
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
        assert!(sites.keys(&visit("/a", &plain), Encoding::Brotli).is_none(), "the api never described this site");
        sites.described(&visit("/", &plain), "https://shop.x|/|||br|r1|f1", &headers(&[("content-security-policy", "x"), ("set-cookie", "a=b")]));
        sites.described(&visit("/", &plain), "https://shop.x|/|||gzip|r2|f2", &headers(&[("content-security-policy", "y"), ("set-cookie", "a=b")]));
        let (keys, sent) = sites.keys(&visit("/a", &plain), Encoding::Brotli).unwrap();
        assert_eq!(keys, ["https://shop.x|/a|||br|r2|f2"]);
        assert_eq!((sent.len(), sent["content-security-policy"].to_str().unwrap()), (1, "y"));
        let chose = headers(&[("host", "shop.x"), ("x-forwarded-proto", "https"), ("cookie", "_ga=1; fc_locale=de; session=s")]);
        assert_eq!(sites.keys(&visit("/a", &chose), Encoding::Identity).unwrap().0, ["https://shop.x|/a||de||r2|f2", "https://shop.x|/a||||r2|f2"]);
        assert!(sites.keys(&visit("/a?page=2", &plain), Encoding::Brotli).is_none());
        for other in [headers(&[("host", "other.x"), ("x-forwarded-proto", "https")]), headers(&[("host", "shop.x"), ("x-forwarded-proto", "http")])] {
            assert!(sites.keys(&visit("/a", &other), Encoding::Brotli).is_none());
        }
        sites.forget(&visit("/a", &plain));
        assert!(sites.keys(&visit("/a", &plain), Encoding::Brotli).is_none());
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
        assert_eq!(ask("/", plain.clone()).await.0, 503, "closed");
        says.store(2, Ordering::SeqCst);
        assert_eq!(ask("/", plain).await, (503, None, false), "a closed site does not open because the api went away");
    }
}
