//! The list of the pages people open most (`ready_pages`), left with the api and read back when this server starts. An
//! update replaces this server's container, and the list with it: each page's first visitor after that waited for the
//! page to be made. They are drawn before the first visitor is taken, for as long as `BUDGET` lasts; what is left is
//! drawn right after, as any changed site's pages are.
//!
//! A page asked with a query is not left: its address may hold what one visitor typed.

use crate::native_page::Native;
use crate::ready_pages::Saved;
use crate::warm;
use hyper::header::{HeaderName, HeaderValue};
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// How often the list is left with the api, when it changed.
pub const EVERY: Duration = Duration::from_secs(60);
/// How long pages are drawn before visitors are taken. With the sites' own warm-up (`warm::BUDGET`) it stays inside the
/// 240 s a rolling deploy waits for the new storefront to answer.
const BUDGET: Duration = Duration::from_secs(45);
const TIMEOUT: Duration = Duration::from_secs(5);

pub struct OpenPages {
    url: String,
    headers: Vec<(HeaderName, HeaderValue)>,
}

impl OpenPages {
    pub fn new(url: String, headers: Vec<(HeaderName, HeaderValue)>) -> OpenPages {
        OpenPages { url, headers }
    }

    /// The list this server's predecessor left, its pages drawn. Without one, pages are made when a visitor asks.
    pub async fn restore(&self, native: &Arc<Native>) {
        let answer = warm::get(&self.url, &self.headers, TIMEOUT).await.and_then(|(status, body)| warm::json_of(status, &body));
        let saved = match answer {
            Ok(answer) => read(&answer),
            Err(error) => {
                eprintln!("[storefront-server] the pages people open could not be read ({error}); each is made when a visitor asks");
                return;
            }
        };
        let started = Instant::now();
        let known = native.ready.restore(saved);
        let drawn = native.draw_known(started + BUDGET).await;
        println!("[storefront-server] {drawn} of {known} open pages made ready in {} ms", started.elapsed().as_millis());
    }

    /// Leaves the list when it is another than `left`: the list the api has now.
    pub async fn leave(&self, native: &Native, left: Vec<Saved>) -> Vec<Saved> {
        let pages = native.ready.saved();
        if pages.is_empty() || pages == left {
            return left;
        }
        match warm::post(&self.url, &self.headers, &json!({ "pages": pages }), TIMEOUT).await {
            Ok((status, _)) if status.is_success() => pages,
            // Tried again the next time.
            _ => left,
        }
    }
}

/// What of the answer reads as a page; anything else is left out.
fn read(answer: &Value) -> Vec<Saved> {
    answer.get("pages").and_then(Value::as_array).into_iter().flatten().filter_map(|page| serde_json::from_value(page.clone()).ok()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_no_page_is_left_out() {
        let page = json!({ "site": "shop.x", "path": "/a", "visits": 2, "seen": 5, "headers": { "accept": "text/html" } });
        let pages = read(&json!({ "pages": [page, { "site": "shop.x" }, "x", null] }));
        assert_eq!((pages.len(), pages[0].path.as_str()), (1, "/a"));
        assert!(read(&json!({ "pages": "x" })).is_empty() && read(&json!({})).is_empty());
    }
}
