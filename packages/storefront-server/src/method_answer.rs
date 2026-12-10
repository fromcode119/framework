//! What a method that does not read a page is told, as the Next server answers it: a page is drawn for it all the same
//! except for OPTIONS (400, no body) and TRACE; an address the storefront answers from a route of its own (robots, a
//! sitemap, an icon, a plugin's file) takes only reads; and a file under `public/` takes only reads too (where Next
//! answers 500, this says 405).

use crate::{full, Body};
use bytes::Bytes;
use hyper::{Method, Response, StatusCode};

/// The methods a route of the storefront's own takes (Next's `allow`).
const ROUTE_METHODS: &str = "GET, HEAD, OPTIONS";

/// Whether a path may be a page: not under `/api`, `/internal` or `/fc-` (the storefront's own routes) and its last
/// segment names no file (no dot). The api decides the rest.
pub fn is_page_path(path: &str) -> bool {
    let last = path.rsplit('/').next().unwrap_or("");
    let under = |prefix: &str| path == prefix || path.starts_with(&format!("{prefix}/"));
    !last.contains('.') && !under("/api") && !under("/internal") && !path.starts_with("/fc-")
}

fn empty(status: StatusCode) -> Response<Body> {
    let mut response = Response::new(full(Bytes::new()));
    *response.status_mut() = status;
    response
}

pub fn not_allowed(allow: &'static str) -> Response<Body> {
    let mut response = empty(StatusCode::METHOD_NOT_ALLOWED);
    response.headers_mut().insert(hyper::header::ALLOW, hyper::header::HeaderValue::from_static(allow));
    response
}

/// The answer a page path gives `method` without drawing anything; None when the page is drawn for it.
pub fn for_page(method: &Method) -> Option<Response<Body>> {
    if method == Method::OPTIONS {
        Some(empty(StatusCode::BAD_REQUEST))
    } else if method == Method::TRACE || method == Method::CONNECT {
        Some(not_allowed("GET, HEAD"))
    } else {
        None
    }
}

/// What a route of the storefront's own answers a method that does not read it.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn for_route(method: &Method) -> Response<Body> {
    if method == Method::OPTIONS {
        let mut response = empty(StatusCode::NO_CONTENT);
        response.headers_mut().insert(hyper::header::ALLOW, hyper::header::HeaderValue::from_static(ROUTE_METHODS));
        response
    } else if [Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::TRACE].contains(method) {
        empty(StatusCode::METHOD_NOT_ALLOWED)
    } else {
        empty(StatusCode::BAD_REQUEST)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_path_that_may_be_a_page_is_one() {
        for page in ["/", "/shop", "/shop/a-b", "/bg/about", "/apix"] {
            assert!(is_page_path(page), "{page}");
        }
        for other in ["/robots.txt", "/a/b.css", "/api", "/api/v1/x", "/internal/restart", "/fc-runtime/x", "/fc-document/a"] {
            assert!(!is_page_path(other), "{other}");
        }
    }

    #[test]
    fn a_page_refuses_options_and_trace_and_is_drawn_for_every_other_method() {
        assert_eq!(for_page(&Method::OPTIONS).unwrap().status(), 400);
        assert_eq!(for_page(&Method::TRACE).unwrap().status(), 405);
        for drawn in [Method::GET, Method::HEAD, Method::POST, Method::PUT, Method::PATCH, Method::DELETE] {
            assert!(for_page(&drawn).is_none(), "{drawn}");
        }
    }

    #[test]
    fn a_route_of_its_own_takes_only_reads() {
        let options = for_route(&Method::OPTIONS);
        assert_eq!((options.status().as_u16(), options.headers()["allow"].to_str().unwrap()), (204, ROUTE_METHODS));
        for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::TRACE] {
            assert_eq!(for_route(&method).status(), 405, "{method}");
        }
        assert_eq!(for_route(&Method::from_bytes(b"PROPFIND").unwrap()).status(), 400);
        assert_eq!(not_allowed("GET, HEAD").headers()["allow"], "GET, HEAD");
    }
}
