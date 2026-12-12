//! Documents the native front has drawn, kept for the visitors the api says may be served from a cache, under the key
//! the api gives (`StorefrontDocumentCache.key`: site revision and payload fingerprint, origin, path, query, locale
//! and encoding, so a changed site starts new keys by itself). Bounded by bytes, least recently used out first, like the
//! storefront's Next server's own. Only the compressed body and its status are kept: the headers an answer leaves with are the site's
//! current ones, fetched with the key, so a cached page never keeps headers the site has since changed.

use crate::compression::Encoding;
use bytes::Bytes;
use hyper::StatusCode;
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

const MAX_BYTES: usize = 12 * 1024 * 1024;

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
    /// Least recently used first.
    order: VecDeque<String>,
    bytes: usize,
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

    /// Kept only if it is a plain 200 or 404 and small enough to be worth a share of the bound.
    pub fn put(&self, key: &str, stored: Stored) {
        if (stored.status != StatusCode::OK && stored.status != StatusCode::NOT_FOUND) || stored.body.len() > MAX_BYTES / 8 {
            return;
        }
        let mut inner = self.inner.lock().unwrap();
        if let Some(previous) = inner.entries.remove(key) {
            inner.bytes -= previous.body.len();
            inner.order.retain(|k| k != key);
        }
        inner.bytes += stored.body.len();
        inner.entries.insert(key.to_string(), stored);
        inner.order.push_back(key.to_string());
        while inner.bytes > MAX_BYTES {
            let Some(oldest) = inner.order.pop_front() else { break };
            if let Some(removed) = inner.entries.remove(&oldest) {
                inner.bytes -= removed.body.len();
            }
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
        cache.put("huge", doc(StatusCode::OK, MAX_BYTES / 8 + 1));
        assert!(cache.get("huge", Encoding::Identity).is_none(), "one document may not take more than an eighth of the bound");
        let size = MAX_BYTES / 8;
        for i in 0..8 {
            cache.put(&format!("k{i}"), doc(StatusCode::OK, size));
        }
        assert!(cache.get("k0", Encoding::Identity).is_some(), "exactly full: nothing out yet");
        cache.put("k8", doc(StatusCode::NOT_FOUND, size));
        assert!(cache.get("k1", Encoding::Identity).is_none(), "k0 was read last, so k1 is the oldest and goes");
        assert!(cache.get("k0", Encoding::Identity).is_some() && cache.get("k8", Encoding::Identity).is_some());
        cache.put("k0", doc(StatusCode::OK, 5));
        assert_eq!(cache.get("k0", Encoding::Identity).unwrap().body.len(), 5, "a key written again is replaced");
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
