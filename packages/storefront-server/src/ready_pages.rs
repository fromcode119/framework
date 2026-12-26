//! The public pages visitors open most, drawn again as soon as their site changes, so the next visitor is answered from
//! the document cache instead of waiting for the page to be made. A kept page goes out of use whenever its site's
//! revision moves (an order, a booking, a saved text), which on a live site is many times a day.
//!
//! What is remembered of a page is its address and how it was asked for; nothing of who asked: no cookie, no address, no
//! browser. Such a request is told apart from a visitor's (`Visit::refresh`) and is not itself a visit.
//!
//! One question to the api a tick says whether a site changed: the key of its most opened page. A site that changes all
//! the time does not keep the server busy: after its pages were drawn it rests four times as long as that took.

use crate::compression::Encoding;
use crate::last_drawn::LastDrawn;
use crate::native_page::{Native, Visit};
use hyper::header::{HeaderMap, HeaderValue, ACCEPT_ENCODING};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// How often a site is asked whether it changed.
pub const TICK: Duration = Duration::from_secs(2);
/// How many pages of a site are kept ready, and of how many sites.
const PAGES: usize = 24;
const SITES: usize = 64;
/// A page nobody opened for this long is no longer kept ready.
const UNSEEN: Duration = Duration::from_secs(24 * 60 * 60);
/// How many times as long as drawing its pages took a site then rests: they take a fifth of the time at most. One save
/// moves the revision more than once, so the pages drawn for the first move are soon drawn again.
const REST: u32 = 4;
/// What of a request is remembered: which site it asks for and which form of the page. The cookie is not, so a page is
/// kept ready in the site's own language only.
const KEPT: [&str; 6] = ["host", "x-forwarded-host", "x-forwarded-proto", "accept", "sec-fetch-mode", "sec-fetch-dest"];

#[derive(Clone)]
struct Page {
    path_and_query: String,
    path: String,
    headers: HeaderMap,
    visits: u64,
    seen: Instant,
}

impl Page {
    fn visit(&self) -> Visit<'_> {
        Visit { path_and_query: &self.path_and_query, path: &self.path, headers: &self.headers, peer: None, head: false, fresh: false, refresh: true }
    }
}

#[derive(Default)]
struct Site {
    pages: Vec<Page>,
    /// The key the site's most opened page had when its pages were last ready, with that page's address.
    ready: Option<(String, String)>,
    rests_until: Option<Instant>,
}

#[derive(Default)]
pub struct ReadyPages {
    sites: Mutex<HashMap<String, Site>>,
}

impl ReadyPages {
    /// A visitor was answered this page, which a copy may serve.
    pub fn seen(&self, visit: &Visit<'_>, encoding: Encoding) {
        if visit.refresh {
            return;
        }
        let name = LastDrawn::name(visit.headers);
        let mut sites = self.sites.lock().unwrap();
        if sites.len() >= SITES && !sites.contains_key(&name) {
            sites.clear();
        }
        let pages = &mut sites.entry(name).or_default().pages;
        let accept = HeaderValue::from_static(encoding.canonical());
        let now = Instant::now();
        if let Some(page) = pages.iter_mut().find(|p| p.path_and_query == visit.path_and_query && p.headers.get(ACCEPT_ENCODING) == Some(&accept)) {
            (page.visits, page.seen) = (page.visits + 1, now);
            return;
        }
        if pages.len() >= PAGES {
            // The least opened makes room, the one opened longest ago among equals: a robot reading every page once
            // does not push out the ones people open.
            let least = pages.iter().enumerate().min_by_key(|(_, p)| (p.visits, p.seen)).map(|(at, _)| at).unwrap_or(0);
            pages.swap_remove(least);
        }
        let mut headers: HeaderMap = KEPT.iter().filter_map(|name| Some((hyper::header::HeaderName::from_static(name), visit.headers.get(*name)?.clone()))).collect();
        headers.insert(ACCEPT_ENCODING, accept);
        pages.push(Page { path_and_query: visit.path_and_query.into(), path: visit.path.into(), headers, visits: 1, seen: now });
    }

    /// The pages of each site not resting, the most opened first.
    fn due(&self) -> Vec<(String, Vec<Page>)> {
        let now = Instant::now();
        let mut sites = self.sites.lock().unwrap();
        sites.retain(|_, site| {
            site.pages.retain(|page| now.duration_since(page.seen) < UNSEEN);
            !site.pages.is_empty()
        });
        let due = sites.iter().filter(|(_, site)| site.rests_until.is_none_or(|until| now >= until));
        due.map(|(name, site)| {
            let mut pages = site.pages.clone();
            pages.sort_by_key(|page| std::cmp::Reverse((page.visits, page.seen)));
            (name.clone(), pages)
        }).collect()
    }

    /// Whether the site's pages were made ready under this key of this page.
    fn is_ready(&self, name: &str, path: &str, key: &str) -> bool {
        self.sites.lock().unwrap().get(name).and_then(|site| site.ready.as_ref()).is_some_and(|(at, under)| at == path && under == key)
    }

    /// `under`: the page and its key the site is ready under; None when a page could not be made, so the next turn tries it again.
    fn made_ready(&self, name: &str, under: Option<(String, String)>, took: Duration) {
        if let Some(site) = self.sites.lock().unwrap().get_mut(name) {
            site.ready = under;
            site.rests_until = Some(Instant::now() + took * REST);
        }
    }

    /// A page the api no longer answers as one a copy may serve.
    fn forget(&self, name: &str, path: &str) {
        if let Some(site) = self.sites.lock().unwrap().get_mut(name) {
            site.pages.retain(|page| page.path_and_query != path);
        }
    }
}

impl Native {
    /// Once: the pages of every site that changed since the last time are drawn again, one at a time.
    pub async fn make_ready(self: &Arc<Self>) {
        for (name, pages) in self.ready.due() {
            let first = &pages[0];
            // The api not answering is no change; it is asked again on the next tick.
            let Ok(key) = self.kept_under(&first.visit()).await else { continue };
            let Some(key) = key else {
                self.ready.forget(&name, &first.path_and_query);
                continue;
            };
            if self.ready.is_ready(&name, &first.path_and_query, &key) {
                continue;
            }
            let started = Instant::now();
            let mut whole = true;
            for page in &pages {
                match self.redraw(&page.visit()).await {
                    Ok(true) => {}
                    Ok(false) => self.ready.forget(&name, &page.path_and_query),
                    Err(_) => whole = false,
                }
            }
            self.ready.made_ready(&name, whole.then(|| (first.path_and_query.clone(), key)), started.elapsed());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(ready: &ReadyPages, path: &str, refresh: bool) {
        let mut headers = HeaderMap::new();
        for (name, value) in [("host", "shop.x"), ("cookie", "_ga=1"), ("user-agent", "Marta's phone"), ("x-forwarded-for", "10.0.0.9"), ("accept", "text/html")] {
            headers.insert(name, value.parse().unwrap());
        }
        ready.seen(&Visit { path_and_query: path, path, headers: &headers, peer: None, head: false, fresh: false, refresh }, Encoding::Gzip);
    }

    #[test]
    fn a_page_is_remembered_without_its_visitor() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        let (name, pages) = ready.due().remove(0);
        assert_eq!((name.as_str(), pages[0].path_and_query.as_str()), ("shop.x", "/"));
        let mut kept: Vec<&str> = pages[0].headers.keys().map(|n| n.as_str()).collect();
        kept.sort();
        assert_eq!(kept, ["accept", "accept-encoding", "host"]);
    }

    #[test]
    fn drawing_a_page_again_is_no_visit() {
        let ready = ReadyPages::default();
        asked(&ready, "/", true);
        assert!(ready.due().is_empty());
    }

    #[test]
    fn a_robot_reading_every_page_once_does_not_push_out_the_ones_people_open() {
        let ready = ReadyPages::default();
        for _ in 0..3 {
            asked(&ready, "/", false);
        }
        for i in 0..PAGES * 3 {
            asked(&ready, &format!("/p{i}"), false);
        }
        let pages = ready.due().remove(0).1;
        assert_eq!((pages.len(), pages[0].path_and_query.as_str()), (PAGES, "/"));
    }

    #[test]
    fn a_site_rests_four_times_as_long_as_drawing_its_pages_took() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        ready.made_ready("shop.x", Some(("/".into(), "k1".into())), Duration::ZERO);
        assert!(ready.is_ready("shop.x", "/", "k1") && !ready.is_ready("shop.x", "/", "k2"));
        assert_eq!(ready.due().len(), 1);
        ready.made_ready("shop.x", None, Duration::from_secs(1));
        assert!(!ready.is_ready("shop.x", "/", "k1"), "a page that could not be made is tried again");
        assert!(ready.due().is_empty());
        let until = ready.sites.lock().unwrap()["shop.x"].rests_until.unwrap();
        assert!(until > Instant::now() + Duration::from_secs(3));
    }
}
