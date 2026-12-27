//! Every public page a site lists in its sitemap, drawn before anyone asks for it. `ready_pages` keeps the pages people
//! opened; a page nobody opened since its site changed was made while its visitor waited, and on most sites that is most
//! pages.
//!
//! A site is looked at when its content revision moves, and once in `FULL_CHECK` for what moves none. Once its home page's
//! key has stood still for `QUIET` its sitemap is read and each page of it is drawn unless it is kept already, one at a
//! time, each followed by a pause of `PAUSE` times as long as it took. A turn ends after `TURN`, so a site with many
//! pages does not hold up the pages people open, which come first on every tick. Nothing is drawn
//! that the document cache has no room for: a listed page never pushes out one somebody opened.
//!
//! A sitemap split into parts (more than 50 000 addresses) is not read; that site's pages are ready once opened.

use crate::compression::Encoding;
use crate::document_cache::{is_under, state_of};
use crate::native_page::{Native, Visit};
use crate::api_plan::ApiOutcome;
use crate::ready_pages::Revisions;
use crate::warm;
use hyper::header::{HeaderMap, HeaderName, HeaderValue, ACCEPT, ACCEPT_ENCODING, HOST};
use hyper::StatusCode;
use std::collections::{HashMap, VecDeque};
use std::sync::Arc;
use std::time::{Duration, Instant};

const SITEMAP: &str = "/sitemap.xml";
/// How often the api is asked which sites there are.
const SITES_EVERY: Duration = Duration::from_secs(60);
const SITES_TIMEOUT: Duration = Duration::from_secs(5);
/// As many as one question about revisions may name (`ContentRevisionsRouter.MAX_HOSTS`).
const ASKED_AT_ONCE: usize = 64;
/// How long a site must have stood unchanged before its pages are drawn: longer than the pages people open wait.
const QUIET: Duration = Duration::from_secs(8);
const FULL_CHECK: Duration = Duration::from_secs(60);
/// How long pages are drawn before the sites are looked at again.
const TURN: Duration = Duration::from_secs(3);
/// How many times as long as a page took is waited after it.
const PAUSE: u32 = 2;
/// How many pages of one site are drawn ahead, the first its sitemap lists.
const PAGES: usize = 500;

#[derive(Default)]
struct Site {
    /// The address it is shown at instead of its own host (`example.com/de`): what its sitemap names, and no visitor's
    /// request the storefront sees. Empty for its own host.
    shown_at: String,
    /// The scheme and the host (with its port, where it has one) its pages are asked for under.
    address: Option<(String, String)>,
    /// The content revision it was last looked at under, and when.
    looked: Option<(Option<String>, Instant)>,
    /// What its pages were last listed under (`state_of` its home page's key).
    listed: Option<String>,
    /// What it was last seen under while not listed so, and since when.
    moved: Option<(String, Instant)>,
    left: VecDeque<String>,
}

impl Site {
    fn headers(&self, host: &str) -> HeaderMap {
        match &self.address {
            Some((scheme, named)) => headers(scheme, named),
            None => headers("https", host),
        }
    }

    /// Whether to ask what its home page is kept under: it changed, it is waited for, or it was not asked for long.
    fn is_due(&self, revision: Option<&String>, now: Instant) -> bool {
        self.moved.is_some() || !self.looked.as_ref().is_some_and(|(at, when)| at.as_ref() == revision && now.duration_since(*when) < FULL_CHECK)
    }

    /// Whether its pages are to be listed anew: it has stood under this state, another than they were listed under, for `QUIET`.
    fn has_settled(&mut self, state: &str, now: Instant) -> bool {
        if self.listed.as_deref() == Some(state) {
            self.moved = None;
            return false;
        }
        match &self.moved {
            Some((under, since)) if under == state => now.duration_since(*since) >= QUIET,
            _ => {
                self.moved = Some((state.to_string(), now));
                // Pages drawn under a state that has passed are of no use.
                self.left.clear();
                false
            }
        }
    }
}

pub struct ListedPages {
    routing: String,
    headers: Vec<(HeaderName, HeaderValue)>,
    read: Option<Instant>,
    sites: HashMap<String, Site>,
}

impl ListedPages {
    /// `routing` is the api's routing map; `headers` authenticate the question.
    pub fn new(routing: String, headers: Vec<(HeaderName, HeaderValue)>) -> ListedPages {
        ListedPages { routing, headers, read: None, sites: HashMap::new() }
    }

    /// The api not answering changes nothing: it is asked again on the next tick.
    async fn read_sites(&mut self) {
        if self.read.is_some_and(|at| at.elapsed() < SITES_EVERY) {
            return;
        }
        let Ok(map) = warm::get(&self.routing, &self.headers, SITES_TIMEOUT).await.and_then(|(status, body)| warm::json_of(status, &body)) else { return };
        let sites = warm::sites_of(&map);
        self.sites.retain(|host, _| sites.iter().any(|site| site.host == *host));
        for site in sites {
            self.sites.entry(site.host).or_default().shown_at = site.shown_at;
        }
        self.read = Some(Instant::now());
    }

    /// One turn: what changed is looked at, then pages are drawn for `TURN` at most.
    pub async fn turn(&mut self, native: &Arc<Native>, revisions: &Revisions) {
        self.read_sites().await;
        let hosts: Vec<String> = self.sites.keys().cloned().collect();
        for hosts in hosts.chunks(ASKED_AT_ONCE) {
            let Ok((now_at, _)) = revisions.of(&hosts.iter().map(String::as_str).collect::<Vec<_>>()).await else { return };
            for host in hosts {
                self.look(native, host, now_at.get(host)).await;
            }
        }
        // One site after another: each keeps its own program running while its pages are drawn.
        let until = Instant::now() + TURN;
        for (host, site) in &mut self.sites {
            let headers = site.headers(host);
            while let Some(path) = site.left.pop_front() {
                let begun = Instant::now();
                if native.redraw(&visit(&path, &headers), true).await.is_err() {
                    // The api did not answer: this page is tried again on the next tick.
                    site.left.push_back(path);
                    return;
                }
                tokio::time::sleep(begun.elapsed() * PAUSE).await;
                if Instant::now() >= until {
                    return;
                }
            }
        }
    }

    async fn look(&mut self, native: &Native, host: &str, revision: Option<&String>) {
        let Some(site) = self.sites.get_mut(host) else { return };
        if !site.is_due(revision, Instant::now()) {
            return;
        }
        let headers = site.headers(host);
        // No key: a site that is not open to everyone, or the api could not say. Neither has pages to keep now.
        let state = match native.kept_under(&visit("/", &headers)).await {
            Ok(Some(key)) if !is_under(&key, revision) => return,
            Ok(Some(key)) => state_of(&key).to_string(),
            _ => {
                site.looked = Some((revision.cloned(), Instant::now()));
                return;
            }
        };
        site.looked = Some((revision.cloned(), Instant::now()));
        if !site.has_settled(&state, Instant::now()) {
            return;
        }
        let Some(sitemap) = native.root_file(&visit(SITEMAP, &headers)).await else { return };
        let (address, paths) = pages_of(&sitemap, host, &site.shown_at);
        (site.address, site.left, site.listed, site.moved) = (address, paths.into(), Some(state), None);
    }
}

/// As a browser asks for a page on its first visit.
fn headers(scheme: &str, host: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    let forwarded = HeaderName::from_static("x-forwarded-host");
    for (name, value) in [(HOST, host), (forwarded, host), (HeaderName::from_static("x-forwarded-proto"), scheme), (ACCEPT, "text/html"), (ACCEPT_ENCODING, Encoding::Brotli.canonical())] {
        if let Ok(value) = HeaderValue::from_str(value) {
            headers.insert(name, value);
        }
    }
    headers
}

fn visit<'a>(path: &'a str, headers: &'a HeaderMap) -> Visit<'a> {
    Visit { path_and_query: path, path, headers, peer: None, head: false, fresh: false, refresh: true }
}

/// The pages of the site a sitemap lists, by path on its own `host`, and the scheme and host to ask for them under.
fn pages_of(sitemap: &str, host: &str, shown_at: &str) -> (Option<(String, String)>, Vec<String>) {
    let (mut address, mut paths) = (None, Vec::new());
    if sitemap.contains("<sitemapindex") {
        return (address, paths);
    }
    for part in sitemap.split("<loc>").skip(1) {
        let listed = part.split("</loc>").next().unwrap_or("").trim().replace("&amp;", "&");
        let Some((under, rest)) = listed.split_once("://") else { continue };
        let (named, path) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
        let (named, path) = match shown_at.split_once('/') {
            Some((parent, under)) if named.eq_ignore_ascii_case(parent) => match path[1.min(path.len())..].strip_prefix(under) {
                Some(rest) if rest.is_empty() || rest.starts_with('/') => (host, rest),
                _ => continue,
            },
            _ => (named, path),
        };
        let path = if path.is_empty() { "/" } else { path };
        // An address with a query is no page a copy may serve.
        if !named.split(':').next().unwrap_or("").eq_ignore_ascii_case(host) || path.contains(['?', '#']) || !path.is_ascii() || paths.iter().any(|known| known == path) {
            continue;
        }
        address.get_or_insert_with(|| (under.to_ascii_lowercase(), named.to_ascii_lowercase()));
        paths.push(path.to_string());
        if paths.len() >= PAGES {
            break;
        }
    }
    (address, paths)
}

impl Native {
    /// A text file the api answers at the site's root; None when it has none.
    async fn root_file(&self, visit: &Visit<'_>) -> Option<String> {
        match self.api.fetch(visit.path_and_query, visit.headers, visit.peer, Encoding::Identity).await {
            Ok(ApiOutcome::Answer(answer)) if answer.status == StatusCode::OK => String::from_utf8(answer.body.to_vec()).ok(),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sitemap_gives_the_pages_of_its_own_site() {
        let sitemap = "<urlset><url><loc>https://shop.x/</loc></url><url><loc> https://Shop.x/a </loc></url><url><loc>https://shop.x/a</loc></url>\
            <url><loc>https://other.x/b</loc></url><url><loc>https://shop.x/c?d=1&amp;e=2</loc></url><url><loc>https://shop.x</loc></url></urlset>";
        assert_eq!(pages_of(sitemap, "shop.x", ""), (Some(("https".to_string(), "shop.x".to_string())), vec!["/".to_string(), "/a".to_string()]));
        assert_eq!(pages_of("<loc>http://shop.x:8080/a</loc>", "shop.x", "").0, Some(("http".to_string(), "shop.x:8080".to_string())));
        assert!(pages_of("<sitemapindex><sitemap><loc>https://shop.x/s</loc></sitemap></sitemapindex>", "shop.x", "").1.is_empty());
        assert!(pages_of("not found", "shop.x", "").1.is_empty());
        let many: String = (0..PAGES + 5).map(|i| format!("<loc>http://shop.x/{i}</loc>")).collect();
        assert_eq!(pages_of(&many, "shop.x", "").1.len(), PAGES);
    }

    #[test]
    fn a_site_shown_under_another_sites_address_is_asked_for_on_its_own_host() {
        let sitemap = "<loc>https://shop.x/de</loc><loc>https://shop.x/de/a</loc><loc>https://shop.x/deals</loc><loc>https://shop.x/</loc>";
        assert_eq!(pages_of(sitemap, "de.shop.x", "shop.x/de"), (Some(("https".to_string(), "de.shop.x".to_string())), vec!["/".to_string(), "/a".to_string()]));
    }

    #[test]
    fn a_site_is_listed_once_it_stands_still() {
        let (mut site, start) = (Site::default(), Instant::now());
        let revision = "r1".to_string();
        assert!(site.is_due(Some(&revision), start));
        assert!(!site.has_settled("r1|f", start), "first seen");
        assert!(site.is_due(Some(&revision), start), "waited for");
        assert!(!site.has_settled("r2|f", start + QUIET), "it moved meanwhile");
        assert!(site.has_settled("r2|f", start + QUIET * 2));
        (site.listed, site.moved, site.looked) = (Some("r2|f".into()), None, Some((Some(revision.clone()), start)));
        assert!(!site.has_settled("r2|f", start + QUIET * 3), "listed already");
        assert!(!site.is_due(Some(&revision), start + QUIET));
        assert!(site.is_due(Some(&"r3".to_string()), start + QUIET) && site.is_due(Some(&revision), start + FULL_CHECK));
        site.left.push_back("/a".into());
        assert!(!site.has_settled("r3|f", start + QUIET * 3) && site.left.is_empty(), "pages of a passed state are not drawn");
    }
}
