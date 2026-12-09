//! One HTTP/1 request to a server on a unix socket: the plan socket of the storefront backend, and the render socket
//! of a native program guest. A connection per request; these are local sockets, where connecting costs a syscall.

use bytes::Bytes;
use http_body_util::{BodyExt, Full};
use hyper::{Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use std::path::Path;
use std::time::Duration;
use tokio::net::UnixStream;

pub async fn send(socket: &Path, request: Request<Full<Bytes>>) -> Result<Response<hyper::body::Incoming>, String> {
    let stream = UnixStream::connect(socket).await.map_err(|e| format!("{}: {e}", socket.display()))?;
    let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(stream)).await.map_err(|e| format!("{}: {e}", socket.display()))?;
    tokio::spawn(connection);
    sender.send_request(request).await.map_err(|e| format!("{}: {e}", socket.display()))
}

/// The answer of `method path` with `body` (JSON when there is one): its status and whole body, within `timeout`.
pub async fn exchange(socket: &Path, method: &str, path: &str, body: Option<Bytes>, timeout: Duration) -> Result<(StatusCode, Bytes), String> {
    let mut builder = Request::builder().method(method).uri(path).header("host", "localhost");
    if body.is_some() {
        builder = builder.header("content-type", "application/json");
    }
    let request = builder.body(Full::new(body.unwrap_or_default())).map_err(|e| e.to_string())?;
    let answer = async {
        let answer = send(socket, request).await?;
        let (head, incoming) = answer.into_parts();
        let bytes = incoming.collect().await.map_err(|e| format!("{}: answer cut off: {e}", socket.display()))?.to_bytes();
        Ok::<_, String>((head.status, bytes))
    };
    tokio::time::timeout(timeout, answer).await.map_err(|_| format!("{}: no answer in {} ms", socket.display(), timeout.as_millis()))?
}
