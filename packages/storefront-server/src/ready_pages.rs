//! The public pages visitors open most, drawn again as soon as their site changes, so the next visitor is answered from
//! the document cache instead of waiting for the page to be made. A kept page goes out of use whenever its site's
//! revision moves (an order, a booking, a saved text), which on a live site is many times a day.
//!
//! What is remembered of a page is its address and how it was asked for; nothing of who asked: no cookie, no address, no
//! browser. Such a request is told apart from a visitor's (`Visit::refresh`) and is not itself a visit.
//!
//! One question to the api a tick says which sites changed (`Revisions`), for all of them at once. Only one that did,
//! or that was not looked at for `FULL_CHECK`, is asked for the key of its most opened page, which also moves with what
//! is no content: its theme, its plugins, its settings. Its pages are drawn once
//! that key has stood still for `QUIET`: an update of a plugin or an import writes tens of times in a row, and pages
//! drawn between two of its writes are out of use at once. They are drawn one at a time, each followed by a pause as
//! long as it took, so visitors' own pages are not kept waiting; then the site rests four times as long as that took.
//! A page the document cache had no room to keep is drawn again when its site is next looked at.
//!
//! The same answer says when a theme or a plugin was installed. A site whose next page needs a new program then has it made
//! at once: a signed-in visitor's pages are never kept, so that visitor would wait for it.

use crate::compression::Encoding;
use crate::document_cache::is_under;
use crate::last_drawn::LastDrawn;
use crate::native_page::{Native, Visit};
use crate::warm;
use hyper::header::{HeaderMap, HeaderName, HeaderValue, ACCEPT_ENCODING};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// How often a site is asked whether it changed.
pub const TICK: Duration = Duration::from_secs(2);
/// How long a site must have stood unchanged before its pages are drawn again.
const QUIET: Duration = Duration::from_secs(6);
/// How long a site may go on changing before the log says that its pages are not kept ready.
const RESTLESS: Duration = Duration::from_secs(5 * 60);
/// How long a site whose content stands still goes without its key being asked.
const FULL_CHECK: Duration = Duration::from_secs(60);
const REVISIONS_TIMEOUT: Duration = Duration::from_secs(5);
/// How many pages of a site are kept ready, and of how many sites.
const PAGES: usize = 64;
const SITES: usize = 64;
/// How many pages of all sites are left for the server that starts after this one (`open_pages`).
const SAVED: usize = 400;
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
    /// The key it was last kept under.
    key: String,
}

/// A page as it is left for the server that starts after this one: what `Page` remembers, when it was last opened in
/// seconds of the clock.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Saved {
    pub site: String,
    pub path: String,
    pub visits: u64,
    pub seen: u64,
    pub headers: BTreeMap<String, String>,
}

fn clock() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|since| since.as_secs()).unwrap_or(0)
}

/// The address a page is asked for again under: the visitor's without what its key leaves out (an advertisement's marks,
/// which are that visitor's own). None when the key's query does not read as one.
fn address_kept(visit: &Visit<'_>, key: &str) -> Option<String> {
    if !visit.path_and_query.contains('?') {
        return Some(visit.path_and_query.to_string());
    }
    // The key's parts from its end: fingerprint, revision, encoding, language, query.
    match key.rsplit('|').nth(4)? {
        "" => Some(visit.path.to_string()),
        query if query.bytes().all(|b| b.is_ascii_alphanumeric() || b"=&_-".contains(&b)) => Some(format!("{}?{query}", visit.path)),
        _ => None,
    }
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
    /// The key its most opened page was last seen under while not ready, and since when.
    moved: Option<(String, Instant)>,
    /// Since when it has been changing without standing still for `QUIET`; None once the log said so.
    restless: Option<Option<Instant>>,
    /// The content revision its pages were last found ready at (None: the api names none for it), and when.
    checked: Option<(Option<String>, Instant)>,
    /// How many installs the api had counted when the site's program was last looked at.
    installs: Option<u64>,
}

/// The api's answer to which sites changed.
pub struct Revisions {
    url: String,
    headers: Vec<(HeaderName, HeaderValue)>,
}

impl Revisions {
    pub fn new(url: String, headers: Vec<(HeaderName, HeaderValue)>) -> Revisions {
        Revisions { url, headers }
    }

    /// The content revision of each site by the name it is asked under, a name of no site having none; and how many times
    /// a theme or a plugin was installed.
    pub async fn of(&self, names: &[&str]) -> Result<(HashMap<String, String>, u64), String> {
        let (status, body) = warm::get(&self.address(names), &self.headers, REVISIONS_TIMEOUT).await?;
        let answer = warm::json_of(status, &body)?;
        let revisions = answer.get("revisions").and_then(Value::as_object).ok_or("the answer has no revisions")?;
        let revisions = revisions.iter().filter_map(|(name, revision)| Some((name.clone(), revision.as_str()?.to_string()))).collect();
        Ok((revisions, answer.get("installs").and_then(Value::as_u64).unwrap_or(0)))
    }

    /// A name is what a visitor's request said its host is: one that is no host is not asked about.
    fn address(&self, names: &[&str]) -> String {
        let host = |name: &&&str| !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"-._:".contains(&b));
        let asked: Vec<String> = names.iter().filter(host).map(|name| format!("host={name}")).collect();
        format!("{}?{}", self.url, asked.join("&"))
    }
}

#[derive(Default)]
pub struct ReadyPages {
    sites: Mutex<HashMap<String, Site>>,
}

impl ReadyPages {
    /// A visitor was answered this page, which a copy may serve.
    pub fn seen(&self, visit: &Visit<'_>, encoding: Encoding, key: &str) {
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
        let Some(address) = address_kept(visit, key) else { return };
        let now = Instant::now();
        if let Some(page) = pages.iter_mut().find(|p| p.path_and_query == address && p.headers.get(ACCEPT_ENCODING) == Some(&accept)) {
            (page.visits, page.seen, page.key) = (page.visits + 1, now, key.into());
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
        pages.push(Page { path_and_query: address, path: visit.path.into(), headers, visits: 1, seen: now, key: key.into() });
    }

    /// The pages to leave for the next server, the most opened first.
    pub fn saved(&self) -> Vec<Saved> {
        let (now, clock) = (Instant::now(), clock());
        let sites = self.sites.lock().unwrap();
        let pages = sites.iter().flat_map(|(site, of)| of.pages.iter().map(move |page| (site, page)));
        let mut saved: Vec<Saved> = pages.filter(|(_, page)| !page.path_and_query.contains('?')).map(|(site, page)| Saved {
            site: site.clone(),
            path: page.path_and_query.clone(),
            visits: page.visits,
            seen: clock.saturating_sub(now.duration_since(page.seen).as_secs()),
            headers: page.headers.iter().filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_string()))).collect(),
        }).collect();
        saved.sort_by(|a, b| (b.visits, b.seen, &a.site, &a.path).cmp(&(a.visits, a.seen, &b.site, &b.path)));
        saved.truncate(SAVED);
        saved
    }

    /// The pages an earlier server left, remembered as if they had been opened here: how many.
    pub fn restore(&self, saved: Vec<Saved>) -> usize {
        let (now, clock) = (Instant::now(), clock());
        let mut sites = self.sites.lock().unwrap();
        let mut known = 0;
        for page in saved.into_iter().take(SAVED) {
            let headers: HeaderMap = page.headers.iter().filter(|(name, _)| KEPT.contains(&name.as_str()) || *name == ACCEPT_ENCODING.as_str())
                .filter_map(|(name, value)| Some((HeaderName::from_bytes(name.as_bytes()).ok()?, HeaderValue::from_str(value).ok()?))).collect();
            let Some(seen) = now.checked_sub(Duration::from_secs(clock.saturating_sub(page.seen))) else { continue };
            // A page is asked under the name it is kept for, and no other.
            if !page.path.starts_with('/') || page.path.contains('?') || LastDrawn::name(&headers) != page.site || now.duration_since(seen) >= UNSEEN {
                continue;
            }
            if sites.len() >= SITES && !sites.contains_key(&page.site) {
                continue;
            }
            let pages = &mut sites.entry(page.site).or_default().pages;
            if pages.len() < PAGES {
                pages.push(Page { path_and_query: page.path.clone(), path: page.path, headers, visits: page.visits, seen, key: String::new() });
                known += 1;
            }
        }
        known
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

    /// Whether the site's key need not be asked now: its pages were found ready at this content revision not long ago.
    fn stands(&self, name: &str, revision: Option<&String>, now: Instant) -> bool {
        let sites = self.sites.lock().unwrap();
        let checked = sites.get(name).filter(|site| site.ready.is_some()).and_then(|site| site.checked.as_ref());
        checked.is_some_and(|(at, when)| at.as_ref() == revision && now.duration_since(*when) < FULL_CHECK)
    }

    /// Whether something was installed since the site's program was last looked at; the first time there is nothing to
    /// compare with. Its key is then asked again, whatever its content revision says.
    fn installed_since(&self, name: &str, installs: u64) -> bool {
        let mut sites = self.sites.lock().unwrap();
        let Some(site) = sites.get_mut(name) else { return false };
        let changed = site.installs.replace(installs).is_some_and(|before| before != installs);
        if changed {
            site.checked = None;
        }
        changed
    }

    fn found_ready(&self, name: &str, revision: Option<&String>, now: Instant) {
        if let Some(site) = self.sites.lock().unwrap().get_mut(name) {
            site.checked = Some((revision.cloned(), now));
        }
    }

    /// Whether the site has stood under this key for `QUIET`; the first time a key is seen starts the wait.
    fn is_quiet(&self, name: &str, key: &str, now: Instant) -> bool {
        let mut sites = self.sites.lock().unwrap();
        let Some(site) = sites.get_mut(name) else { return false };
        match &site.moved {
            Some((under, since)) if under == key => {
                let quiet = now.duration_since(*since) >= QUIET;
                if quiet {
                    site.restless = None;
                }
                quiet
            }
            _ => {
                site.moved = Some((key.to_string(), now));
                if site.restless.get_or_insert(Some(now)).is_some_and(|since| now.duration_since(since) >= RESTLESS) {
                    site.restless = Some(None);
                    eprintln!("[storefront-server] {name} has not stood unchanged for {} s in {} minutes: its public pages are made when a visitor asks, not kept ready", QUIET.as_secs(), RESTLESS.as_secs() / 60);
                }
                false
            }
        }
    }

    /// `under`: the page and its key the site is ready under; None when a page could not be made, so the next turn tries it again.
    fn made_ready(&self, name: &str, under: Option<(String, String)>, took: Duration) {
        if let Some(site) = self.sites.lock().unwrap().get_mut(name) {
            site.ready = under;
            site.rests_until = Some(Instant::now() + took * REST);
        }
    }

    fn kept(&self, name: &str, page: &Page, key: String) {
        let mut sites = self.sites.lock().unwrap();
        let pages = sites.get_mut(name).map(|site| site.pages.iter_mut());
        if let Some(kept) = pages.and_then(|mut pages| pages.find(|p| p.path_and_query == page.path_and_query && p.headers.get(ACCEPT_ENCODING) == page.headers.get(ACCEPT_ENCODING))) {
            kept.key = key;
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
    /// Every remembered page drawn once, the most opened of all sites first, until `deadline`: how many are kept.
    pub async fn draw_known(self: &Arc<Self>, deadline: Instant) -> usize {
        let mut pages: Vec<(String, Page)> = self.ready.due().into_iter().flat_map(|(name, pages)| pages.into_iter().map(move |page| (name.clone(), page))).collect();
        pages.sort_by_key(|(_, page)| std::cmp::Reverse(page.visits));
        let mut drawn = 0;
        for (name, page) in &pages {
            let left = deadline.saturating_duration_since(Instant::now());
            match tokio::time::timeout(left, self.redraw(&page.visit(), false)).await {
                Ok(Ok(Some(key))) => {
                    self.ready.kept(name, page, key);
                    drawn += 1;
                }
                Ok(Ok(None)) => self.ready.forget(name, &page.path_and_query),
                Ok(Err(_)) => {}
                Err(_) => break,
            }
        }
        drawn
    }

    /// Once: the pages of every site that changed since the last time are drawn again, one at a time.
    pub async fn make_ready(self: &Arc<Self>, revisions: &Revisions) {
        let due = self.ready.due();
        if due.is_empty() {
            return;
        }
        // The api not answering is no change; it is asked again on the next tick.
        let Ok((revisions, installs)) = revisions.of(&due.iter().map(|(name, _)| name.as_str()).collect::<Vec<_>>()).await else { return };
        // What was installed first, for every site: a visitor who is signed in waits for the site's new program.
        for (name, pages) in &due {
            if self.ready.installed_since(name, installs) {
                self.make_program(&pages[0].visit()).await;
            }
        }
        for (name, mut pages) in due {
            let revision = revisions.get(&name);
            if self.ready.stands(&name, revision, Instant::now()) {
                continue;
            }
            let first = pages[0].clone();
            let Ok(key) = self.kept_under(&first.visit()).await else { continue };
            let Some(key) = key else {
                self.ready.forget(&name, &first.path_and_query);
                continue;
            };
            if !is_under(&key, revision) {
                continue;
            }
            if self.ready.is_ready(&name, &first.path_and_query, &key) {
                self.ready.found_ready(&name, revision, Instant::now());
                pages.retain(|page| !self.cache.holds(&page.key));
                if pages.is_empty() {
                    continue;
                }
            } else if !self.ready.is_quiet(&name, &key, Instant::now()) {
                continue;
            }
            let started = Instant::now();
            let mut whole = true;
            for page in &pages {
                let begun = Instant::now();
                match self.redraw(&page.visit(), false).await {
                    Ok(Some(key)) => self.ready.kept(&name, page, key),
                    Ok(None) => self.ready.forget(&name, &page.path_and_query),
                    Err(_) => whole = false,
                }
                tokio::time::sleep(begun.elapsed()).await;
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
        ready.seen(&Visit { path_and_query: path, path, headers: &headers, peer: None, head: false, fresh: false, refresh }, Encoding::Gzip, "k0");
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
    fn a_page_opened_from_an_advertisement_is_kept_ready_under_its_own_address() {
        let headers = HeaderMap::new();
        let kept = |path_and_query: &str, query: &str| address_kept(&Visit { path_and_query, path: "/a", headers: &headers, peer: None, head: false, fresh: false, refresh: false }, &format!("https://shop.x|/a|{query}||br|r1|f1"));
        assert_eq!(kept("/a?utm_source=x&fbclid=Marta", "").as_deref(), Some("/a"));
        assert_eq!(kept("/a?lang=bg&fbclid=Marta", "lang=bg").as_deref(), Some("/a?lang=bg"));
        assert_eq!(kept("/a?lang=%20", "lang= "), None);
    }

    #[test]
    fn the_pages_people_open_are_known_to_the_server_that_starts_next() {
        let ready = ReadyPages::default();
        for path in ["/a", "/", "/", "/shop?find=marta"] {
            asked(&ready, path, false);
        }
        let saved = ready.saved();
        assert_eq!(saved.iter().map(|p| (p.path.as_str(), p.visits)).collect::<Vec<_>>(), [("/", 2), ("/a", 1)], "none that was asked with a query");
        let next = ReadyPages::default();
        assert_eq!(next.restore(serde_json::from_str(&serde_json::to_string(&saved).unwrap()).unwrap()), 2);
        let pages = next.due().remove(0).1;
        assert_eq!((pages[0].path_and_query.as_str(), pages[0].visits, pages[0].headers.len()), ("/", 2, 3));
        asked(&next, "/", false);
        assert_eq!(next.due().remove(0).1[0].visits, 3, "the same page, not a second one");
    }

    #[test]
    fn a_page_left_under_another_name_or_long_unseen_is_not_taken() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        let page = ready.saved().remove(0);
        let other = Saved { site: "bank.x".into(), ..page.clone() };
        let old = Saved { seen: page.seen - UNSEEN.as_secs() - 1, ..page.clone() };
        let elsewhere = Saved { path: "http://bank.x/".into(), ..page.clone() };
        assert_eq!(ReadyPages::default().restore(vec![other, old, elsewhere]), 0);
        let mut cookie = page.clone();
        cookie.headers.insert("cookie".into(), "session=1".into());
        let next = ReadyPages::default();
        assert_eq!(next.restore(vec![cookie]), 1);
        assert!(!next.due().remove(0).1[0].headers.contains_key("cookie"));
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

    #[test]
    fn a_site_is_drawn_again_only_once_its_changes_have_stopped() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        let start = Instant::now();
        let at = |ms: u64| start + Duration::from_millis(ms);
        // Thirty writes, one a second: never quiet between them.
        for write in 0..30u64 {
            assert!(!ready.is_quiet("shop.x", &format!("k{write}"), at(write * 1000)));
        }
        assert!(!ready.is_quiet("shop.x", "k29", at(34_000)));
        assert!(ready.is_quiet("shop.x", "k29", at(35_000)));
        let said = |ready: &ReadyPages| ready.sites.lock().unwrap()["shop.x"].restless == Some(None);
        for write in 100..=400u64 {
            assert!(!said(&ready), "said once, after five minutes");
            ready.is_quiet("shop.x", &format!("k{write}"), at(write * 1000));
        }
        assert!(said(&ready));
    }

    #[test]
    fn a_site_whose_content_stands_still_is_not_asked_for_its_key_every_time() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        let (now, one, two) = (Instant::now(), "e.0.1".to_string(), "e.0.2".to_string());
        ready.found_ready("shop.x", Some(&one), now);
        assert!(!ready.stands("shop.x", Some(&one), now), "its pages are not ready yet");
        ready.made_ready("shop.x", Some(("/".into(), "k1".into())), Duration::ZERO);
        assert!(ready.stands("shop.x", Some(&one), now + Duration::from_secs(59)));
        assert!(!ready.stands("shop.x", Some(&two), now), "its content changed");
        assert!(!ready.stands("shop.x", Some(&one), now + FULL_CHECK), "a theme or a setting may have");
    }

    #[test]
    fn a_site_is_looked_at_once_after_something_was_installed() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        let (now, one) = (Instant::now(), "e.0.1".to_string());
        ready.made_ready("shop.x", Some(("/".into(), "k1".into())), Duration::ZERO);
        ready.found_ready("shop.x", Some(&one), now);
        assert!(!ready.installed_since("shop.x", 3) && !ready.installed_since("shop.x", 3));
        assert!(ready.stands("shop.x", Some(&one), now));
        assert!(ready.installed_since("shop.x", 4) && !ready.installed_since("shop.x", 4));
        assert!(!ready.stands("shop.x", Some(&one), now), "its key is asked again");
    }

    #[test]
    fn a_page_is_known_by_the_key_it_was_last_kept_under() {
        let ready = ReadyPages::default();
        asked(&ready, "/", false);
        asked(&ready, "/a", false);
        let key = |path: &str| ready.due().remove(0).1.into_iter().find(|p| p.path_and_query == path).unwrap();
        assert_eq!(key("/").key, "k0");
        ready.kept("shop.x", &key("/"), "k1".into());
        assert_eq!((key("/").key.as_str(), key("/a").key.as_str()), ("k1", "k0"));
    }

    #[test]
    fn only_a_host_is_asked_about() {
        let revisions = Revisions::new("http://api:3000/r".into(), vec![]);
        assert_eq!(revisions.address(&["shop.x", "a b&c=d", "y.localhost:8080", ""]), "http://api:3000/r?host=shop.x&host=y.localhost:8080");
    }
}
