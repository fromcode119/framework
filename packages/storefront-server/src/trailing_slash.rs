use bytes::Bytes;
use hyper::{Response, StatusCode};

use crate::{full, Body};

/// Next sends `/shop/` to `/shop` with a 308 before any route, file or rule runs, and the storefront never asks it to
/// do otherwise. The body is the target and `refresh` repeats it, as Next writes both; the query string travels with
/// it, and none of the site's header rules apply because Next never reaches them for this answer.
pub fn redirect(path: &str, query: Option<&str>) -> Option<Response<Body>> {
    if path.len() < 2 || !path.ends_with('/') {
        return None;
    }
    let mut target = path.trim_end_matches('/').to_string();
    if let Some(query) = query {
        target.push('?');
        target.push_str(query);
    }
    Response::builder()
        .status(StatusCode::PERMANENT_REDIRECT)
        .header("location", &target)
        .header("refresh", format!("0;url={target}"))
        .body(full(Bytes::from(target)))
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_trailing_slash_goes_to_the_path_without_it_and_keeps_the_query() {
        let answer = redirect("/shop/test//", Some("a=1&b=%20")).unwrap();
        assert_eq!(answer.status(), 308);
        assert_eq!(answer.headers()["location"], "/shop/test?a=1&b=%20");
        assert_eq!(answer.headers()["refresh"], "0;url=/shop/test?a=1&b=%20");
        assert!(answer.headers().get("content-type").is_none());
    }

    #[test]
    fn the_root_and_a_slashless_path_are_left_alone() {
        assert!(redirect("/", None).is_none());
        assert!(redirect("/shop", Some("a=/")).is_none());
    }
}
