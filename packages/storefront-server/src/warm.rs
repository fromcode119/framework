//! Every site's home page drawn once before the front takes a single visitor, as `FrontendWarmup` does for the Next
//! server: the front draws a site's page natively, so warming it here translates the site's program, measures what its
//! plugins provide and starts its guest, and the first visitor after a release does not wait for any of that.
//!
//! The sites come from the api's routing map, each site's renderer from `/internal/site-renderers`, and a site's size
//! from its public config (how many plugins it runs). Native sites go first, the largest first, one at a time: the
//! largest program needs the most memory, and the most is free before the others are resident. The rest follow in the
//! map's order. Each page is asked of this front itself, on a private address, so it takes the very path a visitor's
//! would. Never fails the start: a site that does not answer in time is logged and warms on its first request, and the
//! whole pass is bounded.

use crate::config::{Config, RENDERERS_PATH, ROUTING_PATH, SITE_CONFIG_PATH};
use bytes::Bytes;
use http_body_util::{BodyExt, Full};
use hyper::header::{HeaderName, HeaderValue, CONTENT_TYPE, HOST};
use hyper::{Request, StatusCode};
use hyper_util::rt::TokioIo;
use serde_json::Value;
use std::time::{Duration, Instant};
use tokio::net::TcpStream;

const MAP_TIMEOUT: Duration = Duration::from_secs(10);
/// Per site: a cold theme process takes ~25 s; twice that is a site that is not coming.
const SITE_TIMEOUT: Duration = Duration::from_secs(60);
/// The whole pass, well inside the 240 s a rolling deploy waits for the new storefront to answer.
const BUDGET: Duration = Duration::from_secs(150);
/// How long the api is waited for before the pass gives up reading the sites.
pub const API_WAIT: Duration = Duration::from_secs(60);
const API_RETRY: Duration = Duration::from_secs(2);
const NATIVE: &str = "native";

pub struct WarmUp {
    routing: String,
    renderers: String,
    site_config: String,
    headers: Vec<(HeaderName, HeaderValue)>,
    site_timeout: Duration,
    budget: Duration,
    api_wait: Duration,
}

/// A site of the routing map: its id and the host its storefront answers at.
#[derive(Debug, PartialEq)]
pub struct Site {
    pub tenant: String,
    pub host: String,
    /// The address it is shown at instead of its own host (`example.com/de`), empty for its own.
    pub shown_at: String,
}

impl WarmUp {
    /// What to read, all on the api: the routing map and each site's renderer (with the internal secret, `headers`),
    /// and a site's public config. Each time is the one `FrontendWarmup` gives a Node storefront.
    pub fn new(config: &Config, headers: Vec<(HeaderName, HeaderValue)>) -> WarmUp {
        WarmUp { routing: config.url(ROUTING_PATH), renderers: config.url(RENDERERS_PATH), site_config: config.url(SITE_CONFIG_PATH), headers, site_timeout: SITE_TIMEOUT, budget: BUDGET, api_wait: API_WAIT }
    }

    /// Draws each site's home page through the front listening on `local`.
    pub async fn run(&self, local: &str) {
        let deadline = Instant::now() + self.budget;
        for host in self.ordered_hosts(deadline).await {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                println!("[storefront-server] warm-up {host}: skipped (warm-up time used up)");
                continue;
            }
            let started = Instant::now();
            let headers = [(HOST, HeaderValue::from_str(&host).ok()), (HeaderName::from_static("x-forwarded-host"), HeaderValue::from_str(&host).ok())];
            let headers: Vec<(HeaderName, HeaderValue)> = headers.into_iter().filter_map(|(n, v)| v.map(|v| (n, v))).collect();
            let result = match get(&format!("http://{local}/"), &headers, left.min(self.site_timeout)).await {
                Ok((status, _)) => status.as_u16().to_string(),
                Err(error) => format!("no answer ({error})"),
            };
            println!("[storefront-server] warm-up {host}: {result} in {} ms", started.elapsed().as_millis());
        }
    }

    async fn ordered_hosts(&self, deadline: Instant) -> Vec<String> {
        let sites = self.sites(deadline).await;
        if sites.is_empty() {
            return Vec::new();
        }
        let renderers = match get(&self.renderers, &self.headers, MAP_TIMEOUT).await.and_then(|(status, body)| json_of(status, &body)) {
            Ok(body) => body.get("renderers").and_then(Value::as_object).cloned().unwrap_or_default(),
            Err(error) => {
                println!("[storefront-server] warm-up: could not read which sites render natively ({error}); warming in the map's order");
                Default::default()
            }
        };
        let is_native = |site: &Site| renderers.get(&site.tenant).and_then(Value::as_str) == Some(NATIVE);
        let mut native = Vec::new();
        for site in sites.iter().filter(|s| is_native(s)) {
            native.push((self.plugins_of(&site.host).await, site.host.clone()));
        }
        // Stable: sites of one size keep the map's order.
        native.sort_by(|a, b| b.0.cmp(&a.0));
        native.into_iter().map(|(_, host)| host).chain(sites.iter().filter(|s| !is_native(s)).map(|s| s.host.clone())).collect()
    }

    /// The sites of the routing map, asked again while the api is not answering, within the pass's own budget.
    async fn sites(&self, deadline: Instant) -> Vec<Site> {
        let wait_until = deadline.min(Instant::now() + self.api_wait);
        loop {
            match get(&self.routing, &self.headers, MAP_TIMEOUT).await.and_then(|(status, body)| json_of(status, &body)) {
                Ok(map) => return sites_of(&map),
                Err(error) if Instant::now() >= wait_until => {
                    println!("[storefront-server] warm-up: could not read the sites to warm ({error}); they warm on first request");
                    return Vec::new();
                }
                Err(_) => tokio::time::sleep(API_RETRY).await,
            }
        }
    }

    /// How many plugins the site runs, as its public config lists them: the size of its program. 0 when unknown.
    async fn plugins_of(&self, host: &str) -> usize {
        let Ok(value) = HeaderValue::from_str(host) else { return 0 };
        match get(&self.site_config, &[(HeaderName::from_static("x-forwarded-host"), value)], MAP_TIMEOUT).await.and_then(|(status, body)| json_of(status, &body)) {
            Ok(config) => config.get("plugins").and_then(Value::as_array).map(Vec::len).unwrap_or(0),
            Err(_) => 0,
        }
    }
}

/// One host for each site the storefront serves, as `TenantRouteMap.siteTargets` names it: the first route of the map to
/// the storefront for that site that is no redirect.
pub fn sites_of(map: &Value) -> Vec<Site> {
    let mut sites: Vec<Site> = Vec::new();
    for route in map.get("routes").and_then(Value::as_array).into_iter().flatten() {
        let tenant = route.get("tenantId").and_then(Value::as_str).unwrap_or("");
        let host = route.get("host").and_then(Value::as_str).unwrap_or("").trim().to_ascii_lowercase();
        let redirect = route.get("redirectHost").and_then(Value::as_str).is_some_and(|h| !h.is_empty());
        if tenant.is_empty() || host.is_empty() || redirect || route.get("target").and_then(Value::as_str) != Some("frontend") || sites.iter().any(|s| s.tenant == tenant) {
            continue;
        }
        let shown_at = route.get("publicAddress").and_then(Value::as_str).unwrap_or("").trim_end_matches('/').to_ascii_lowercase();
        sites.push(Site { tenant: tenant.to_string(), host, shown_at });
    }
    sites
}

pub fn json_of(status: StatusCode, body: &Bytes) -> Result<Value, String> {
    if !status.is_success() {
        return Err(format!("answered {status}"));
    }
    serde_json::from_slice(body).map_err(|e| format!("not JSON: {e}"))
}

/// A GET over plain http (the api and this front are on the private network), its status and whole body.
pub async fn get(url: &str, headers: &[(HeaderName, HeaderValue)], timeout: Duration) -> Result<(StatusCode, Bytes), String> {
    ask("GET", url, headers, Bytes::new(), timeout).await
}

/// The same with a JSON body.
pub async fn post(url: &str, headers: &[(HeaderName, HeaderValue)], body: &Value, timeout: Duration) -> Result<(StatusCode, Bytes), String> {
    let mut headers = headers.to_vec();
    headers.push((CONTENT_TYPE, HeaderValue::from_static("application/json")));
    ask("POST", url, &headers, Bytes::from(body.to_string()), timeout).await
}

async fn ask(method: &str, url: &str, headers: &[(HeaderName, HeaderValue)], body: Bytes, timeout: Duration) -> Result<(StatusCode, Bytes), String> {
    let rest = url.strip_prefix("http://").ok_or_else(|| format!("{url} is not an http:// address"))?;
    let (authority, path) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
    let authority = if authority.contains(':') { authority.to_string() } else { format!("{authority}:80") };
    let mut request = Request::builder().method(method).uri(if path.is_empty() { "/" } else { path });
    if !headers.iter().any(|(name, _)| name == HOST) {
        request = request.header(HOST, &authority);
    }
    for (name, value) in headers {
        request = request.header(name, value);
    }
    let request = request.body(Full::new(body)).map_err(|e| e.to_string())?;
    let exchange = async {
        let stream = TcpStream::connect(&authority).await.map_err(|e| format!("{authority} unreachable: {e}"))?;
        let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(stream)).await.map_err(|e| e.to_string())?;
        tokio::spawn(connection);
        let answer = sender.send_request(request).await.map_err(|e| e.to_string())?;
        let (head, incoming) = answer.into_parts();
        let body = incoming.collect().await.map_err(|e| format!("answer cut off: {e}"))?.to_bytes();
        Ok::<_, String>((head.status, body))
    };
    tokio::time::timeout(timeout, exchange).await.map_err(|_| format!("no answer in {} ms", timeout.as_millis()))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_site_is_warmed_at_its_first_storefront_host_that_is_no_redirect() {
        let map = json!({"routes": [
            {"host": "admin.x", "target": "admin", "tenantId": null},
            {"host": "old.shop", "target": "frontend", "tenantId": "s1", "redirectHost": "shop.x"},
            {"host": "Shop.X", "target": "frontend", "tenantId": "s1"},
            {"host": "www.shop.x", "target": "frontend", "tenantId": "s1"},
            {"host": "api.shop.x", "target": "api", "tenantId": "s2"},
            {"host": "two.x", "target": "frontend", "tenantId": "s2", "publicAddress": "shop.x/de"},
        ]});
        assert_eq!(sites_of(&map), vec![Site { tenant: "s1".into(), host: "shop.x".into(), shown_at: String::new() }, Site { tenant: "s2".into(), host: "two.x".into(), shown_at: "shop.x/de".into() }]);
        assert!(sites_of(&json!({})).is_empty());
    }

    #[tokio::test]
    async fn native_sites_go_first_the_largest_first_then_the_rest_in_the_maps_order() {
        use hyper::server::conn::http1;
        use hyper::service::service_fn;
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move {
            loop {
                let (stream, _) = listener.accept().await.unwrap();
                tokio::spawn(async move {
                    let service = service_fn(|request: Request<hyper::body::Incoming>| async move {
                        let host = request.headers().get("x-forwarded-host").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
                        let secret = request.headers().get("x-secret").is_some();
                        let body = match request.uri().path() {
                            "/routing" if secret => json!({"routes": [
                                {"host": "a.x", "target": "frontend", "tenantId": "a"},
                                {"host": "b.x", "target": "frontend", "tenantId": "b"},
                                {"host": "c.x", "target": "frontend", "tenantId": "c"},
                                {"host": "d.x", "target": "frontend", "tenantId": "d"},
                            ]}),
                            "/renderers" if secret => json!({"renderers": {"a": "node", "b": "native", "c": "native", "d": "native"}}),
                            "/config" => json!({"plugins": match host.as_str() { "c.x" => vec![1, 2, 3], "b.x" | "d.x" => vec![1], _ => vec![] }}),
                            _ => json!({"error": "no"}),
                        };
                        Ok::<_, std::convert::Infallible>(hyper::Response::new(Full::new(Bytes::from(body.to_string()))))
                    });
                    let _ = http1::Builder::new().serve_connection(TokioIo::new(stream), service).await;
                });
            }
        });
        let warm = WarmUp {
            routing: format!("http://{address}/routing"),
            renderers: format!("http://{address}/renderers"),
            site_config: format!("http://{address}/config"),
            headers: vec![(HeaderName::from_static("x-secret"), HeaderValue::from_static("s"))],
            site_timeout: Duration::from_secs(1),
            budget: Duration::from_secs(5),
            api_wait: Duration::from_secs(1),
        };
        assert_eq!(warm.ordered_hosts(Instant::now() + Duration::from_secs(5)).await, vec!["c.x", "b.x", "d.x", "a.x"]);
    }
}
