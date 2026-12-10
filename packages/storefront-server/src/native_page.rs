//! A page drawn by the native front itself: the backend's plan for it, the theme's markup from the generation's
//! program guest, the document around it from the same program, compressed as `DocumentCompression` compresses it.
//!
//! Anything this cannot do for certain is not done: it returns `None` and the visitor's request goes to the backend,
//! which answers as it always has. That covers a redirect or any answer of the backend's own, a site with no theme, a
//! generation with no translated program or with parts the renderer cannot run, a site not set to the native renderer,
//! and any failure of the program guest.

use crate::api_plan::ApiPlans;
use crate::compression::{self, Encoding};
use crate::document_assets::DocumentAssets;
use crate::document_cache::{DocumentCache, Stored};
use crate::plan::{document_status, PlanClient, Planned, Program};
use crate::program_host::Programs;
use crate::{full, Body};
use hyper::header::{HeaderMap, HeaderName, HeaderValue};
use bytes::Bytes;
use hyper::{Response, StatusCode};
use std::net::IpAddr;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

/// What the plan answer carries that is not the document's: the plan's own type, length and cache rule.
const PLAN_ONLY: [&str; 5] = ["x-fc-document-plan", "content-type", "content-length", "cache-control", "content-encoding"];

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
}

pub struct Native {
    /// Asked first when the launcher named it; the backend (`plan`) plans what it declines or fails to answer.
    pub api: Option<ApiPlans>,
    pub plan: PlanClient,
    pub programs: Arc<Programs>,
    pub cache: DocumentCache,
    /// This build's document assets, laid over every plan; without them only a plan that carries its own is drawn.
    pub assets: Option<DocumentAssets>,
}

impl Native {
    /// `peer` is the address this request came from, appended to the proxy chain the api resolves the visitor from.
    pub async fn page(&self, path_and_query: &str, visitor: &HeaderMap, peer: Option<IpAddr>) -> Option<Response<Body>> {
        // Negotiated once, here. A header that is not text is no header: identity.
        let accept = visitor.get("accept-encoding").and_then(|v| v.to_str().ok()).unwrap_or("");
        let encoding = Encoding::negotiate(accept);
        // What is said about this request first, which is cheap: whether a cache may serve it and the site's security
        // headers. The api is asked first; what it declines or cannot answer, the backend is asked, and anything else
        // the backend answers is the backend's to give.
        let api = match &self.api {
            Some(api) => api_answer(api.cache_key(path_and_query, visitor, peer, encoding).await).map(|keyed| (api, keyed)),
            None => None,
        };
        let (key, site_headers) = match &api {
            Some((_, keyed)) => keyed.clone(),
            None => match self.plan.cache_key(path_and_query, visitor, encoding).await {
                Ok(Some(keyed)) => keyed,
                Ok(None) => return None,
                Err(error) => {
                    eprintln!("[storefront-server] native page skipped: {error}");
                    return None;
                }
            },
        };
        if let Some(stored) = key.as_deref().and_then(|key| self.cache.get(key, encoding)) {
            return answer(stored.status, stored.body, stored.encoding, &site_headers, "hit");
        }
        let from_api = match &api {
            Some((api, _)) => api_answer(api.fetch(path_and_query, visitor, peer, encoding).await),
            None => None,
        };
        let planned = match from_api {
            Some(planned) => planned,
            None => match self.plan.fetch(path_and_query, visitor, encoding).await {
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
        let render = render?;
        if render.renderer != "native" || self.programs.program(&render) == Program::Problems {
            return None;
        }
        let host = match self.programs.host(&render).await {
            Ok(host) => host,
            Err(error) => {
                eprintln!("[storefront-server] native page skipped: {error}");
                return None;
            }
        };
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
        let html = async {
            let markup = host.page(&render.request, now).await?;
            host.document(&plan, &markup, now).await
        }
        .await;
        let html = match html {
            Ok(html) => html,
            Err(error) => {
                eprintln!("[storefront-server] native page skipped: {error}");
                self.programs.lost(&render, &host).await;
                return None;
            }
        };
        let body = Bytes::from(compression::encode(html.as_bytes(), encoding));
        let status = document_status(&plan);
        // Kept only for what the backend's own cache would keep: a key, and no cookie set on the way.
        let cacheable = key.is_some() && !headers.contains_key("set-cookie");
        if let (true, Some(key)) = (cacheable, key.as_deref()) {
            self.cache.put(key, Stored { status, encoding, body: body.clone() });
        }
        answer(status, body, encoding, &headers, if cacheable { "miss" } else { "bypass" })
    }
}

/// The api's answer if it gave one; None (the backend is asked) when it declined or failed, the failure said in the log.
fn api_answer<T>(answer: Result<Option<T>, String>) -> Option<T> {
    match answer {
        Ok(answer) => answer,
        Err(error) => {
            eprintln!("[storefront-server] the api did not plan this page, the backend does: {error}");
            None
        }
    }
}

/// A document answer: the site's headers from the backend (less what belongs to the plan's own JSON), the type and
/// encoding of this body, and what the cache did, as the backend labels it.
fn answer(status: StatusCode, body: Bytes, encoding: Encoding, site_headers: &HeaderMap, cache: &'static str) -> Option<Response<Body>> {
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
    response.body(full(body)).ok()
}
