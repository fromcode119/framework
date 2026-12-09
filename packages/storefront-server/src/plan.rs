//! Asks the storefront backend for a page's PLAN: what the document needs that does not depend on rendering the
//! theme (`IDocumentPlan`), plus the theme render's inputs (`render`: null when the site has no theme), as data (`x-fc-document-plan: 1`). The backend does
//! the resolution (which page, which site, redirects, the unpublished holding page); this side only reads the answer.
//!
//! The backend answers a plan with 200 and `x-fc-document-plan: 1`. Anything else is the answer the visitor is
//! to get as it stands: a redirect, a 404, the holding page, an error.

use bytes::Bytes;
use http_body_util::{BodyExt, Empty};
use hyper::header::{HeaderMap, HeaderName, HOST};
use hyper::{Request, StatusCode, Uri};
use hyper_util::client::legacy::{connect::HttpConnector, Client};
use hyper_util::rt::TokioExecutor;
use serde_json::Value;

/// What drawing the theme's markup takes (`IThemeRenderPlan`): the request a render host is sent, which renderer the
/// site uses, which generation of the world draws it, and the translated program when one exists.
#[derive(Debug, Clone, PartialEq)]
pub struct Render {
    pub request: Value,
    pub renderer: String,
    pub generation_token: String,
    pub generation_signature: String,
    pub theme_slug: String,
    pub timeout_ms: u64,
    pub program: Option<String>,
    pub problems: Vec<String>,
}

impl Render {
    fn from_json(value: &Value) -> Result<Render, String> {
        let text = |v: &Value, key: &str| v.get(key).and_then(Value::as_str).map(str::to_string).ok_or_else(|| format!("plan: render has no {key}"));
        let generation = value.get("generation").ok_or("plan: render has no generation")?;
        Ok(Render {
            request: value.get("request").filter(|v| v.is_object()).cloned().ok_or("plan: render has no request")?,
            renderer: text(value, "renderer")?,
            generation_token: text(generation, "token")?,
            generation_signature: text(generation, "signature")?,
            theme_slug: text(generation, "themeSlug")?,
            timeout_ms: value.get("timeoutMs").and_then(Value::as_u64).ok_or("plan: render has no timeoutMs")?,
            program: value.get("program").and_then(Value::as_str).map(str::to_string),
            problems: value.get("problems").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default(),
        })
    }
}

/// The request headers that decide which site and which visitor a plan is for. Nothing else is forwarded.
const FORWARDED: [&str; 6] = ["host", "x-forwarded-host", "x-forwarded-proto", "cookie", "accept-encoding", "accept-language"];

#[derive(Debug)]
pub enum Planned {
    /// The page is to be rendered: its plan, the theme render's inputs, and the headers the backend put on the answer (the site's security headers).
    Document { plan: Value, render: Option<Render>, headers: HeaderMap },
    /// Any other answer, relayed as it is.
    Answer { status: StatusCode, headers: HeaderMap, body: Bytes },
}

pub struct PlanClient {
    address: String,
    client: Client<HttpConnector, Empty<Bytes>>,
}

impl PlanClient {
    pub fn new(address: &str) -> PlanClient {
        PlanClient { address: address.to_string(), client: Client::builder(TokioExecutor::new()).build(HttpConnector::new()) }
    }

    /// `document_path` is the path under `/fc-document` with its query, as the backend resolves it (`/` for the home page).
    pub async fn fetch(&self, document_path: &str, visitor: &HeaderMap) -> Result<Planned, String> {
        let suffix = if document_path == "/" { String::new() } else { document_path.to_string() };
        let (path, query) = suffix.split_once('?').map(|(p, q)| (p.to_string(), format!("?{q}"))).unwrap_or((suffix, String::new()));
        let uri: Uri = format!("http://{}/fc-document{}{}", self.address, path, query).parse().map_err(|e| format!("plan: bad path {document_path:?}: {e}"))?;
        let mut request = Request::builder().method("GET").uri(uri).header("x-fc-document-plan", "1");
        for name in FORWARDED {
            let name = HeaderName::from_static(name);
            if let Some(value) = visitor.get(&name) {
                request = request.header(&name, value);
            }
        }
        if !visitor.contains_key(HOST) {
            return Err("plan: the request names no host, so no site".into());
        }
        let answer = self.client.request(request.body(Empty::new()).map_err(|e| e.to_string())?).await.map_err(|e| format!("plan: backend unreachable: {e}"))?;
        let (head, body) = answer.into_parts();
        let body = body.collect().await.map_err(|e| format!("plan: backend answer cut off: {e}"))?.to_bytes();
        let is_plan = head.status == StatusCode::OK && head.headers.get("x-fc-document-plan").and_then(|v| v.to_str().ok()) == Some("1");
        if !is_plan {
            return Ok(Planned::Answer { status: head.status, headers: head.headers, body });
        }
        let mut parsed: Value = serde_json::from_slice(&body).map_err(|e| format!("plan: not JSON: {e}"))?;
        let plan = parsed.get_mut("plan").map(Value::take).filter(|v| v.is_object()).ok_or("plan: the answer has no plan")?;
        // `render` is null for a site with no theme; absent is a malformed answer.
        let render = match parsed.get("render") {
            Some(Value::Null) => None,
            Some(value) => Some(Render::from_json(value)?),
            None => return Err("plan: the answer has no render".into()),
        };
        Ok(Planned::Document { plan, render, headers: head.headers })
    }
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
    use hyper::Response;
    use hyper_util::rt::TokioIo;
    use std::sync::{Arc, Mutex};
    use tokio::net::TcpListener;

    type Seen = Arc<Mutex<Vec<(String, HeaderMap)>>>;

    /// A backend that answers by path: what a plan looks like, a redirect, a miss.
    async fn backend() -> (String, Seen) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap().to_string();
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
                                "/fc-document" | "/fc-document/about" => Response::builder().status(200).header("x-fc-document-plan", "1").header("x-frame-options", "DENY")
                                    .body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":200,"locale":"en"},"render":{"request":{"locale":"en"},"renderer":"native","generation":{"token":"t1","signature":"s1","themeSlug":"shop"},"timeoutMs":10000,"program":"/tmp/p/program.json","problems":[]}}"#))).unwrap(),
                                "/fc-document/gone" => Response::builder().status(200).header("x-fc-document-plan", "1")
                                    .body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":410},"render":null}"#))).unwrap(),
                                "/fc-document/old" => Response::builder().status(301).header("location", "/new").body(http_body_util::Full::new(Bytes::new())).unwrap(),
                                "/fc-document/norender" => Response::builder().status(200).header("x-fc-document-plan", "1").body(http_body_util::Full::new(Bytes::from(r#"{"plan":{"status":200}}"#))).unwrap(),
                                "/fc-document/broken" => Response::builder().status(200).header("x-fc-document-plan", "1").body(http_body_util::Full::new(Bytes::from("{}"))).unwrap(),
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
        headers
    }

    #[tokio::test]
    async fn a_plan_comes_back_as_data_with_the_headers_the_backend_put_on_it() {
        let (address, seen) = backend().await;
        let client = PlanClient::new(&address);
        match client.fetch("/", &visitor()).await.unwrap() {
            Planned::Document { plan, render, headers } => {
                assert_eq!(plan["locale"], "en");
                let render = render.expect("the site has a theme");
                assert_eq!(render.request["locale"], "en");
                assert_eq!((render.renderer.as_str(), render.generation_token.as_str(), render.theme_slug.as_str(), render.timeout_ms), ("native", "t1", "shop", 10000));
                assert_eq!(render.program.as_deref(), Some("/tmp/p/program.json"));
                assert_eq!(headers.get("x-frame-options").unwrap(), "DENY");
                assert_eq!(document_status(&plan), StatusCode::OK);
            }
            other => panic!("{other:?}"),
        }
        let (path, headers) = seen.lock().unwrap()[0].clone();
        assert_eq!(path, "/fc-document");
        assert_eq!(headers.get("x-fc-document-plan").unwrap(), "1");
        assert_eq!(headers.get("host").unwrap(), "shop.example", "the backend tells the site by the host the visitor used");
        assert_eq!(headers.get("cookie").unwrap(), "a=b");
        assert!(headers.get("user-agent").is_none(), "only what decides the site and the visitor is forwarded");
        client.fetch("/about?x=1", &visitor()).await.unwrap();
        assert_eq!(seen.lock().unwrap()[1].0, "/fc-document/about?x=1");
    }

    #[tokio::test]
    async fn a_redirect_a_holding_page_and_a_gone_page_are_what_the_backend_said() {
        let (address, _) = backend().await;
        let client = PlanClient::new(&address);
        match client.fetch("/old", &visitor()).await.unwrap() {
            Planned::Answer { status, headers, .. } => {
                assert_eq!(status, StatusCode::MOVED_PERMANENTLY);
                assert_eq!(headers.get("location").unwrap(), "/new");
            }
            other => panic!("{other:?}"),
        }
        match client.fetch("/anything-else", &visitor()).await.unwrap() {
            Planned::Answer { status, body, .. } => {
                assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
                assert_eq!(&body[..], b"holding");
            }
            other => panic!("{other:?}"),
        }
        match client.fetch("/gone", &visitor()).await.unwrap() {
            Planned::Document { plan, render, .. } => { assert_eq!(document_status(&plan), StatusCode::GONE); assert!(render.is_none(), "no theme, nothing to render"); }
            other => panic!("{other:?}"),
        }
    }

    #[tokio::test]
    async fn an_answer_that_is_not_a_plan_is_an_error_not_a_guess() {
        let (address, _) = backend().await;
        let client = PlanClient::new(&address);
        assert!(client.fetch("/broken", &visitor()).await.unwrap_err().contains("no plan"));
        assert!(client.fetch("/norender", &visitor()).await.unwrap_err().contains("no render"));
        let mut no_host = HeaderMap::new();
        no_host.insert("cookie", "a=b".parse().unwrap());
        assert!(client.fetch("/", &no_host).await.unwrap_err().contains("no host"));
        assert!(PlanClient::new("127.0.0.1:1").fetch("/", &visitor()).await.unwrap_err().contains("unreachable"));
    }
}
