//! Asks the storefront backend for a page's PLAN: what the document needs that does not depend on rendering the
//! theme (`IDocumentPlan`), plus the theme render's inputs (`render`: null when the site has no theme), as data (`x-fc-document-plan: 1`). The backend does
//! the resolution (which page, which site, redirects, the unpublished holding page); this side only reads the answer.
//!
//! The plan is asked for over a unix socket only the app user can open (the backend's internal listener); the backend
//! ignores `x-fc-document-plan` on its public port, so a visitor sending it gets the page.
//!
//! The backend answers a plan with 200 and `x-fc-document-plan: 1`. Anything else is the answer the visitor is
//! to get as it stands: a redirect, a 404, the holding page, an error.

use crate::compression::Encoding;
use bytes::Bytes;
use http_body_util::{BodyExt, Full};
use hyper::header::{HeaderMap, HeaderName, HOST};
use hyper::{Request, StatusCode};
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
    /// The generation's plugins that ship a server bundle, in the order its world loads them: what its program is
    /// translated from. None from a backend that does not say, and then this side translates nothing.
    pub plugins: Option<Vec<String>>,
    pub timeout_ms: u64,
    /// The heap ceiling of a Node render host for this site (`ssr_render_memory_mb`); None from a backend that does not say.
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

impl Render {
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
        Ok(Render {
            request,
            renderer: text(&value, "renderer")?,
            generation_token: token,
            generation_signature: text(generation, "signature")?,
            theme_slug: text(generation, "themeSlug")?,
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
/// opening a page (the circle's shared sign-in asks that of `sec-fetch-*`, `purpose` and the user agent). Nothing else
/// is forwarded.
pub const FORWARDED: [&str; 10] = [
    "host", "x-forwarded-host", "x-forwarded-proto", "cookie", "accept-language",
    "sec-fetch-mode", "sec-fetch-dest", "sec-purpose", "purpose", "user-agent",
];

#[derive(Debug)]
pub enum Planned {
    /// The page is to be rendered: its plan, the theme render's inputs, and the headers the backend put on the answer (the site's security headers).
    Document { plan: Value, render: Option<Render>, headers: HeaderMap },
    /// Any other answer, relayed as it is.
    Answer { status: StatusCode, headers: HeaderMap, body: Bytes },
}

pub struct PlanClient {
    socket: PathBuf,
}

impl PlanClient {
    pub fn new(socket: &Path) -> PlanClient {
        PlanClient { socket: socket.to_path_buf() }
    }

    /// `visitor_path` is the path and query the visitor asked for. The backend runs its own proxy rules on it (a redirect
    /// or an answer of its own comes back as `Planned::Answer`) and plans only what resolves to a document.
    pub async fn fetch(&self, visitor_path: &str, visitor: &HeaderMap, encoding: Encoding) -> Result<Planned, String> {
        let (head, body) = self.ask("1", visitor_path, visitor, encoding).await?;
        let is_plan = head.status == StatusCode::OK && head.headers.get("x-fc-document-plan").and_then(|v| v.to_str().ok()) == Some("1");
        if !is_plan {
            return Ok(Planned::Answer { status: head.status, headers: head.headers, body });
        }
        let (plan, render) = parse_plan(&body)?;
        Ok(Planned::Document { plan, render, headers: head.headers })
    }

    /// The key the backend would cache this visitor's document under (None: it may not be served from a cache) and the
    /// site's security headers, which every answer, cached or not, leaves with. Cheap: nothing is resolved or rendered.
    /// `Ok(None)` when the backend answered something else, which the visitor is then to get from the backend itself.
    pub async fn cache_key(&self, visitor_path: &str, visitor: &HeaderMap, encoding: Encoding) -> Result<Option<(Option<String>, HeaderMap)>, String> {
        let (head, body) = self.ask("key", visitor_path, visitor, encoding).await?;
        if head.status != StatusCode::OK || head.headers.get("x-fc-document-plan").and_then(|v| v.to_str().ok()) != Some("key") {
            return Ok(None);
        }
        let parsed: Value = serde_json::from_slice(&body).map_err(|e| format!("plan: not JSON: {e}"))?;
        let key = match parsed.get("cacheKey") {
            Some(Value::Null) => None,
            Some(Value::String(key)) => Some(key.clone()),
            _ => return Err("plan: the answer has no cacheKey".into()),
        };
        Ok(Some((key, head.headers)))
    }

    /// The visitor's `Accept-Encoding` is never forwarded: the encoding is negotiated once, here, and the backend is told
    /// that one, so the key it gives and the body this side stores agree whatever bytes the header held.
    async fn ask(&self, kind: &str, visitor_path: &str, visitor: &HeaderMap, encoding: Encoding) -> Result<(hyper::http::response::Parts, Bytes), String> {
        let uri = visitor_path.to_string();
        let mut request = Request::builder().method("GET").uri(uri).header("x-fc-document-plan", kind).header("accept-encoding", encoding.canonical());
        for name in FORWARDED {
            let name = HeaderName::from_static(name);
            if let Some(value) = visitor.get(&name) {
                request = request.header(&name, value);
            }
        }
        if !visitor.contains_key(HOST) {
            return Err("plan: the request names no host, so no site".into());
        }
        let answer = crate::unix_http::send(&self.socket, request.body(Full::new(Bytes::new())).map_err(|e| e.to_string())?).await.map_err(|e| format!("plan: backend unreachable: {e}"))?;
        let (head, body) = answer.into_parts();
        let body = body.collect().await.map_err(|e| format!("plan: backend answer cut off: {e}"))?.to_bytes();
        Ok((head, body))
    }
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
    use hyper::server::conn::http1;
    use hyper::service::service_fn;
    use hyper_util::rt::TokioIo;
    use hyper::Response;
        use std::sync::{Arc, Mutex};
    use tokio::net::UnixListener;

    type Seen = Arc<Mutex<Vec<(String, HeaderMap)>>>;

    /// A backend that answers by path: what a plan looks like, a redirect, a miss.
    async fn backend() -> (PathBuf, Seen) {
        let dir = std::env::temp_dir().join(format!("plan-test-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let address = dir.join("plan.sock");
        let listener = UnixListener::bind(&address).unwrap();
        let seen: Seen = Arc::new(Mutex::new(Vec::new()));
        let record = seen.clone();
        tokio::spawn(async move {
            loop {
                let (stream, _) = listener.accept().await.unwrap();
                let record = record.clone();
                tokio::spawn(async move {
                    let service = service_fn(move |request: Request<hyper::body::Incoming>| {
                        let record = record.clone();
                        async move {
                            let path = request.uri().path_and_query().unwrap().as_str().to_string();
                            record.lock().unwrap().push((path.clone(), request.headers().clone()));
                            let answer = match path.split('?').next().unwrap() {
                                "/" | "/about" => Response::builder().status(200).header("x-fc-document-plan", "1").header("x-frame-options", "DENY")
                                    .body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":200,"locale":"en"},"render":{"request":{"locale":"en"},"renderer":"native","generation":{"token":"0123456789ab","signature":"s1","themeSlug":"shop"},"timeoutMs":10000}}"#))).unwrap(),
                                "/gone" => Response::builder().status(200).header("x-fc-document-plan", "1")
                                    .body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":410},"render":null}"#))).unwrap(),
                                "/old" => Response::builder().status(301).header("location", "/new").body(http_body_util::Full::new(Bytes::new())).unwrap(),
                                "/norender" => Response::builder().status(200).header("x-fc-document-plan", "1").body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":200}}"#))).unwrap(),
                                "/evil" => Response::builder().status(200).header("x-fc-document-plan", "1")
                                    .body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":200},"render":{"request":{},"renderer":"native","generation":{"token":"../../etc","signature":"s","themeSlug":"shop"},"timeoutMs":1}}"#))).unwrap(),
                                "/broken" => Response::builder().status(200).header("x-fc-document-plan", "1").body(http_body_util::Full::new(Bytes::from("{}"))).unwrap(),
                                _ => Response::builder().status(503).body(http_body_util::Full::new(Bytes::from("holding"))).unwrap(),
                            };
                            Ok::<_, std::convert::Infallible>(answer)
                        }
                    });
                    let _ = http1::Builder::new().serve_connection(TokioIo::new(stream), service).await;
                });
            }
        });
        (address, seen)
    }

    fn visitor() -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("host", "shop.example".parse().unwrap());
        headers.insert("cookie", "a=b".parse().unwrap());
        headers.insert("user-agent", "secret-agent".parse().unwrap());
        headers.insert("referer", "https://elsewhere.example/".parse().unwrap());
        headers
    }

    #[tokio::test]
    async fn a_plan_comes_back_as_data_with_the_headers_the_backend_put_on_it() {
        let (address, seen) = backend().await;
        let client = PlanClient::new(&address);
        match client.fetch("/", &visitor(), Encoding::Identity).await.unwrap() {
            Planned::Document { plan, render, headers } => {
                assert_eq!(plan["locale"], "en");
                let render = render.expect("the site has a theme");
                assert_eq!(render.request["locale"], "en");
                assert_eq!((render.renderer.as_str(), render.generation_token.as_str(), render.theme_slug.as_str(), render.timeout_ms), ("native", "0123456789ab", "shop", 10000));
                assert_eq!(headers.get("x-frame-options").unwrap(), "DENY");
                assert_eq!(document_status(&plan), StatusCode::OK);
            }
            other => panic!("{other:?}"),
        }
        let (path, headers) = seen.lock().unwrap()[0].clone();
        assert_eq!(path, "/");
        assert_eq!(headers.get("x-fc-document-plan").unwrap(), "1");
        assert_eq!(headers.get("host").unwrap(), "shop.example", "the backend tells the site by the host the visitor used");
        assert_eq!(headers.get("cookie").unwrap(), "a=b");
        assert_eq!(headers.get("user-agent").unwrap(), "secret-agent", "the shared sign-in asks whether a person opened the page");
        assert!(headers.get("referer").is_none(), "only what decides the site and the visitor is forwarded");
        client.fetch("/about?x=1", &visitor(), Encoding::Identity).await.unwrap();
        assert_eq!(seen.lock().unwrap()[1].0, "/about?x=1");
        // The visitor's own Accept-Encoding, odd or not even text, never reaches the backend: it is told the negotiated one.
        let mut odd = visitor();
        odd.insert("accept-encoding", hyper::header::HeaderValue::from_bytes(&[0xff, b'b', b'r']).unwrap());
        client.fetch("/", &odd, Encoding::Gzip).await.unwrap();
        assert_eq!(seen.lock().unwrap()[2].1.get("accept-encoding").unwrap(), "gzip");
        client.cache_key("/", &odd, Encoding::Identity).await.ok();
        assert_eq!(seen.lock().unwrap()[3].1.get("accept-encoding").unwrap(), "identity");
    }

    #[tokio::test]
    async fn a_redirect_a_holding_page_and_a_gone_page_are_what_the_backend_said() {
        let (address, _) = backend().await;
        let client = PlanClient::new(&address);
        match client.fetch("/old", &visitor(), Encoding::Identity).await.unwrap() {
            Planned::Answer { status, headers, .. } => {
                assert_eq!(status, StatusCode::MOVED_PERMANENTLY);
                assert_eq!(headers.get("location").unwrap(), "/new");
            }
            other => panic!("{other:?}"),
        }
        match client.fetch("/anything-else", &visitor(), Encoding::Identity).await.unwrap() {
            Planned::Answer { status, body, .. } => {
                assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
                assert_eq!(&body[..], b"holding");
            }
            other => panic!("{other:?}"),
        }
        match client.fetch("/gone", &visitor(), Encoding::Identity).await.unwrap() {
            Planned::Document { plan, render, .. } => { assert_eq!(document_status(&plan), StatusCode::GONE); assert!(render.is_none(), "no theme, nothing to render"); }
            other => panic!("{other:?}"),
        }
    }

    #[tokio::test]
    async fn an_answer_that_is_not_a_plan_is_an_error_not_a_guess() {
        let (address, _) = backend().await;
        let client = PlanClient::new(&address);
        assert!(client.fetch("/broken", &visitor(), Encoding::Identity).await.unwrap_err().contains("no plan"));
        assert!(client.fetch("/norender", &visitor(), Encoding::Identity).await.unwrap_err().contains("no render"));
        assert!(client.fetch("/evil", &visitor(), Encoding::Identity).await.unwrap_err().contains("not a token"), "a generation is never a path");
        let mut no_host = HeaderMap::new();
        no_host.insert("cookie", "a=b".parse().unwrap());
        assert!(client.fetch("/", &no_host, Encoding::Identity).await.unwrap_err().contains("no host"));
        assert!(PlanClient::new(Path::new("/nonexistent/plan.sock")).fetch("/", &visitor(), Encoding::Identity).await.unwrap_err().contains("unreachable"));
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
        assert_eq!(parsed(with("")).unwrap(), None, "a backend that does not say");
        for bad in [r#","plugins":["../x"]"#, r#","plugins":[".hidden"]"#, r#","plugins":["a/b"]"#, r#","plugins":[""]"#, r#","plugins":[1]"#, r#","plugins":"a""#] {
            assert!(parsed(with(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_program_is_served_only_when_its_translation_left_it_whole() {
        let root = std::env::temp_dir().join(format!("plan-program-{}", std::process::id()));
        let render = Render { request: serde_json::json!({}), renderer: "native".into(), generation_token: "0123456789ab".into(), generation_signature: "s".into(), theme_slug: "shop".into(), plugins: None, timeout_ms: 1, memory_mb: None };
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
