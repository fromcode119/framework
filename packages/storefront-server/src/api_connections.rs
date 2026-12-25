//! The connections to the api, kept open between calls: opening one for every page costs a handshake and a new socket on
//! both sides. A kept connection the api has closed meanwhile is dropped and the request sent on a new one.

use bytes::Bytes;
use http_body_util::{BodyExt, Full};
use hyper::client::conn::http1::SendRequest;
use hyper::{http::response::Parts, Request};
use hyper_util::rt::TokioIo;
use std::sync::Mutex;
use tokio::net::TcpStream;

/// The most connections kept waiting; more calls at once open more, which are then closed.
const KEPT: usize = 16;

/// An answer whose head is here and whose body may still be on its way.
pub struct Reading {
    sender: SendRequest<Full<Bytes>>,
    body: hyper::body::Incoming,
}

pub struct ApiConnections {
    /// `host:port` the api listens on.
    authority: String,
    idle: Mutex<Vec<SendRequest<Full<Bytes>>>>,
}

impl ApiConnections {
    pub fn new(authority: String) -> ApiConnections {
        ApiConnections { authority, idle: Mutex::new(Vec::new()) }
    }

    pub fn authority(&self) -> &str {
        &self.authority
    }

    /// The head of the api's answer to the request `build` makes, as soon as it is there (`finish` reads the rest). `build` is called again when a kept connection turns out
    /// to be closed, so only a request that may be sent twice belongs here.
    pub async fn begin(&self, build: impl Fn() -> Result<Request<Full<Bytes>>, String>) -> Result<(Parts, Reading), String> {
        while let Some(mut sender) = self.take() {
            if sender.ready().await.is_err() {
                continue;
            }
            if let Ok(answer) = sender.send_request(build()?).await {
                return Ok(Reading::of(sender, answer));
            }
        }
        let stream = TcpStream::connect(&self.authority).await.map_err(|e| format!("{} unreachable: {e}", self.authority))?;
        let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(stream)).await.map_err(|e| e.to_string())?;
        tokio::spawn(connection);
        let answer = sender.send_request(build()?).await.map_err(|e| e.to_string())?;
        Ok(Reading::of(sender, answer))
    }

    /// The rest of the answer, and its connection kept for the next call.
    pub async fn finish(&self, reading: Reading) -> Result<Bytes, String> {
        let Reading { sender, body } = reading;
        let bytes = body.collect().await.map_err(|e| format!("answer cut off: {e}"))?.to_bytes();
        let mut idle = self.idle.lock().unwrap();
        if !sender.is_closed() && idle.len() < KEPT {
            idle.push(sender);
        }
        Ok(bytes)
    }

    fn take(&self) -> Option<SendRequest<Full<Bytes>>> {
        self.idle.lock().unwrap().pop()
    }
}

impl Reading {
    fn of(sender: SendRequest<Full<Bytes>>, answer: hyper::Response<hyper::body::Incoming>) -> (Parts, Reading) {
        let (head, body) = answer.into_parts();
        (head, Reading { sender, body })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use hyper::server::conn::http1;
    use hyper::service::service_fn;
    use hyper::Response;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use tokio::net::TcpListener;

    /// A server that counts its connections and closes each after `requests` answers.
    async fn server(requests: usize) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let authority = listener.local_addr().unwrap().to_string();
        let connections = Arc::new(AtomicUsize::new(0));
        let counted = connections.clone();
        tokio::spawn(async move {
            loop {
                let (stream, _) = listener.accept().await.unwrap();
                counted.fetch_add(1, Ordering::SeqCst);
                let served = Arc::new(AtomicUsize::new(0));
                tokio::spawn(async move {
                    let service = service_fn(move |_| {
                        let last = served.fetch_add(1, Ordering::SeqCst) + 1 >= requests;
                        async move {
                            let mut response = Response::new(Full::new(Bytes::from("ok")));
                            if last {
                                response.headers_mut().insert("connection", "close".parse().unwrap());
                            }
                            Ok::<_, std::convert::Infallible>(response)
                        }
                    });
                    let _ = http1::Builder::new().serve_connection(TokioIo::new(stream), service).await;
                });
            }
        });
        (authority, connections)
    }

    fn request() -> Result<Request<Full<Bytes>>, String> {
        Request::builder().uri("/").header("host", "api").body(Full::new(Bytes::new())).map_err(|e| e.to_string())
    }

    #[tokio::test]
    async fn calls_share_a_connection_and_open_another_when_the_api_closed_it() {
        let (authority, connections) = server(3).await;
        let pool = ApiConnections::new(authority);
        for _ in 0..7 {
            let (_, reading) = pool.begin(request).await.unwrap();
            assert_eq!(pool.finish(reading).await.unwrap(), "ok");
        }
        assert_eq!(connections.load(Ordering::SeqCst), 3, "three calls to a connection");
    }

    #[tokio::test]
    async fn an_api_that_is_not_there_is_an_error() {
        let pool = ApiConnections::new("127.0.0.1:1".into());
        assert!(pool.begin(request).await.err().unwrap().contains("unreachable"));
    }
}
