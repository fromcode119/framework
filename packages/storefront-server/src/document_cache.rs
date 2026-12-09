//! Documents the native front has drawn, kept for the visitors the backend says may be served from a cache, under the key
//! the backend gives (`StorefrontDocumentCache.key`: site revision and payload fingerprint, origin, path, query, locale
//! and encoding, so a changed site starts new keys by itself). Bounded by bytes, least recently used out first, like the
//! backend's own. Only the compressed body and its status are kept: the headers an answer leaves with are the site's
//! current ones, fetched with the key, so a cached page never keeps headers the site has since changed.

use bytes::Bytes;
use hyper::StatusCode;
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

const MAX_BYTES: usize = 12 * 1024 * 1024;

#[derive(Clone)]
pub struct Stored {
    pub status: StatusCode,
    pub body: Bytes,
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
    pub fn get(&self, key: &str) -> Option<Stored> {
        let mut inner = self.inner.lock().unwrap();
        let stored = inner.entries.get(key)?.clone();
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
        Stored { status, body: Bytes::from(vec![b'x'; size]) }
    }

    #[test]
    fn keeps_only_plain_documents_and_drops_the_least_recently_used_past_the_bound() {
        let cache = DocumentCache::default();
        cache.put("redirect", doc(StatusCode::FOUND, 10));
        assert!(cache.get("redirect").is_none(), "a redirect is rendered every time");
        cache.put("huge", doc(StatusCode::OK, MAX_BYTES / 8 + 1));
        assert!(cache.get("huge").is_none(), "one document may not take more than an eighth of the bound");
        let size = MAX_BYTES / 8;
        for i in 0..8 {
            cache.put(&format!("k{i}"), doc(StatusCode::OK, size));
        }
        assert!(cache.get("k0").is_some(), "exactly full: nothing out yet");
        cache.put("k8", doc(StatusCode::NOT_FOUND, size));
        assert!(cache.get("k1").is_none(), "k0 was read last, so k1 is the oldest and goes");
        assert!(cache.get("k0").is_some() && cache.get("k8").is_some());
        cache.put("k0", doc(StatusCode::OK, 5));
        assert_eq!(cache.get("k0").unwrap().body.len(), 5, "a key written again is replaced");
    }
}
