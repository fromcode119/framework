//! The opening of a page that is drawn for one visitor: what the page asks for first, its fonts and its stylesheets, sent
//! while the page itself is still being made, so the browser has them read when the page comes.
//!
//! The addresses are the ones the last page at the same address named, kept in memory and nothing else of that page: no
//! text, no title, nothing of the visitor it was drawn for. They are only told ahead (`rel="preload"`): the page that
//! follows names its own, so an address that is no longer right (a release changed the theme) costs one unused file.

use std::collections::HashMap;
use std::sync::Mutex;

/// How many addresses are remembered: a visitor may ask for any, so past this all are forgotten and learnt again.
const ADDRESSES: usize = 512;
/// The most files one opening names; a page that asks for more names the rest itself.
const FILES: usize = 24;
/// The longest address of a file worth remembering.
const HREF: usize = 512;
/// What the page's own data is in: nothing from there on is read.
const DATA: &str = "<script type=\"application/json\"";
pub const DOCTYPE: &str = "<!DOCTYPE html>";

#[derive(Default)]
pub struct Openings {
    known: Mutex<HashMap<(String, String), String>>,
    /// What the last page of each site began with, whichever address it was at.
    last: Mutex<HashMap<String, String>>,
}

impl Openings {
    /// The opening for `path` on the site asked for as `name`. An address no page was drawn at yet begins as the site's
    /// last page did: a site's pages share their stylesheets and fonts. None before the site's first.
    pub fn get(&self, name: &str, path: &str) -> Option<String> {
        let own = self.known.lock().unwrap().get(&(name.to_string(), path.to_string())).cloned();
        own.or_else(|| self.last.lock().unwrap().get(name).cloned())
    }

    /// The page `html` was drawn at `path`.
    pub fn learn(&self, name: &str, path: &str, html: &str) {
        let Some(opening) = opening(html) else { return self.forget(name, path) };
        {
            let mut last = self.last.lock().unwrap();
            // A name is whatever the visitor's request says, so these are bounded as well.
            if last.len() >= ADDRESSES && !last.contains_key(name) {
                last.clear();
            }
            last.insert(name.to_string(), opening.clone());
        }
        let mut known = self.known.lock().unwrap();
        let place = (name.to_string(), path.to_string());
        if known.len() >= ADDRESSES && !known.contains_key(&place) {
            known.clear();
        }
        known.insert(place, opening);
    }

    pub fn forget(&self, name: &str, path: &str) {
        self.last.lock().unwrap().remove(name);
        self.known.lock().unwrap().remove(&(name.to_string(), path.to_string()));
    }
}

/// What goes before the page: the document type and the files its head names, in its order. It opens no `<html>`: the
/// page's own tag, with its language, comes after and is the one the browser takes.
fn opening(html: &str) -> Option<String> {
    let head = &html[..html.find("</head>")?];
    let head = &head[..head.find(DATA).unwrap_or(head.len())];
    let mut links = String::new();
    for tag in head.split("<link ").skip(1).filter_map(|rest| rest.split_once('>')).map(|(tag, _)| format!(" {tag}")).take(FILES * 2) {
        let Some(href) = attribute(&tag, "href").filter(|href| href.starts_with('/') && href.len() <= HREF && !href.contains(['<', '>', ' '])) else { continue };
        match (attribute(&tag, "rel"), attribute(&tag, "as")) {
            (Some("stylesheet"), _) => links.push_str(&format!("<link rel=\"preload\" as=\"style\" href=\"{href}\"/>")),
            (Some("preload"), Some("font")) => links.push_str(&format!("<link rel=\"preload\" as=\"font\" type=\"font/woff2\" crossorigin=\"anonymous\" href=\"{href}\"/>")),
            _ => continue,
        }
        if links.matches("<link ").count() >= FILES {
            break;
        }
    }
    (!links.is_empty()).then(|| format!("{DOCTYPE}{links}"))
}

fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let from = tag.find(&format!(" {name}=\""))? + name.len() + 3;
    tag[from..].split_once('"').map(|(value, _)| value)
}

/// The page as it follows its opening, which carried the document type already.
pub fn after_opening(html: &str) -> &str {
    html.strip_prefix(DOCTYPE).unwrap_or(html)
}

/// What follows an opening when the page turned out to be elsewhere: the browser is sent on to `target`.
pub fn moved(target: &str) -> String {
    let target = target.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;");
    format!("<meta http-equiv=\"refresh\" content=\"0;url={target}\"/>")
}

/// What follows an opening when the page cannot be made now: said in a word, and asked for again shortly, as a 503 with
/// `Retry-After` asks.
pub const UNAVAILABLE: &str = "<meta http-equiv=\"refresh\" content=\"5\"/><title>Service Unavailable</title><p>Service Unavailable</p>";

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = "<!DOCTYPE html><html lang=\"bg\"><head><title>Marta's page</title><link rel=\"icon\" href=\"/favicon.ico\"/><link rel=\"preload\" href=\"/f/a.woff2\" crossorigin=\"anonymous\" as=\"font\" type=\"font/woff2\"/><link rel=\"preload\" as=\"image\" href=\"/logo.webp\"/><link id=\"x\" rel=\"stylesheet\" href=\"/a.css\"/><link data-theme=\"t\" rel=\"stylesheet\" href=\"/b.css?v=1\"/><link rel=\"stylesheet\" href=\"https://else.where/c.css\"/><script type=\"application/json\">{\"x\":\"<link rel=\\\"stylesheet\\\" href=\\\"/marta.css\\\"/>\"}</script><link rel=\"stylesheet\" href=\"/late.css\"/></head><body>Marta<link rel=\"stylesheet\" href=\"/body.css\"/></body></html>";

    #[test]
    fn an_opening_names_the_site_s_files_and_nothing_of_the_page() {
        let openings = Openings::default();
        assert!(openings.get("shop", "/account").is_none());
        openings.learn("shop", "/account", PAGE);
        assert_eq!(
            openings.get("shop", "/account").unwrap(),
            "<!DOCTYPE html><link rel=\"preload\" as=\"font\" type=\"font/woff2\" crossorigin=\"anonymous\" href=\"/f/a.woff2\"/><link rel=\"preload\" as=\"style\" href=\"/a.css\"/><link rel=\"preload\" as=\"style\" href=\"/b.css?v=1\"/>"
        );
        assert!(openings.get("other", "/account").is_none(), "another site is another opening");
        assert_eq!(openings.get("shop", "/account/orders"), openings.get("shop", "/account"), "an address not drawn yet begins as the site's last page");
        openings.learn("shop", "/account", "<!DOCTYPE html><html><head></head><body></body></html>");
        assert!(openings.get("shop", "/account").is_none(), "a page that names no files has no opening");
    }

    #[test]
    fn addresses_anyone_can_make_up_do_not_add_up() {
        let openings = Openings::default();
        for i in 0..ADDRESSES * 3 {
            openings.learn("shop", &format!("/{i}"), PAGE);
            openings.learn(&format!("shop-{i}"), "/", PAGE);
        }
        assert!(openings.known.lock().unwrap().len() <= ADDRESSES && openings.last.lock().unwrap().len() <= ADDRESSES);
    }

    #[test]
    fn what_follows_an_opening_is_the_page_without_its_type_or_where_it_went() {
        assert!(after_opening(PAGE).starts_with("<html lang=\"bg\">"));
        assert_eq!(moved("/login?a=1&b=\"><script>"), "<meta http-equiv=\"refresh\" content=\"0;url=/login?a=1&amp;b=&quot;>&lt;script>\"/>");
    }
}
