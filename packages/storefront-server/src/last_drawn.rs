//! What drew the last page asked under each name (the host the visitor asked for), so the guest for the next one can be
//! started before its plan says which it is. A name whose last page was not drawn natively has none.

use crate::plan::Render;
use hyper::header::HeaderMap;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::sync::Mutex;

/// How many names are remembered: a visitor may ask under any name, so past this all are forgotten and learnt again.
const NAMES: usize = 512;

#[derive(Default)]
pub struct LastDrawn {
    names: Mutex<HashMap<String, Render>>,
}

impl LastDrawn {
    /// The name a request asks under: the host a proxy in front says the visitor asked for, else the request's own.
    pub fn name(headers: &HeaderMap) -> String {
        let text = |name: &str| headers.get(name).and_then(|v| v.to_str().ok()).map(|v| v.trim().to_ascii_lowercase()).filter(|v| !v.is_empty());
        text("x-forwarded-host").or_else(|| text("host")).unwrap_or_default()
    }

    /// The last page asked under `name` was drawn by the program of `render`.
    pub fn drew(&self, name: &str, render: &Render) {
        let mut names = self.names.lock().unwrap();
        if names.get(name).is_some_and(|last| last.generation_token == render.generation_token) {
            return;
        }
        if names.len() >= NAMES {
            names.clear();
        }
        names.insert(name.to_string(), without_page(render));
    }

    /// The last page asked under `name` was not drawn by a program.
    pub fn forget(&self, name: &str) {
        self.names.lock().unwrap().remove(name);
    }

    pub fn get(&self, name: &str) -> Option<Render> {
        self.names.lock().unwrap().get(name).cloned()
    }
}

/// `render` with nothing of its page or its visitor: its request holds only what names the generation, the slug and
/// version of the theme and of each plugin (`ProgramWorld.generationOf`).
fn without_page(render: &Render) -> Render {
    let named = |value: Option<&Value>| {
        let mut kept = Map::new();
        for key in ["slug", "version"] {
            if let Some(part) = value.and_then(|v| v.get(key)) {
                kept.insert(key.into(), part.clone());
            }
        }
        Value::Object(kept)
    };
    let config = render.request.get("config");
    let plugins: Vec<Value> = config.and_then(|c| c.get("plugins")).and_then(Value::as_array).into_iter().flatten().map(|plugin| named(Some(plugin))).collect();
    Render {
        request: json!({ "config": { "activeTheme": named(config.and_then(|c| c.get("activeTheme"))), "plugins": plugins } }),
        renderer: render.renderer.clone(),
        generation_token: render.generation_token.clone(),
        generation_signature: render.generation_signature.clone(),
        theme_slug: render.theme_slug.clone(),
        theme_owner: render.theme_owner.clone(),
        plugins: render.plugins.clone(),
        timeout_ms: render.timeout_ms,
        memory_mb: render.memory_mb,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render(token: &str) -> Render {
        let config = json!({ "activeTheme": { "slug": "shop", "version": "1.2.3", "settings": { "a": 1 } }, "plugins": [{ "slug": "forms", "version": "2.0.0", "ui": {} }], "site": { "id": 7 } });
        Render { request: json!({ "config": config, "path": "/account", "user": { "name": "x" } }), renderer: "native".into(), generation_token: token.into(), generation_signature: "s".into(), theme_slug: "shop".into(), theme_owner: String::new(), plugins: Some(vec!["forms".into()]), timeout_ms: 5, memory_mb: None }
    }

    #[test]
    fn what_drew_the_last_page_is_kept_without_the_page_or_its_visitor() {
        let last = LastDrawn::default();
        assert!(last.get("a").is_none());
        last.drew("a", &render("0123456789ab"));
        let kept = last.get("a").unwrap();
        assert_eq!(kept.request, json!({ "config": { "activeTheme": { "slug": "shop", "version": "1.2.3" }, "plugins": [{ "slug": "forms", "version": "2.0.0" }] } }));
        assert_eq!((kept.generation_token.as_str(), kept.timeout_ms), ("0123456789ab", 5));
        assert!(last.get("b").is_none(), "another name is another site");
        last.drew("a", &render("ba9876543210"));
        assert_eq!(last.get("a").unwrap().generation_token, "ba9876543210", "a release moves the site on");
        last.forget("a");
        assert!(last.get("a").is_none());
    }

    #[test]
    fn names_anyone_can_make_up_do_not_add_up() {
        let last = LastDrawn::default();
        for i in 0..NAMES * 3 {
            last.drew(&format!("{i}.example"), &render("0123456789ab"));
        }
        assert!(last.names.lock().unwrap().len() <= NAMES);
    }

    #[test]
    fn a_site_has_one_name_whether_a_proxy_says_its_host_or_the_request_does() {
        let mut headers = HeaderMap::new();
        headers.insert("host", "Shop.Example".parse().unwrap());
        assert_eq!(LastDrawn::name(&headers), "shop.example");
        headers.insert("host", "front:3000".parse().unwrap());
        headers.insert("x-forwarded-host", "shop.example".parse().unwrap());
        assert_eq!(LastDrawn::name(&headers), "shop.example");
        assert_eq!(LastDrawn::name(&HeaderMap::new()), "");
    }
}
