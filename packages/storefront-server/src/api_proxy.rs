//! The site's own `/api/*`, passed to the api as the storefront's same-origin proxy passes it (`ProxyHeaderRules`):
//! every method, the body streamed both ways, the visitor's headers less what describes this hop, the public host and
//! scheme the api tells the site by (`x-forwarded-host`, `x-forwarded-proto`, first value of a chain), a redirect left
//! to the browser, and `502 Upstream API unavailable` when the api cannot be reached. Behind the platform gateway these
//! paths never reach the front; this is what a deployment without the gateway gets.

use crate::{full, Body};
use bytes::Bytes;
use http_body_util::BodyExt;
use hyper::body::Incoming;
use hyper::header::{HeaderName, HeaderValue, CONNECTION, HOST, PROXY_AUTHENTICATE, PROXY_AUTHORIZATION, TE, TRAILER, TRANSFER_ENCODING, UPGRADE};
use hyper::{Request, Response, StatusCode, Uri};
use hyper_util::client::legacy::{connect::HttpConnector, Client};
use hyper_util::rt::TokioExecutor;
use std::time::Duration;

/// How long the api may take to start answering (`ServerApiConfig.SERVER_FETCH_TIMEOUT_MS`).
const TIMEOUT: Duration = Duration::from_secs(12);

pub struct ApiProxy {
    /// `host:port` of the api.
    authority: String,
    client: Client<HttpConnector, Incoming>,
}

/// Whether `path` is the site's api.
pub fn is_api_path(path: &str) -> bool {
    path == "/api" || path.starts_with("/api/")
}

fn hop_by_hop(name: &HeaderName) -> bool {
    name == CONNECTION || name == PROXY_AUTHENTICATE || name == PROXY_AUTHORIZATION || name == TE || name == TRAILER
        || name == TRANSFER_ENCODING || name == UPGRADE || name.as_str() == "keep-alive"
}

/// The first value of a proxy chain (`a.example, b.internal` was asked for as `a.example`).
fn first_value(value: Option<&HeaderValue>) -> Option<HeaderValue> {
    let text = value?.to_str().ok()?.split(',').next()?.trim();
    (!text.is_empty()).then(|| HeaderValue::from_str(text).ok()).flatten()
}

impl ApiProxy {
    /// The api at the authority of `plan_url` (the plan endpoint the launcher named: `http://host:port/path`).
    pub fn at_plan_api(plan_url: &str) -> Result<ApiProxy, String> {
        let rest = plan_url.strip_prefix("http://").ok_or_else(|| format!("api proxy: {plan_url} is not an http:// address"))?;
        let authority = rest.split('/').next().unwrap_or("");
        if authority.is_empty() {
            return Err(format!("api proxy: {plan_url} names no host"));
        }
        let authority = if authority.contains(':') { authority.to_string() } else { format!("{authority}:80") };
        Ok(ApiProxy { authority, client: Client::builder(TokioExecutor::new()).build(HttpConnector::new()) })
    }

    /// `peer` is the address the request came from; it is appended to the proxy chain (`x-forwarded-for`) as any proxy
    /// appends it, so the api, which trusts only private hops, resolves the visitor as it would behind the storefront and
    /// a chain the visitor wrote itself never names the address the api counts them by.
    pub async fn forward(&self, request: Request<Incoming>, peer: Option<std::net::IpAddr>) -> Response<Body> {
        let (mut parts, body) = request.into_parts();
        let target: Uri = match format!("http://{}{}", self.authority, parts.uri.path_and_query().map(|p| p.as_str()).unwrap_or("/")).parse() {
            Ok(uri) => uri,
            Err(_) => return unavailable(),
        };
        parts.uri = target;
        let public_host = first_value(parts.headers.get("x-forwarded-host").or_else(|| parts.headers.get(HOST)));
        let public_proto = first_value(parts.headers.get("x-forwarded-proto"));
        let drop: Vec<HeaderName> = parts.headers.keys().filter(|n| hop_by_hop(n)).cloned().collect();
        for name in drop {
            parts.headers.remove(name);
        }
        parts.headers.remove(HOST);
        parts.headers.remove("x-real-ip");
        let chain: Vec<String> = parts.headers.get_all("x-forwarded-for").iter().filter_map(|v| v.to_str().ok()).map(str::to_string).chain(peer.map(|p| p.to_canonical().to_string())).collect();
        parts.headers.remove("x-forwarded-for");
        if let Some(chain) = (!chain.is_empty()).then(|| HeaderValue::from_str(&chain.join(", ")).ok()).flatten() {
            parts.headers.insert(HeaderName::from_static("x-forwarded-for"), chain);
        }
        if let Some(host) = public_host {
            parts.headers.insert(HeaderName::from_static("x-forwarded-host"), host);
        }
        if let Some(proto) = public_proto {
            parts.headers.insert(HeaderName::from_static("x-forwarded-proto"), proto);
        }
        match tokio::time::timeout(TIMEOUT, self.client.request(Request::from_parts(parts, body))).await {
            Ok(Ok(answer)) => {
                let (mut head, body) = answer.into_parts();
                let drop: Vec<HeaderName> = head.headers.keys().filter(|n| hop_by_hop(n)).cloned().collect();
                for name in drop {
                    head.headers.remove(name);
                }
                Response::from_parts(head, body.map_err(|e| Box::new(e) as Box<dyn std::error::Error + Send + Sync>).boxed())
            }
            Ok(Err(error)) => {
                eprintln!("[storefront-server] api unreachable: {error}");
                unavailable()
            }
            Err(_) => {
                eprintln!("[storefront-server] api did not answer in {} ms", TIMEOUT.as_millis());
                unavailable()
            }
        }
    }
}

fn unavailable() -> Response<Body> {
    Response::builder()
        .status(StatusCode::BAD_GATEWAY)
        .header("cache-control", "no-store")
        .header("content-type", "text/plain; charset=utf-8")
        .body(full(Bytes::from_static(b"Upstream API unavailable")))
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use hyper::server::conn::http1;
    use hyper::service::service_fn;
    use hyper_util::rt::TokioIo;
    use std::sync::{Arc, Mutex};
    use tokio::net::TcpListener;

    type Seen = Arc<Mutex<Vec<(String, String, hyper::HeaderMap, Bytes)>>>;

    /// An api that records what it was sent and answers with a cookie, a redirect for `/api/go`.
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
                    let service = service_fn(move |request: Request<Incoming>| {
                        let record = record.clone();
                        async move {
                            let (parts, body) = request.into_parts();
                            let bytes = body.collect().await.unwrap().to_bytes();
                            let path = parts.uri.path_and_query().unwrap().to_string();
                            record.lock().unwrap().push((parts.method.to_string(), path.clone(), parts.headers, bytes));
                            let mut answer = Response::builder().header("set-cookie", "a=1").header("set-cookie", "b=2").header("keep-alive", "timeout=5");
                            answer = if path == "/api/go" { answer.status(302).header("location", "/elsewhere") } else { answer.status(201) };
                            Ok::<_, std::convert::Infallible>(answer.body(http_body_util::Full::new(Bytes::from_static(b"ok"))).unwrap())
                        }
                    });
                    let _ = http1::Builder::new().serve_connection(TokioIo::new(stream), service).await;
                });
            }
        });
        (format!("http://{address}/api/internal/document-plan"), seen)
    }

    /// The proxy in front of `api`, reached over a real connection so the request body is an `Incoming`.
    async fn front(proxy: ApiProxy) -> String {
        let proxy = Arc::new(proxy);
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move {
            loop {
                let (stream, peer) = listener.accept().await.unwrap();
                let proxy = proxy.clone();
                tokio::spawn(async move {
                    let service = service_fn(move |request| {
                        let proxy = proxy.clone();
                        async move { Ok::<_, std::convert::Infallible>(proxy.forward(request, Some(peer.ip())).await) }
                    });
                    let _ = http1::Builder::new().serve_connection(TokioIo::new(stream), service).await;
                });
            }
        });
        address.to_string()
    }

    async fn send(front: &str, request: Request<http_body_util::Full<Bytes>>) -> Response<Incoming> {
        let stream = tokio::net::TcpStream::connect(front).await.unwrap();
        let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(stream)).await.unwrap();
        tokio::spawn(connection);
        sender.send_request(request).await.unwrap()
    }

    #[tokio::test]
    async fn every_method_reaches_the_api_with_the_site_s_host_and_the_body_and_the_answer_comes_back_as_it_is() {
        let (url, seen) = api().await;
        let front = front(ApiProxy::at_plan_api(&url).unwrap()).await;
        let request = Request::builder().method("POST").uri("/api/v1/cart?x=1").header("host", "shop.example").header("x-forwarded-proto", "https, http").header("cookie", "fc_auth=t").header("connection", "keep-alive").header("content-type", "application/json").body(http_body_util::Full::new(Bytes::from_static(b"{\"a\":1}"))).unwrap();
        let answer = send(&front, request).await;
        assert_eq!(answer.status(), 201);
        assert_eq!(answer.headers().get_all("set-cookie").iter().count(), 2, "every cookie, one by one");
        assert!(answer.headers().get("keep-alive").is_none(), "the api's own hop stays there");
        let (method, path, headers, body) = seen.lock().unwrap()[0].clone();
        assert_eq!((method.as_str(), path.as_str(), body.as_ref()), ("POST", "/api/v1/cart?x=1", &b"{\"a\":1}"[..]));
        assert_eq!(headers["x-forwarded-host"], "shop.example");
        assert_eq!(headers["x-forwarded-proto"], "https");
        assert_eq!(headers["cookie"], "fc_auth=t");
        assert_ne!(headers["host"], "shop.example", "the api is asked as itself; the site travels in x-forwarded-host");
        let redirect = send(&front, Request::builder().uri("/api/go").header("host", "shop.example").header("x-forwarded-host", "public.example, edge.internal").body(http_body_util::Full::new(Bytes::new())).unwrap()).await;
        assert_eq!((redirect.status().as_u16(), redirect.headers()["location"].to_str().unwrap()), (302, "/elsewhere"), "a redirect is the browser's to follow");
        assert_eq!(seen.lock().unwrap()[1].2["x-forwarded-host"], "public.example");
        assert_eq!(seen.lock().unwrap()[0].2["x-forwarded-for"], "127.0.0.1", "no chain came in: the peer alone");
    }

    #[tokio::test]
    async fn a_chain_the_visitor_wrote_ends_with_the_address_it_came_from_and_its_own_real_ip_is_dropped() {
        let (url, seen) = api().await;
        let front = front(ApiProxy::at_plan_api(&url).unwrap()).await;
        let request = Request::builder().uri("/api/x").header("host", "shop.example").header("x-forwarded-for", "203.0.113.9").header("x-real-ip", "198.51.100.1").body(http_body_util::Full::new(Bytes::new())).unwrap();
        send(&front, request).await;
        let headers = seen.lock().unwrap()[0].2.clone();
        assert_eq!(headers["x-forwarded-for"], "203.0.113.9, 127.0.0.1");
        assert!(headers.get("x-real-ip").is_none());
    }

    #[tokio::test]
    async fn an_api_that_cannot_be_reached_is_a_502_never_stored() {
        let front = front(ApiProxy::at_plan_api("http://127.0.0.1:9/api/internal/document-plan").unwrap()).await;
        let answer = send(&front, Request::builder().uri("/api/x").header("host", "shop.example").body(http_body_util::Full::new(Bytes::new())).unwrap()).await;
        assert_eq!((answer.status().as_u16(), answer.headers()["cache-control"].to_str().unwrap()), (502, "no-store"));
        assert_eq!(answer.into_body().collect().await.unwrap().to_bytes().as_ref(), b"Upstream API unavailable");
    }

    #[test]
    fn only_the_api_s_own_paths_and_a_plain_http_address_are_taken() {
        assert!(is_api_path("/api") && is_api_path("/api/v1/x"));
        assert!(!is_api_path("/apix") && !is_api_path("/shop/api"));
        assert!(ApiProxy::at_plan_api("https://api:3000/x").is_err());
        assert!(ApiProxy::at_plan_api("http:///x").is_err());
        assert_eq!(ApiProxy::at_plan_api("http://api/x").unwrap().authority, "api:80");
    }
}
