//! Passes a request to the storefront backend and streams its answer back, in both directions, without
//! reading either body into memory.

use crate::{failure, Body};
use http_body_util::BodyExt;
use hyper::body::Incoming;
use hyper::header::{HeaderName, CONNECTION, HOST, PROXY_AUTHENTICATE, PROXY_AUTHORIZATION, TE, TRAILER, TRANSFER_ENCODING, UPGRADE};
use hyper::{Request, Response, StatusCode, Uri};
use hyper_util::client::legacy::{connect::HttpConnector, Client};
use hyper_util::rt::TokioExecutor;

pub struct Upstream {
    address: String,
    client: Client<HttpConnector, Incoming>,
}

/// Headers that describe one connection, not the message: never forwarded.
fn hop_by_hop(name: &HeaderName) -> bool {
    name == CONNECTION || name == PROXY_AUTHENTICATE || name == PROXY_AUTHORIZATION || name == TE || name == TRAILER
        || name == TRANSFER_ENCODING || name == UPGRADE || name.as_str() == "keep-alive"
}

impl Upstream {
    pub fn new(address: &str) -> Upstream {
        Upstream { address: address.to_string(), client: Client::builder(TokioExecutor::new()).build(HttpConnector::new()) }
    }

    pub async fn forward(&self, request: Request<Incoming>) -> Response<Body> {
        let (mut parts, body) = request.into_parts();
        let path = parts.uri.path_and_query().map(|p| p.as_str()).unwrap_or("/");
        let target: Uri = match format!("http://{}{}", self.address, path).parse() {
            Ok(uri) => uri,
            Err(_) => return failure(StatusCode::BAD_REQUEST),
        };
        parts.uri = target;
        let host = parts.headers.get(HOST).cloned();
        let drop: Vec<HeaderName> = parts.headers.keys().filter(|n| hop_by_hop(n)).cloned().collect();
        for name in drop {
            parts.headers.remove(name);
        }
        // The backend tells the site by the Host the visitor used.
        if let Some(host) = host {
            parts.headers.insert(HOST, host);
        }
        match self.client.request(Request::from_parts(parts, body)).await {
            Ok(answer) => {
                let (mut head, body) = answer.into_parts();
                let drop: Vec<HeaderName> = head.headers.keys().filter(|n| hop_by_hop(n)).cloned().collect();
                for name in drop {
                    head.headers.remove(name);
                }
                Response::from_parts(head, body.map_err(|e| Box::new(e) as Box<dyn std::error::Error + Send + Sync>).boxed())
            }
            Err(error) => {
                eprintln!("[storefront-server] backend unreachable: {error}");
                failure(StatusCode::BAD_GATEWAY)
            }
        }
    }
}
