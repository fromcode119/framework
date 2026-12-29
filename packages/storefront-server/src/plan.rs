//! A page's PLAN, as the api answers it: what the document needs that does not depend on rendering the theme
//! (`IDocumentPlan`), plus the theme render's inputs (`render`: null when the site has no theme). The api does the
//! resolution (which page, which site, redirects, the unpublished holding page); this side only reads the answer.

use bytes::Bytes;
use hyper::header::HeaderMap;
use hyper::StatusCode;
use serde_json::Value;
use std::path::{Path, PathBuf};

/// What drawing the theme's markup takes (`IThemeRenderPlan`): the request a render host is sent, which renderer the
/// site uses, and which generation of the world draws it. The program is named by the generation's token, never by a
/// path: this side finds it under its own directory and decides itself whether it can be served (`program`).
#[derive(Debug, Clone, PartialEq)]
pub struct Render {
    pub request: Value,
    pub renderer: String,
    pub generation_token: String,
    pub generation_signature: String,
    pub theme_slug: String,
    /// The site that uploaded the theme; '' for one of the platform's, and from an api that does not say.
    pub theme_owner: String,
    /// The generation's plugins that ship a server bundle, in the order its world loads them: what its program is
    /// translated from. None from an api that does not say, and then this side translates nothing.
    pub plugins: Option<Vec<String>>,
    pub timeout_ms: u64,
    /// The heap ceiling of a Node render host for this site (`ssr_render_memory_mb`); None from an api that does not say.
    pub memory_mb: Option<u64>,
}

/// What a generation's translation left under the program root.
#[derive(Debug, PartialEq)]
pub enum Program {
    /// Translated whole: the program to run.
    Ready(PathBuf),
    /// Translated, with parts lyite.js cannot run: never served in place of Node's page.
    Problems,
    /// Not translated (yet), or a translation that left no program.
    Missing,
}

/// The generation a document with no theme's markup is drawn by: no theme and no plugins, under a token no theme's
/// generation has (a token is a hash).
const DOCUMENT_ONLY: &str = "000000000000";
/// How long drawing the document alone may take.
const DOCUMENT_TIMEOUT_MS: u64 = 10_000;

impl Render {
    pub fn document_only() -> Render {
        Render { request: Value::Object(Default::default()), renderer: "native".into(), generation_token: DOCUMENT_ONLY.into(), generation_signature: "the document alone".into(), theme_slug: String::new(), theme_owner: String::new(), plugins: Some(Vec::new()), timeout_ms: DOCUMENT_TIMEOUT_MS, memory_mb: None }
    }

    /// What names the generation and bounds its host, without the page asked for.
    pub fn without_request(&self) -> Render {
        Render {
            request: Value::Null,
            renderer: self.renderer.clone(),
            generation_token: self.generation_token.clone(),
            generation_signature: self.generation_signature.clone(),
            theme_slug: self.theme_slug.clone(),
            theme_owner: self.theme_owner.clone(),
            plugins: self.plugins.clone(),
            timeout_ms: self.timeout_ms,
            memory_mb: self.memory_mb,
        }
    }

    pub fn is_document_only(&self) -> bool {
        self.generation_token == DOCUMENT_ONLY
    }

    /// A generation token is twelve lowercase hex digits (`ThemeSsrGeneration.token`); nothing else names a directory.
    fn is_token(token: &str) -> bool {
        token.len() == 12 && token.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    }

    /// A theme's or plugin's slug, as it names a directory under the themes or plugins directory: nothing that could
    /// lead out of it.
    pub fn is_slug(slug: &str) -> bool {
        !slug.is_empty() && !slug.starts_with('.') && slug.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    }

    /// The generation's program under `root`. A translation writes `problems.json` (what lyite.js cannot run, a JSON
    /// list) beside `program.json`; only a program with an empty list is served, as `ProgramProblems` reads it in Node.
    pub fn program(&self, root: &Path) -> Program {
        let dir = root.join(&self.generation_token);
        let problems = std::fs::read(dir.join("problems.json")).ok().and_then(|bytes| serde_json::from_slice::<Vec<Value>>(&bytes).ok());
        let program = dir.join("program.json");
        match problems {
            Some(problems) if !problems.is_empty() => Program::Problems,
            Some(_) if program.is_file() => Program::Ready(program),
            _ => Program::Missing,
        }
    }

    /// The site the page belongs to, as its render request's config names it ('' for an install with no site id).
    pub fn site_id(&self) -> String {
        match self.request.get("config").and_then(|c| c.get("site")).and_then(|s| s.get("id")) {
            Some(Value::String(id)) => id.clone(),
            Some(Value::Number(id)) => id.to_string(),
            _ => String::new(),
        }
    }

    /// Takes the request out of `value` rather than copying it: it is most of the answer.
    fn from_json(mut value: Value) -> Result<Render, String> {
        let text = |v: &Value, key: &str| v.get(key).and_then(Value::as_str).map(str::to_string).ok_or_else(|| format!("plan: render has no {key}"));
        let request = value.get_mut("request").filter(|v| v.is_object()).map(Value::take).ok_or("plan: render has no request")?;
        let generation = value.get("generation").ok_or("plan: render has no generation")?;
        let token = text(generation, "token")?;
        if !Render::is_token(&token) {
            return Err("plan: render names a generation that is not a token".into());
        }
        let theme_owner = generation.get("themeOwner").and_then(Value::as_str).unwrap_or_default().to_string();
        if !theme_owner.is_empty() && !crate::theme_location::is_owner(&theme_owner) {
            return Err("plan: render names a theme's site that is not a site id".into());
        }
        Ok(Render {
            request,
            renderer: text(&value, "renderer")?,
            generation_token: token,
            generation_signature: text(generation, "signature")?,
            theme_slug: text(generation, "themeSlug")?,
            theme_owner,
            plugins: match generation.get("plugins") {
                None | Some(Value::Null) => None,
                Some(Value::Array(list)) => Some(
                    list.iter()
                        .map(|slug| slug.as_str().filter(|s| Render::is_slug(s)).map(str::to_string).ok_or("plan: render names a plugin that is not a slug"))
                        .collect::<Result<Vec<_>, _>>()?,
                ),
                Some(_) => return Err("plan: render's plugins are not a list".into()),
            },
            timeout_ms: value.get("timeoutMs").and_then(Value::as_u64).ok_or("plan: render has no timeoutMs")?,
            memory_mb: value.get("memoryMb").and_then(Value::as_u64).filter(|mb| *mb > 0),
        })
    }
}

/// The request headers that decide which site and which visitor a plan is for, and whether the request is a person
/// opening a page (the circle's shared sign-in asks that of `sec-fetch-*`, `purpose` and the user agent), and in which
/// format it gets the page (`accept` and the user agent: `DocumentFormat`). Nothing else is forwarded.
pub const FORWARDED: [&str; 11] = [
    "host", "x-forwarded-host", "x-forwarded-proto", "cookie", "accept-language",
    "sec-fetch-mode", "sec-fetch-dest", "sec-purpose", "purpose", "user-agent", "accept",
];

/// The site's dictionary of translations, about a megabyte that seldom changes: its text under the name the api gave it,
/// made of its content, so one name is always one text.
#[derive(Debug, Clone, PartialEq)]
pub struct Dictionary {
    pub name: String,
    pub text: Bytes,
}

/// A page to be drawn: its plan, the theme render's inputs, and the headers the document leaves with (the site's
/// security headers).
#[derive(Debug)]
pub struct Planned {
    pub plan: Value,
    pub render: Option<Render>,
    /// The translations of a plan that names them instead of carrying them; None when the plan carries its own.
    pub dictionary: Option<Dictionary>,
    pub headers: HeaderMap,
    /// The api decided this request gets the page as Markdown (`DocumentFormat`): an AI agent, on a site that offers it.
    pub markdown: bool,
}

/// Render request fields the api sends only in the plan, and the plan's name for each.
const PLAN_COPIES: [(&str, &str); 2] = [("serverTranslations", "translations"), ("config", "frontend")];

/// A plan answer's `plan` and `render`, from whichever side planned it; anything malformed is an error, never a guess.
pub fn parse_plan(body: &[u8]) -> Result<(Value, Option<Render>), String> {
    plan_parts(serde_json::from_slice(body).map_err(|e| format!("plan: not JSON: {e}"))?)
}

/// The plan and the render of an answer already parsed: an answer is read once, however many parts are taken from it.
pub fn plan_parts(mut parsed: Value) -> Result<(Value, Option<Render>), String> {
    let plan = parsed.get_mut("plan").map(Value::take).filter(|v| v.is_object()).ok_or("plan: the answer has no plan")?;
    // `render` is null for a site with no theme; absent is a malformed answer.
    let mut render = match parsed.get_mut("render").map(Value::take) {
        Some(Value::Null) => None,
        Some(value) => Some(Render::from_json(value)?),
        None => return Err("plan: the answer has no render".into()),
    };
    // The api sends the parts the render shares with the plan once, in the plan (`StorefrontDocumentPlanning.PLAN_COPIES`).
    if let Some(request) = render.as_mut().and_then(|r| r.request.as_object_mut()) {
        for (field, plan_field) in PLAN_COPIES {
            if !request.contains_key(field) {
                if let Some(value) = plan.get(plan_field) {
                    request.insert(field.to_string(), value.clone());
                }
            }
        }
    }
    Ok((plan, render))
}

/// The status the document is to be answered with: the plan's own (200 when it names none).
pub fn document_status(plan: &Value) -> StatusCode {
    plan.get("status").and_then(Value::as_u64).and_then(|s| StatusCode::from_u16(s as u16).ok()).unwrap_or(StatusCode::OK)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plan_comes_with_its_render_or_none_for_a_site_with_no_theme_and_anything_else_is_an_error() {
        let (plan, render) = parse_plan(br#"{"plan":{"status":200,"locale":"en"},"render":{"request":{"locale":"en"},"renderer":"native","generation":{"token":"0123456789ab","signature":"s1","themeSlug":"shop"},"timeoutMs":10000}}"#).unwrap();
        let render = render.expect("the site has a theme");
        assert_eq!((plan["locale"].as_str(), render.renderer.as_str(), render.generation_token.as_str(), render.theme_slug.as_str(), render.timeout_ms), (Some("en"), "native", "0123456789ab", "shop", 10000));
        let (plan, render) = parse_plan(br#"{"plan":{"status":410},"render":null}"#).unwrap();
        assert_eq!(document_status(&plan), StatusCode::GONE);
        assert!(render.is_none(), "no theme, nothing to render");
        assert!(parse_plan(b"{}").unwrap_err().contains("no plan"));
        assert!(parse_plan(br#"{"plan":{"status":200}}"#).unwrap_err().contains("no render"));
        let evil = br#"{"plan":{},"render":{"request":{},"renderer":"native","generation":{"token":"../../etc","signature":"s","themeSlug":"shop"},"timeoutMs":1}}"#;
        assert!(parse_plan(evil).unwrap_err().contains("not a token"), "a generation is never a path");
    }

    #[test]
    fn a_render_request_takes_back_what_the_plan_carries_for_it() {
        let body = br#"{"plan":{"translations":{"a":"b"},"frontend":{"c":1}},"render":{"request":{"config":{"own":true}},"renderer":"native","timeoutMs":1,"generation":{"token":"0123456789ab","signature":"s","themeSlug":"shop"}}}"#;
        let (plan, render) = parse_plan(body).unwrap();
        let request = render.unwrap().request;
        assert_eq!(request["serverTranslations"], serde_json::json!({"a": "b"}), "sent once, in the plan");
        assert_eq!(request["config"], serde_json::json!({"own": true}), "a part of its own stays its own");
        assert_eq!(plan["translations"], serde_json::json!({"a": "b"}));
    }

    #[test]
    fn the_generations_plugins_are_slugs_in_load_order_or_nothing_is_translated() {
        let with = |plugins: &str| format!(r#"{{"plan":{{}},"render":{{"request":{{}},"renderer":"native","timeoutMs":1,"generation":{{"token":"0123456789ab","signature":"s","themeSlug":"shop"{plugins}}}}}}}"#);
        let parsed = |body: String| parse_plan(body.as_bytes()).map(|(_, render)| render.unwrap().plugins);
        assert_eq!(parsed(with(r#","plugins":["b-two","a_one"]"#)).unwrap(), Some(vec!["b-two".to_string(), "a_one".to_string()]), "kept in the order given");
        assert_eq!(parsed(with("")).unwrap(), None, "an api that does not say");
        for bad in [r#","plugins":["../x"]"#, r#","plugins":[".hidden"]"#, r#","plugins":["a/b"]"#, r#","plugins":[""]"#, r#","plugins":[1]"#, r#","plugins":"a""#] {
            assert!(parsed(with(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_program_is_served_only_when_its_translation_left_it_whole() {
        let root = std::env::temp_dir().join(format!("plan-program-{}", std::process::id()));
        let render = Render { request: serde_json::json!({}), renderer: "native".into(), generation_token: "0123456789ab".into(), generation_signature: "s".into(), theme_slug: "shop".into(), theme_owner: String::new(), plugins: None, timeout_ms: 1, memory_mb: None };
        let dir = root.join("0123456789ab");
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(render.program(&root), Program::Missing);
        std::fs::write(dir.join("program.json"), "{}").unwrap();
        assert_eq!(render.program(&root), Program::Missing, "a program without its problem list is still being written");
        std::fs::write(dir.join("problems.json"), r#"["Intl.supportedValuesOf is not implemented"]"#).unwrap();
        assert_eq!(render.program(&root), Program::Problems);
        std::fs::write(dir.join("problems.json"), "[]").unwrap();
        assert_eq!(render.program(&root), Program::Ready(dir.join("program.json")));
        std::fs::remove_dir_all(&root).unwrap();
    }
}
