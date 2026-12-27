//! Asks the api for a page's plan (`POST /internal/document-plan`): the api plans a document in its own process.
//!
//! The api answers a document with 200 and `x-fc-document-plan` (`1` for a plan, `key` for a cache key), the headers
//! the document leaves with in the body; an address that is no document to draw (a redirect, a 400, the holding page,
//! a miss) with `x-fc-document-plan: answer` and the answer the visitor is to get (`VisitorAnswer`); and 204 for an
//! address that is no page at all.
//!
//! Where the api is and how it is authenticated is given by `config`.

use crate::api_connections::{ApiConnections, Reading};
use crate::compression::Encoding;
use crate::plan::{plan_parts, Dictionary, Planned, FORWARDED};
use crate::visitor_answer::VisitorAnswer;
use bytes::Bytes;
use http_body_util::Full;
use hyper::header::{HeaderMap, HeaderName, HeaderValue, HOST};
use hyper::{Request, StatusCode};
use serde_json::{Map, Value};
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::Duration;

/// How long a plan may take before the visitor is told the site cannot be reached.
const TIMEOUT: Duration = Duration::from_secs(10);
/// How many dictionaries are held (one per site and language in use), the least recently used forgotten first.
const DICTIONARIES: usize = 16;

/// What the api said about an address.
#[derive(Debug)]
pub enum ApiOutcome<T> {
    /// A document: its plan or its cache key, as asked.
    Document(T),
    /// What the visitor is to get as it stands.
    Answer(VisitorAnswer),
    /// No page here.
    Declined,
}

impl<T> ApiOutcome<T> {
    /// The same outcome with the document mapped.
    pub fn map<U>(self, f: impl FnOnce(T) -> U) -> ApiOutcome<U> {
        match self {
            ApiOutcome::Document(document) => ApiOutcome::Document(f(document)),
            ApiOutcome::Answer(answer) => ApiOutcome::Answer(answer),
            ApiOutcome::Declined => ApiOutcome::Declined,
        }
    }
}

/// What the api says first about a request: the key a kept copy would be under, or — for a request no copy may serve —
/// the plan itself, so a page that is drawn every time costs one call and one pass of the proxy rules, not two.
pub enum Keyed {
    /// The key (None: never from a cache) and the headers the document leaves with.
    Key { key: Option<String>, headers: HeaderMap, markdown: bool },
    /// The plan of a document no cache may serve.
    Planned(Planned),
    /// Such a document, certain but not planned yet (`rest`).
    Opened(Opened),
}

/// A page the api has decided is there, with the headers it leaves with, while its plan is still on its way.
pub struct Opened {
    pub headers: HeaderMap,
    reading: Reading,
    /// The dictionaries the call said are held.
    held: Vec<Dictionary>,
}

/// Why a call brought nothing.
#[derive(Debug)]
pub enum Failed {
    /// The api could not be reached, gave no answer in time or failed itself.
    Away(String),
    /// It is there, and its answer is no page of this site.
    Refused(String),
}

impl From<String> for Failed {
    fn from(why: String) -> Failed {
        Failed::Refused(why)
    }
}

impl From<&str> for Failed {
    fn from(why: &str) -> Failed {
        Failed::Refused(why.into())
    }
}

impl From<Failed> for String {
    fn from(failed: Failed) -> String {
        failed.to_string()
    }
}

impl std::fmt::Display for Failed {
    fn fmt(&self, to: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let (Failed::Away(why) | Failed::Refused(why)) = self;
        to.write_str(why)
    }
}

/// What a call comes back with first.
enum Said {
    Whole(ApiOutcome<(&'static str, Bytes)>),
    Opened(HeaderMap, Reading),
}

pub struct ApiPlans {
    connections: ApiConnections,
    /// The endpoint's path on the api.
    path: String,
    /// What authenticates this caller (the internal secret header).
    headers: Vec<(HeaderName, HeaderValue)>,
    /// The dictionaries the api has sent, by name: it is told which, and sends only the name of one held here.
    dictionaries: Mutex<Vec<Dictionary>>,
}

impl ApiPlans {
    /// `url` is the endpoint (`http://host:port/path`); `headers` are sent with every call. Only plain http: the api is
    /// on the private network beside this process.
    pub fn new(url: &str, headers: &Map<String, Value>) -> Result<ApiPlans, String> {
        let rest = url.strip_prefix("http://").ok_or_else(|| format!("plan api: {url} is not an http:// address"))?;
        let (authority, path) = rest.split_at(rest.find('/').ok_or_else(|| format!("plan api: {url} names no path"))?);
        if authority.is_empty() {
            return Err(format!("plan api: {url} names no host"));
        }
        let authority = if authority.contains(':') { authority.to_string() } else { format!("{authority}:80") };
        let mut sent = Vec::new();
        for (name, value) in headers {
            let value = value.as_str().ok_or_else(|| format!("plan api: header {name} is not text"))?;
            sent.push((HeaderName::from_bytes(name.as_bytes()).map_err(|e| e.to_string())?, HeaderValue::from_str(value).map_err(|e| e.to_string())?));
        }
        Ok(ApiPlans { connections: ApiConnections::new(authority), path: path.to_string(), headers: sent, dictionaries: Mutex::default() })
    }

    /// The key the document is kept under (None: never from a cache) and the headers it leaves with, or what the api
    /// answered instead. `opening`: a page no copy may serve may come back before its plan is ready (`Keyed::Opened`).
    pub async fn cache_key(&self, visitor_path: &str, visitor: &HeaderMap, peer: Option<IpAddr>, encoding: Encoding, opening: bool) -> Result<ApiOutcome<Keyed>, Failed> {
        let held = self.dictionaries.lock().unwrap().clone();
        let (mark, body) = match self.ask("key", visitor_path, visitor, peer, encoding, &held, opening).await? {
            Said::Whole(ApiOutcome::Document(document)) => document,
            Said::Whole(ApiOutcome::Answer(answer)) => return Ok(ApiOutcome::Answer(answer)),
            Said::Whole(ApiOutcome::Declined) => return Ok(ApiOutcome::Declined),
            Said::Opened(headers, reading) => return Ok(ApiOutcome::Document(Keyed::Opened(Opened { headers, reading, held }))),
        };
        let parsed: Value = serde_json::from_slice(&body).map_err(|e| format!("plan api: not JSON: {e}"))?;
        if mark == PLANNED {
            return Ok(ApiOutcome::Document(Keyed::Planned(self.planned(parsed, &held)?)));
        }
        let key = match parsed.get("cacheKey") {
            Some(Value::Null) => None,
            Some(Value::String(key)) => Some(key.clone()),
            _ => return Err("plan api: the answer has no cacheKey".into()),
        };
        Ok(ApiOutcome::Document(Keyed::Key { key, headers: document_headers(&parsed)?, markdown: markdown(&parsed) }))
    }

    /// The page's plan, or what the api answered instead.
    pub async fn fetch(&self, visitor_path: &str, visitor: &HeaderMap, peer: Option<IpAddr>, encoding: Encoding) -> Result<ApiOutcome<Planned>, Failed> {
        let held = self.dictionaries.lock().unwrap().clone();
        let (_, body) = match self.ask("plan", visitor_path, visitor, peer, encoding, &held, false).await? {
            Said::Whole(ApiOutcome::Document(document)) => document,
            Said::Whole(ApiOutcome::Answer(answer)) => return Ok(ApiOutcome::Answer(answer)),
            Said::Whole(ApiOutcome::Declined) => return Ok(ApiOutcome::Declined),
            Said::Opened(..) => return Err("plan api: opened a page nobody asked it to open".into()),
        };
        Ok(ApiOutcome::Document(self.planned(serde_json::from_slice(&body).map_err(|e| format!("plan api: not JSON: {e}"))?, &held)?))
    }

    /// The plan of a page that was opened, or what the api answered after all.
    pub async fn rest(&self, opened: Opened) -> Result<ApiOutcome<Planned>, String> {
        let body = tokio::time::timeout(TIMEOUT, self.connections.finish(opened.reading)).await.map_err(|_| format!("plan api: no plan in {} ms", TIMEOUT.as_millis()))?.map_err(|e| format!("plan api: {e}"))?;
        let parsed: Value = serde_json::from_slice(&body).map_err(|e| format!("plan api: not JSON: {e}"))?;
        match parsed.get("answer") {
            Some(answer) => Ok(ApiOutcome::Answer(VisitorAnswer::parse(answer)?)),
            None => Ok(ApiOutcome::Document(self.planned(parsed, &opened.held)?)),
        }
    }

    /// A plan answer, read once: its plan, its render, its dictionary and the headers the document leaves with.
    fn planned(&self, mut parsed: Value, held: &[Dictionary]) -> Result<Planned, String> {
        let headers = document_headers(&parsed)?;
        let markdown = markdown(&parsed);
        let dictionary = match parsed.get_mut("dictionary").map(Value::take) {
            None | Some(Value::Null) => None,
            Some(named) => Some(self.dictionary(&named, held)?),
        };
        let (plan, render) = plan_parts(parsed)?;
        Ok(Planned { plan, render, dictionary, headers, markdown })
    }

    /// The dictionary an answer names: the text it carries, or the one `held` when it was asked for.
    fn dictionary(&self, named: &Value, held: &[Dictionary]) -> Result<Dictionary, String> {
        let name = named.get("name").and_then(Value::as_str).filter(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_hexdigit())).ok_or("plan api: the dictionary has no name")?;
        let dictionary = match named.get("value") {
            Some(value) if value.is_object() => Dictionary { name: name.into(), text: Bytes::from(serde_json::to_vec(value).map_err(|e| e.to_string())?) },
            _ => held.iter().find(|d| d.name == name).cloned().ok_or("plan api: the answer names a dictionary it was not told of")?,
        };
        let mut kept = self.dictionaries.lock().unwrap();
        kept.retain(|d| d.name != name);
        if kept.len() >= DICTIONARIES {
            kept.remove(0);
        }
        kept.push(dictionary.clone());
        Ok(dictionary)
    }

    /// One call: the document's mark and body if the api answered a document (for `key`, a key or the plan itself), the
    /// answer if it gave one, a decline, or an error.
    #[allow(clippy::too_many_arguments)]
    async fn ask(&self, kind: &str, visitor_path: &str, visitor: &HeaderMap, peer: Option<IpAddr>, encoding: Encoding, held: &[Dictionary], opening: bool) -> Result<Said, Failed> {
        if !visitor.contains_key(HOST) {
            return Err("plan api: the request names no host, so no site".into());
        }
        let body = serde_json::to_vec(&serde_json::json!({ "kind": kind, "path": visitor_path, "headers": forwarded(visitor, peer, encoding), "dictionaries": held.iter().map(|d| d.name.as_str()).collect::<Vec<_>>(), "opening": opening })).map_err(|e| e.to_string())?;
        let body = Bytes::from(body);
        let request = || {
            let mut request = Request::builder().method("POST").uri(&self.path).header(HOST, self.connections.authority()).header("content-type", "application/json");
            for (name, value) in &self.headers {
                request = request.header(name, value);
            }
            request.body(Full::new(body.clone())).map_err(|e| e.to_string())
        };
        let late = |_| Failed::Away(format!("plan api: no answer in {} ms", TIMEOUT.as_millis()));
        let away = |e: String| Failed::Away(format!("plan api: {e}"));
        let deadline = tokio::time::Instant::now() + TIMEOUT;
        let (head, reading) = tokio::time::timeout_at(deadline, self.connections.begin(request)).await.map_err(late)?.map_err(away)?;
        if opening && head.status == StatusCode::OK && head.headers.get("x-fc-document-plan").is_some_and(|mark| mark == "opened") {
            return Ok(Said::Opened(opened_headers(&head.headers)?, reading));
        }
        let bytes = tokio::time::timeout_at(deadline, self.connections.finish(reading)).await.map_err(late)?.map_err(away)?;
        let marked = head.headers.get("x-fc-document-plan").and_then(|v| v.to_str().ok());
        let said = match head.status {
            StatusCode::NO_CONTENT => ApiOutcome::Declined,
            StatusCode::OK if marked == Some(PLANNED) => ApiOutcome::Document((PLANNED, bytes)),
            StatusCode::OK if kind == "key" && marked == Some(KEYED) => ApiOutcome::Document((KEYED, bytes)),
            StatusCode::OK if marked == Some("answer") => {
                let parsed: Value = serde_json::from_slice(&bytes).map_err(|e| format!("plan api: not JSON: {e}"))?;
                ApiOutcome::Answer(VisitorAnswer::parse(parsed.get("answer").ok_or("plan api: the answer has no answer")?)?)
            }
            status if status.is_server_error() => return Err(Failed::Away(format!("plan api: answered {status}"))),
            status => return Err(format!("plan api: answered {status}").into()),
        };
        Ok(Said::Whole(said))
    }
}

/// The mark of an answer that is a document's plan.
const PLANNED: &str = "1";
/// The mark of an answer that is only a document's cache key.
const KEYED: &str = "key";

/// Whether the api decided this request gets the page as Markdown; absent is the page.
fn markdown(parsed: &Value) -> bool {
    parsed.get("markdown").and_then(Value::as_bool) == Some(true)
}

/// The visitor's request as the api is to read it: the headers that decide the site and the visitor, the encoding
/// negotiated here, and the proxy chain with this hop's peer appended, as any proxy appends it.
fn forwarded(visitor: &HeaderMap, peer: Option<IpAddr>, encoding: Encoding) -> Map<String, Value> {
    let mut headers = Map::new();
    for name in FORWARDED {
        if let Some(value) = visitor.get(name).and_then(|v| v.to_str().ok()) {
            headers.insert(name.to_string(), Value::String(value.to_string()));
        }
    }
    headers.insert("accept-encoding".into(), Value::String(encoding.canonical().to_string()));
    let chain: Vec<String> = visitor.get_all("x-forwarded-for").iter().filter_map(|v| v.to_str().ok()).map(str::to_string).chain(peer.map(|p| p.to_canonical().to_string())).collect();
    if !chain.is_empty() {
        headers.insert("x-forwarded-for".into(), Value::String(chain.join(", ")));
    }
    headers
}

/// The document's headers on an answer that was opened: their JSON, in hex.
fn opened_headers(head: &HeaderMap) -> Result<HeaderMap, String> {
    let hex = head.get("x-fc-document-headers").and_then(|v| v.to_str().ok()).ok_or("plan api: an opened page has no headers")?;
    let bytes: Option<Vec<u8>> = (0..hex.len()).step_by(2).map(|at| hex.get(at..at + 2).and_then(|pair| u8::from_str_radix(pair, 16).ok())).collect();
    let headers: Value = bytes.and_then(|bytes| serde_json::from_slice(&bytes).ok()).ok_or("plan api: an opened page's headers are not JSON")?;
    document_headers(&serde_json::json!({ "headers": headers }))
}

/// The `headers` object of an answer, as headers; a name or value that is not a header is an error.
fn document_headers(parsed: &Value) -> Result<HeaderMap, String> {
    let object = parsed.get("headers").and_then(Value::as_object).ok_or("plan api: the answer has no headers")?;
    let mut headers = HeaderMap::new();
    for (name, value) in object {
        let value = value.as_str().ok_or_else(|| format!("plan api: header {name} is not text"))?;
        headers.insert(HeaderName::from_bytes(name.as_bytes()).map_err(|e| e.to_string())?, HeaderValue::from_str(value).map_err(|e| e.to_string())?);
    }
    Ok(headers)
}

#[cfg(test)]
mod tests {
    use super::*;
    use http_body_util::BodyExt;
    use serde_json::json;
    use hyper::server::conn::http1;
    use hyper_util::rt::TokioIo;
    use hyper::service::service_fn;
    use hyper::Response;
    use std::sync::{Arc, Mutex};
    use tokio::net::TcpListener;

    type Seen = Arc<Mutex<Vec<(HeaderMap, Value)>>>;

    /// An api that answers by the asked path: a plan, a key, a decline, a failure.
    async fn api() -> (String, Seen) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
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
                            let headers = request.headers().clone();
                            let body: Value = serde_json::from_slice(&request.into_body().collect().await.unwrap().to_bytes()).unwrap();
                            record.lock().unwrap().push((headers, body.clone()));
                            let answer = |status: u16, mark: &str, text: &str| Response::builder().status(status).header("x-fc-document-plan", mark).header("set-cookie", "fc_csrf=x").body(Full::new(Bytes::from(text.to_string()))).unwrap();
                            let response = match (body["kind"].as_str().unwrap(), body["path"].as_str().unwrap()) {
                                ("key", "/") => answer(200, "key", r#"{"cacheKey":"k1","headers":{"content-security-policy":"default-src 'self'"}}"#),
                                ("key", "/personal") => answer(200, "key", r#"{"cacheKey":null,"headers":{}}"#),
                                ("key", "/drawn-every-time") => answer(200, "1", r#"{"plan":{"status":200},"render":null,"headers":{"content-security-policy":"default-src 'self'"}}"#),
                                ("key", "/opened") => Response::builder().status(200).header("x-fc-document-plan", "opened").header("x-fc-document-headers", "7b22782d61223a2262227d").body(Full::new(Bytes::from(r#"{"plan":{"status":200},"render":null,"headers":{"x-a":"b"}}"#))).unwrap(),
                                ("key", "/opened-badly") => Response::builder().status(200).header("x-fc-document-plan", "opened").header("x-fc-document-headers", "7b2").body(Full::new(Bytes::from("{}"))).unwrap(),
                                ("plan", "/") => answer(200, "1", r#"{"plan":{"status":200},"render":null,"headers":{"content-security-policy":"default-src 'self'"}}"#),
                                ("plan", "/wrong-mark") => answer(200, "key", r#"{"cacheKey":"k"}"#),
                                ("plan", "/broken") => answer(200, "1", r#"{"plan":{"status":200},"render":null}"#),
                                (_, "/old") => answer(200, "answer", r#"{"answer":{"status":308,"headers":{"location":"/new"},"body":"","ownHeadersWin":false}}"#),
                                (_, "/bad-answer") => answer(200, "answer", r#"{"answer":{"status":308}}"#),
                                (_, "/fails") => answer(500, "", "{}"),
                                _ => Response::builder().status(204).body(Full::new(Bytes::new())).unwrap(),
                            };
                            Ok::<_, std::convert::Infallible>(response)
                        }
                    });
                    let _ = http1::Builder::new().serve_connection(TokioIo::new(stream), service).await;
                });
            }
        });
        (format!("http://{address}/api/internal/document-plan"), seen)
    }

    fn plans(url: &str) -> ApiPlans {
        let mut auth = Map::new();
        auth.insert("x-test-secret".into(), Value::String("s3cret".into()));
        ApiPlans::new(url, &auth).unwrap()
    }

    fn visitor() -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("host", "shop.example".parse().unwrap());
        headers.insert("cookie", "a=b".parse().unwrap());
        headers.insert("referer", "https://elsewhere.example/".parse().unwrap());
        headers.insert("x-forwarded-for", "203.0.113.9".parse().unwrap());
        headers.insert("accept-encoding", "br, gzip".parse().unwrap());
        headers
    }

    #[test]
    fn a_dictionary_is_held_by_the_name_it_came_with_and_the_least_recently_used_goes_first() {
        let plans = ApiPlans::new("http://api:3000/plan", &Map::new()).unwrap();
        let held = || plans.dictionaries.lock().unwrap().clone();
        let answer = |dictionary: Value| json!({"plan": {"status": 200}, "render": null, "headers": {}, "markdown": false, "dictionary": dictionary});
        let first = plans.planned(answer(json!({"name": "a0", "value": {"a": "b"}})), &[]).unwrap().dictionary.unwrap();
        assert_eq!(first, Dictionary { name: "a0".into(), text: Bytes::from_static(br#"{"a":"b"}"#) });
        assert_eq!(plans.planned(answer(json!({"name": "a0"})), &held()).unwrap().dictionary, Some(first.clone()), "named alone, the held one");
        assert!(plans.planned(answer(json!({"name": "ff"})), &held()).is_err(), "never drawn without its words");
        assert!(plans.planned(answer(json!({"name": "../a", "value": {}})), &[]).is_err(), "a name is never a path");
        assert_eq!(plans.planned(answer(Value::Null), &held()).unwrap().dictionary, None, "a plan with its own translations");
        for i in 0..DICTIONARIES - 1 {
            plans.planned(answer(json!({"name": format!("b{i:x}"), "value": {}})), &[]).unwrap();
        }
        plans.planned(answer(json!({"name": "a0"})), &held()).unwrap();
        plans.planned(answer(json!({"name": "c0", "value": {}})), &[]).unwrap();
        assert_eq!((held().len(), held().contains(&first), held().iter().any(|d| d.name == "b0")), (DICTIONARIES, true, false));
    }

    #[tokio::test]
    async fn a_document_comes_back_with_the_headers_from_the_body_and_never_the_api_s_own() {
        let (url, seen) = api().await;
        let client = plans(&url);
        let peer: Option<IpAddr> = Some("172.18.0.5".parse().unwrap());
        let ApiOutcome::Document(Keyed::Key { key, headers, markdown }) = client.cache_key("/", &visitor(), peer, Encoding::Gzip, false).await.unwrap() else { panic!("no key") };
        assert_eq!(key.as_deref(), Some("k1"));
        assert!(!markdown, "a key that names no format is the page's");
        assert_eq!(headers.get("content-security-policy").unwrap(), "default-src 'self'");
        assert!(headers.get("set-cookie").is_none(), "the api's own cookie is never the page's");
        match client.fetch("/", &visitor(), peer, Encoding::Gzip).await.unwrap() {
            ApiOutcome::Document(Planned { plan, render, headers, markdown, .. }) => {
                assert!(!markdown, "an answer that names no format is the page");
                assert_eq!(plan["status"], 200);
                assert!(render.is_none());
                assert_eq!(headers.len(), 1);
            }
            other => panic!("{other:?}"),
        }
        let (sent, body) = seen.lock().unwrap()[0].clone();
        assert_eq!(sent.get("x-test-secret").unwrap(), "s3cret");
        assert_eq!(body["kind"], "key");
        assert_eq!(body["headers"]["host"], "shop.example");
        assert_eq!(body["headers"]["cookie"], "a=b");
        assert_eq!(body["headers"]["accept-encoding"], "gzip", "the negotiated encoding, not the visitor's header");
        assert_eq!(body["headers"]["x-forwarded-for"], "203.0.113.9, 172.18.0.5", "the chain, with this hop's peer");
        assert!(body["headers"].get("referer").is_none(), "only what decides the site and the visitor");
        assert!(matches!(client.cache_key("/personal", &visitor(), None, Encoding::Identity, false).await.unwrap(), ApiOutcome::Document(Keyed::Key { key: None, .. })));
    }

    #[tokio::test]
    async fn a_page_no_copy_may_serve_comes_back_planned_from_the_key_call() {
        let (url, seen) = api().await;
        let client = plans(&url);
        match client.cache_key("/drawn-every-time", &visitor(), None, Encoding::Identity, false).await.unwrap() {
            ApiOutcome::Document(Keyed::Planned(Planned { plan, headers, .. })) => {
                assert_eq!(plan["status"], 200);
                assert_eq!(headers.get("content-security-policy").unwrap(), "default-src 'self'");
            }
            _ => panic!("not planned"),
        }
        assert_eq!(seen.lock().unwrap().len(), 1, "one call");
    }

    #[tokio::test]
    async fn a_page_is_opened_with_its_headers_before_its_plan() {
        let (url, _) = api().await;
        let client = plans(&url);
        let ApiOutcome::Document(Keyed::Opened(opened)) = client.cache_key("/opened", &visitor(), None, Encoding::Identity, true).await.unwrap() else { panic!("not opened") };
        assert_eq!((opened.headers.len(), opened.headers.get("x-a").unwrap().to_str().unwrap()), (1, "b"));
        let ApiOutcome::Document(planned) = client.rest(opened).await.unwrap() else { panic!("no plan") };
        assert_eq!(planned.plan["status"], 200);
        assert!(client.cache_key("/opened-badly", &visitor(), None, Encoding::Identity, true).await.is_err());
        assert!(client.cache_key("/opened", &visitor(), None, Encoding::Identity, false).await.is_err(), "only when asked for");
    }

    #[tokio::test]
    async fn an_answer_and_a_decline_are_said_and_anything_else_is_an_error() {
        let (url, _) = api().await;
        let client = plans(&url);
        for outcome in [client.cache_key("/old", &visitor(), None, Encoding::Identity, false).await.unwrap().map(|_| ()), client.fetch("/old", &visitor(), None, Encoding::Identity).await.unwrap().map(|_| ())] {
            match outcome {
                ApiOutcome::Answer(answer) => assert_eq!((answer.status.as_u16(), answer.headers.get("location").unwrap().to_str().unwrap(), answer.own_headers_win), (308, "/new", false)),
                other => panic!("{other:?}"),
            }
        }
        assert!(matches!(client.cache_key("/own-page", &visitor(), None, Encoding::Identity, false).await.unwrap(), ApiOutcome::Declined));
        assert!(matches!(client.fetch("/own-page", &visitor(), None, Encoding::Identity).await.unwrap(), ApiOutcome::Declined));
        assert!(client.fetch("/bad-answer", &visitor(), None, Encoding::Identity).await.unwrap_err().to_string().contains("no headers"));
        assert!(client.fetch("/fails", &visitor(), None, Encoding::Identity).await.unwrap_err().to_string().contains("500"));
        assert!(client.fetch("/wrong-mark", &visitor(), None, Encoding::Identity).await.unwrap_err().to_string().contains("200"));
        assert!(client.fetch("/broken", &visitor(), None, Encoding::Identity).await.unwrap_err().to_string().contains("no headers"));
        let mut no_host = visitor();
        no_host.remove("host");
        assert!(client.fetch("/", &no_host, None, Encoding::Identity).await.unwrap_err().to_string().contains("no host"));
        assert!(plans("http://127.0.0.1:9/x").fetch("/", &visitor(), None, Encoding::Identity).await.unwrap_err().to_string().contains("unreachable"));
    }

    #[test]
    fn only_a_plain_http_address_with_a_path_is_taken() {
        assert!(ApiPlans::new("https://api:3000/x", &Map::new()).is_err());
        assert!(ApiPlans::new("http://api:3000", &Map::new()).is_err());
        let plans = ApiPlans::new("http://api/x/y", &Map::new()).unwrap();
        assert_eq!((plans.connections.authority(), plans.path.as_str()), ("api:80", "/x/y"));
    }
}
