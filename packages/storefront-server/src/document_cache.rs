//! Documents the native front has drawn, kept for the visitors the api says may be served from a cache, under the key
//! the api gives (`StorefrontDocumentCache.key`: site revision and payload fingerprint, origin, path, query, locale
//! and encoding, so a changed site starts new keys by itself). A page is kept once: under a new key it takes the place
//! of its old copy, which nobody can ask for again. Bounded by bytes, least recently used out first. Only the compressed body and its status are kept: the headers an answer leaves with are the site's
//! current ones, fetched with the key, so a cached page never keeps headers the site has since changed.

use crate::agent_markdown;
use crate::compression::Encoding;
use bytes::Bytes;
use hyper::StatusCode;
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

/// Room for the pages kept ready (`ready_pages`) of every site beside the ones opened now and then.
const MAX_BYTES: usize = 48 * 1024 * 1024;
/// The largest document worth keeping.
const MAX_DOCUMENT: usize = 1536 * 1024;

#[derive(Clone)]
pub struct Stored {
    pub status: StatusCode,
    /// How `body` is encoded; it is served only to a request that negotiated exactly this, and says so itself.
    pub encoding: Encoding,
    pub body: Bytes,
    /// The body is the page as Markdown (`agent_markdown`), not its HTML. A request that asks for Markdown is kept
    /// under a key of its own, and that key holds the HTML when the site does not offer Markdown.
    pub markdown: bool,
}

#[derive(Default)]
struct Inner {
    entries: HashMap<String, Stored>,
    /// The key each page is kept under.
    pages: HashMap<String, String>,
    /// Least recently used first.
    order: VecDeque<String>,
    bytes: usize,
}

impl Inner {
    fn remove(&mut self, key: &str) {
        if let Some(removed) = self.entries.remove(key) {
            self.bytes -= removed.body.len();
            self.order.retain(|k| k != key);
            self.pages.remove(&page_of(key));
        }
    }
}

/// The page a key is of: the key without the site's revision and fingerprint, its last two parts.
fn page_of(key: &str) -> String {
    let (html, markdown) = match key.strip_suffix(agent_markdown::CONTENT_TYPE).and_then(|k| k.strip_suffix('|')) {
        Some(html) => (html, agent_markdown::CONTENT_TYPE),
        None => (key, ""),
    };
    let page = html.rsplitn(3, '|').nth(2).unwrap_or(html);
    format!("{page}|{markdown}")
}

/// The site's content revision in a key: the last part but one.
fn revision_of(key: &str) -> Option<&str> {
    let html = key.strip_suffix(agent_markdown::CONTENT_TYPE).and_then(|k| k.strip_suffix('|')).unwrap_or(key);
    html.rsplitn(3, '|').nth(1)
}

#[derive(Default)]
pub struct DocumentCache {
    inner: Mutex<Inner>,
}

impl DocumentCache {
    pub fn get(&self, key: &str, encoding: Encoding) -> Option<Stored> {
        let mut inner = self.inner.lock().unwrap();
        let stored = inner.entries.get(key).filter(|stored| stored.encoding == encoding)?.clone();
        inner.order.retain(|k| k != key);
        inner.order.push_back(key.to_string());
        Some(stored)
    }

    /// The page of this key as it was last drawn, when only what draws it has changed since: a copy from before a change of
    /// the site's content could show what is no longer there.
    pub fn last(&self, key: &str, encoding: Encoding) -> Option<Stored> {
        let inner = self.inner.lock().unwrap();
        inner.pages.get(&page_of(key)).filter(|last| revision_of(last) == revision_of(key)).and_then(|key| inner.entries.get(key)).filter(|stored| stored.encoding == encoding).cloned()
    }

    /// Whether a page is still kept under this key. Asking is no use of it.
    pub fn holds(&self, key: &str) -> bool {
        self.inner.lock().unwrap().entries.contains_key(key)
    }

    /// Kept only if it is a plain 200 or 404 and small enough to be worth a share of the bound.
    pub fn put(&self, key: &str, stored: Stored) {
        if (stored.status != StatusCode::OK && stored.status != StatusCode::NOT_FOUND) || stored.body.len() > MAX_DOCUMENT {
            return;
        }
        let mut inner = self.inner.lock().unwrap();
        let page = page_of(key);
        if let Some(previous) = inner.pages.get(&page).cloned() {
            inner.remove(&previous);
        }
        inner.pages.insert(page, key.to_string());
        inner.bytes += stored.body.len();
        inner.entries.insert(key.to_string(), stored);
        inner.order.push_back(key.to_string());
        while inner.bytes > MAX_BYTES {
            let Some(oldest) = inner.order.front().cloned() else { break };
            inner.remove(&oldest);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc(status: StatusCode, size: usize) -> Stored {
        Stored { status, encoding: Encoding::Identity, body: Bytes::from(vec![b'x'; size]), markdown: false }
    }

    #[test]
    fn keeps_only_plain_documents_and_drops_the_least_recently_used_past_the_bound() {
        let cache = DocumentCache::default();
        cache.put("redirect", doc(StatusCode::FOUND, 10));
        assert!(cache.get("redirect", Encoding::Identity).is_none(), "a redirect is rendered every time");
        cache.put("huge", doc(StatusCode::OK, MAX_DOCUMENT + 1));
        assert!(cache.get("huge", Encoding::Identity).is_none(), "one document may not take a large share of the bound");
        let full = MAX_BYTES / MAX_DOCUMENT;
        let size = MAX_DOCUMENT;
        for i in 0..full {
            cache.put(&format!("k{i}"), doc(StatusCode::OK, size));
        }
        assert!(cache.get("k0", Encoding::Identity).is_some(), "exactly full: nothing out yet");
        cache.put("last", doc(StatusCode::NOT_FOUND, size));
        assert!(cache.get("k1", Encoding::Identity).is_none(), "k0 was read last, so k1 is the oldest and goes");
        assert!(cache.get("k0", Encoding::Identity).is_some() && cache.get("last", Encoding::Identity).is_some());
        cache.put("k0", doc(StatusCode::OK, 5));
        assert_eq!(cache.get("k0", Encoding::Identity).unwrap().body.len(), 5, "a key written again is replaced");
    }

    #[test]
    fn a_page_under_a_new_key_takes_the_place_of_its_old_copy() {
        let cache = DocumentCache::default();
        let key = |page: &str, revision: &str| format!("https://shop.x|{page}||bg|br|{revision}|f1");
        let markdown = format!("{}|{}", key("/", "1"), agent_markdown::CONTENT_TYPE);
        cache.put(&key("/", "1"), doc(StatusCode::OK, 10));
        cache.put(&key("/a", "1"), doc(StatusCode::OK, 10));
        cache.put(&markdown, doc(StatusCode::OK, 10));
        cache.put(&key("/", "2"), doc(StatusCode::OK, 7));
        assert!(!cache.holds(&key("/", "1")) && cache.holds(&key("/", "2")));
        assert!(cache.holds(&key("/a", "1")) && cache.holds(&markdown), "another page, and the same one as Markdown, stay");
        let inner = cache.inner.lock().unwrap();
        assert_eq!((inner.bytes, inner.entries.len(), inner.order.len(), inner.pages.len()), (27, 3, 3, 3));
    }

    #[test]
    fn a_page_is_found_as_it_was_last_drawn_while_its_content_is_the_same() {
        let cache = DocumentCache::default();
        cache.put("https://a.x|/|||br|r1|f1", Stored { encoding: Encoding::Brotli, ..doc(StatusCode::OK, 7) });
        assert!(cache.get("https://a.x|/|||br|r1|f2", Encoding::Brotli).is_none());
        assert_eq!(cache.last("https://a.x|/|||br|r1|f2", Encoding::Brotli).unwrap().body.len(), 7);
        assert!(cache.last("https://a.x|/|||br|r1|f2", Encoding::Gzip).is_none());
        for other in ["https://b.x|/|||br|r1|f2", "https://a.x|/a|||br|r1|f2", "https://a.x|/||bg|br|r1|f2"] {
            assert!(cache.last(other, Encoding::Brotli).is_none(), "another site's, another address's and another language's page is not it: {other}");
        }
        assert!(cache.last("https://a.x|/|||br|r2|f2", Encoding::Brotli).is_none(), "the site's content has changed since");
    }

    #[test]
    fn an_entry_is_served_only_to_the_encoding_it_was_stored_in() {
        let cache = DocumentCache::default();
        let mut stored = doc(StatusCode::OK, 10);
        stored.encoding = Encoding::Brotli;
        cache.put("same-key", stored);
        assert!(cache.get("same-key", Encoding::Gzip).is_none(), "a brotli body is never handed to a gzip request");
        assert!(cache.get("same-key", Encoding::Identity).is_none(), "nor to one that takes no encoding");
        assert_eq!(cache.get("same-key", Encoding::Brotli).unwrap().encoding, Encoding::Brotli);
        let mut plain = doc(StatusCode::OK, 10);
        plain.encoding = Encoding::Identity;
        cache.put("plain-key", plain);
        assert!(cache.get("plain-key", Encoding::Brotli).is_none(), "an identity body is never handed to a brotli request");
    }
}
