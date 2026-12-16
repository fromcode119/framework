//! An answer the api gives for an address that is no document to draw (a redirect, a 400, the holding page, a miss),
//! sent to the visitor as the storefront's own server sends it: the site's header rules over it (filling in only what
//! it left unset when the proxy gave it), then the compression the storefront's server applies to a plain answer
//! (`DirectCompression`): gzip, for a compressible type, when the answer declared no length under the threshold.

use crate::rules::HeaderRules;
use crate::{full, Body};
use bytes::Bytes;
use flate2::{write::GzEncoder, Compression};
use hyper::header::{HeaderMap, HeaderName, HeaderValue, CACHE_CONTROL, CONTENT_ENCODING, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, VARY};
use hyper::{Response, StatusCode};
use serde_json::Value;
use std::io::Write;

/// An answer that declared a length under this is sent as it is (Next's compression threshold).
const THRESHOLD: usize = 1024;

#[derive(Debug)]
pub struct VisitorAnswer {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub body: Bytes,
    /// The proxy gave it: the header rules fill in only what it left unset.
    pub own_headers_win: bool,
    /// A file under the storefront's `public/` that is the body (`with_public_file`).
    pub public_file: Option<String>,
}

impl VisitorAnswer {
    /// The `answer` object of the api's reply; anything malformed is an error, never a guess.
    pub fn parse(value: &Value) -> Result<VisitorAnswer, String> {
        let status = value.get("status").and_then(Value::as_u64).and_then(|s| StatusCode::from_u16(s as u16).ok()).ok_or("answer: no status")?;
        let object = value.get("headers").and_then(Value::as_object).ok_or("answer: no headers")?;
        let mut headers = HeaderMap::new();
        for (name, value) in object {
            let value = value.as_str().ok_or_else(|| format!("answer: header {name} is not text"))?;
            headers.insert(HeaderName::from_bytes(name.as_bytes()).map_err(|e| e.to_string())?, HeaderValue::from_str(value).map_err(|e| e.to_string())?);
        }
        let body = value.get("body").and_then(Value::as_str).ok_or("answer: no body")?;
        let own_headers_win = value.get("ownHeadersWin").and_then(Value::as_bool).ok_or("answer: no ownHeadersWin")?;
        let public_file = match value.get("publicFile") {
            None | Some(Value::Null) => None,
            Some(Value::String(file)) => Some(file.clone()),
            Some(_) => return Err("answer: publicFile is not text".into()),
        };
        Ok(VisitorAnswer { status, headers, body: Bytes::from(body.to_string()), own_headers_win, public_file })
    }

    /// The answer with the public file it names as its body, read by `read` (a path from `public/`); without that file,
    /// a 204 with no type, as the storefront answers an icon it does not ship.
    pub fn with_public_file(mut self, read: impl FnOnce(&str) -> Option<Vec<u8>>) -> VisitorAnswer {
        let Some(file) = self.public_file.take() else { return self };
        match read(&file) {
            Some(bytes) => self.body = Bytes::from(bytes),
            None => {
                self.status = StatusCode::NO_CONTENT;
                self.headers.remove(CONTENT_TYPE);
                self.body = Bytes::new();
            }
        }
        self
    }

    /// The response for the visitor of `path`, who sent `accept_encoding`; a HEAD request gets the headers alone.
    pub fn respond(mut self, path: &str, rules: &HeaderRules, accept_encoding: &str, head: bool) -> Response<Body> {
        for (name, value) in rules.for_path(path) {
            let (Ok(name), Ok(value)) = (HeaderName::from_bytes(name.to_ascii_lowercase().as_bytes()), HeaderValue::from_str(&value)) else { continue };
            if !self.own_headers_win || !self.headers.contains_key(&name) {
                self.headers.insert(name, value);
            }
        }
        let body = if head { self.body.clone() } else { compress(self.body.clone(), &mut self.headers, accept_encoding) };
        if !self.headers.contains_key(CONTENT_LENGTH) && self.status != StatusCode::NO_CONTENT && self.status != StatusCode::NOT_MODIFIED {
            self.headers.insert(CONTENT_LENGTH, HeaderValue::from(body.len()));
        }
        let mut response = Response::new(full(if head { Bytes::new() } else { body }));
        *response.status_mut() = self.status;
        *response.headers_mut() = self.headers;
        response
    }
}

/// `DirectCompression.apply`: gzip only, for a compressible type not marked `no-transform`; `Vary` is added whether or
/// not the body is then compressed.
fn compress(body: Bytes, headers: &mut HeaderMap, accept_encoding: &str) -> Bytes {
    let text = |name| headers.get(name).and_then(|v: &HeaderValue| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
    if headers.contains_key(CONTENT_ENCODING) || headers.contains_key(CONTENT_RANGE) || !compressible(&text(CONTENT_TYPE)) || text(CACHE_CONTROL).contains("no-transform") {
        return body;
    }
    headers.append(VARY, HeaderValue::from_static("Accept-Encoding"));
    let declared = headers.get(CONTENT_LENGTH).and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<usize>().ok());
    if declared.is_some_and(|length| length < THRESHOLD) || !crate::compression::has_word(&accept_encoding.to_ascii_lowercase(), "gzip") {
        return body;
    }
    let mut writer = GzEncoder::new(Vec::new(), Compression::default());
    writer.write_all(&body).expect("writing to memory");
    let packed = Bytes::from(writer.finish().expect("writing to memory"));
    headers.insert(CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    headers.insert(CONTENT_LENGTH, HeaderValue::from(packed.len()));
    packed
}

/// `text/*`, JSON, JavaScript, XML, a manifest, XHTML, SVG.
fn compressible(content_type: &str) -> bool {
    content_type.starts_with("text/")
        || ["application/json", "application/javascript", "application/xml", "application/manifest+json", "application/xhtml+xml", "image/svg+xml"].iter().any(|t| content_type.starts_with(t))
}

#[cfg(test)]
mod tests {
    use super::*;
    use http_body_util::BodyExt;
    use std::io::Read;

    fn rules() -> HeaderRules {
        HeaderRules::parse(include_str!("../../../config/header-rules.json")).unwrap()
    }

    fn answer(json: &str) -> VisitorAnswer {
        VisitorAnswer::parse(&serde_json::from_str(json).unwrap()).unwrap()
    }

    async fn body(response: Response<Body>) -> Vec<u8> {
        response.into_body().collect().await.unwrap().to_bytes().to_vec()
    }

    #[tokio::test]
    async fn the_proxy_s_own_answer_keeps_its_headers_and_a_routed_one_takes_the_rules() {
        let own = answer(r#"{"status":503,"headers":{"content-type":"text/html; charset=utf-8","cache-control":"no-store"},"body":"<p>later</p>","ownHeadersWin":true}"#);
        let sent = own.respond("/x", &rules(), "identity", false);
        assert_eq!(sent.status(), 503);
        assert_eq!(sent.headers()["cache-control"], "no-store");
        assert_eq!(sent.headers()["x-frame-options"], "SAMEORIGIN");
        assert_eq!(sent.headers()["vary"], "Accept-Encoding");
        assert_eq!(sent.headers()["content-length"], "12");
        assert_eq!(body(sent).await, b"<p>later</p>");
        let routed = answer(r#"{"status":503,"headers":{"content-type":"text/html; charset=utf-8","cache-control":"no-store"},"body":"<p>later</p>","ownHeadersWin":false}"#);
        assert_eq!(routed.respond("/x", &rules(), "identity", false).headers()["cache-control"], "private, no-cache");
    }

    #[tokio::test]
    async fn a_short_text_answer_is_gzipped_when_asked_and_a_redirect_never() {
        let missing = answer(r#"{"status":404,"headers":{"content-type":"text/plain; charset=utf-8"},"body":"Not Found","ownHeadersWin":false}"#);
        let sent = missing.respond("/x", &rules(), "br, gzip", false);
        assert_eq!((sent.headers()["content-encoding"].to_str().unwrap(), sent.headers()["vary"].to_str().unwrap()), ("gzip", "Accept-Encoding"));
        let length: usize = sent.headers()["content-length"].to_str().unwrap().parse().unwrap();
        let packed = body(sent).await;
        assert_eq!(packed.len(), length);
        let mut plain = String::new();
        flate2::read::GzDecoder::new(&packed[..]).read_to_string(&mut plain).unwrap();
        assert_eq!(plain, "Not Found");
        let redirect = answer(r#"{"status":308,"headers":{"location":"/new"},"body":"","ownHeadersWin":false}"#);
        let sent = redirect.respond("/old", &rules(), "gzip", false);
        assert_eq!(sent.headers()["location"], "/new");
        assert!(sent.headers().get("vary").is_none() && sent.headers().get("content-encoding").is_none());
        assert_eq!(sent.headers()["content-length"], "0");
    }

    #[tokio::test]
    async fn a_head_request_gets_the_headers_alone() {
        let missing = answer(r#"{"status":404,"headers":{"content-type":"text/plain; charset=utf-8"},"body":"Not Found","ownHeadersWin":false}"#);
        let sent = missing.respond("/x", &rules(), "gzip", true);
        assert_eq!(sent.headers()["content-length"], "9");
        assert!(sent.headers().get("content-encoding").is_none());
        assert!(body(sent).await.is_empty());
    }

    #[tokio::test]
    async fn a_public_file_is_the_body_and_a_missing_one_a_204_without_a_type() {
        let icon = || answer(r#"{"status":200,"headers":{"content-type":"image/png","cache-control":"public, max-age=86400"},"body":"","publicFile":"/brand/mark.png","ownHeadersWin":false}"#);
        let sent = icon().with_public_file(|path| (path == "/brand/mark.png").then(|| vec![137, 80, 78, 71])).respond("/favicon.ico", &rules(), "gzip", false);
        assert_eq!((sent.status().as_u16(), sent.headers()["content-type"].to_str().unwrap(), sent.headers()["content-length"].to_str().unwrap()), (200, "image/png", "4"));
        assert!(sent.headers().get("content-encoding").is_none() && sent.headers().get("vary").is_none());
        assert_eq!(sent.headers()["cache-control"], "private, no-cache", "the header rules replace a routed answer's own");
        assert_eq!(body(sent).await, vec![137, 80, 78, 71]);
        let missing = icon().with_public_file(|_| None).respond("/favicon.ico", &rules(), "gzip", false);
        assert_eq!(missing.status(), 204);
        assert!(missing.headers().get("content-type").is_none() && missing.headers().get("content-length").is_none());
        assert!(body(missing).await.is_empty());
    }

    #[test]
    fn a_malformed_answer_is_an_error() {
        for json in [r#"{"headers":{},"body":"","ownHeadersWin":true}"#, r#"{"status":200,"body":"","ownHeadersWin":true}"#, r#"{"status":200,"headers":{"a":1},"body":"","ownHeadersWin":true}"#, r#"{"status":200,"headers":{},"ownHeadersWin":true}"#, r#"{"status":200,"headers":{},"body":""}"#, r#"{"status":200,"headers":{},"body":"","ownHeadersWin":true,"publicFile":1}"#] {
            assert!(VisitorAnswer::parse(&serde_json::from_str(json).unwrap()).is_err(), "{json}");
        }
    }
}
