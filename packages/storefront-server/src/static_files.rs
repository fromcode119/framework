//! Files under the app's `public/` folder, served at the root with a type, a validator, and gzip for
//! the text types, as the TypeScript servers serve them.

use bytes::Bytes;
use flate2::{write::GzEncoder, Compression};
use hyper::{header, Method, StatusCode};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

pub struct StaticAnswer {
    pub status: StatusCode,
    pub headers: Vec<(&'static str, String)>,
    pub body: Bytes,
}

pub struct StaticFiles {
    root: PathBuf,
}

const GZIP_THRESHOLD: usize = 1024;
/// A file larger than this is not read into memory here; the backend answers it.
const MAX_FILE: u64 = 32 * 1024 * 1024;

impl StaticFiles {
    pub fn new(app_directory: &Path) -> StaticFiles {
        StaticFiles { root: app_directory.join("public") }
    }

    /// The file at `request_path`, or None when there is none (or the path tries to leave `public/`).
    pub fn serve(&self, method: &Method, request_path: &str, if_none_match: Option<&str>, accept_encoding: &str) -> Option<StaticAnswer> {
        if method != Method::GET && method != Method::HEAD {
            return None;
        }
        let file = self.locate(request_path)?;
        let meta = std::fs::metadata(&file).ok()?;
        if !meta.is_file() || meta.len() > MAX_FILE {
            return None;
        }
        let mtime = meta.modified().ok()?;
        let millis = mtime.duration_since(UNIX_EPOCH).ok()?.as_millis();
        let etag = format!("W/\"{:x}-{:x}\"", meta.len(), millis);
        let content_type = content_type_of(&file);
        let mut headers: Vec<(&'static str, String)> = vec![
            ("accept-ranges", "bytes".into()),
            ("cache-control", "public, max-age=0".into()),
            ("content-type", content_type.into()),
            ("last-modified", httpdate::fmt_http_date(mtime)),
            ("etag", etag.clone()),
        ];
        if if_none_match == Some(etag.as_str()) {
            return Some(StaticAnswer { status: StatusCode::NOT_MODIFIED, headers, body: Bytes::new() });
        }
        let raw = std::fs::read(&file).ok()?;
        let mut body = Bytes::from(raw);
        if is_compressible(content_type) && body.len() >= GZIP_THRESHOLD {
            headers.push(("vary", "Accept-Encoding".into()));
            if accepts_gzip(accept_encoding) {
                let mut encoder = GzEncoder::new(Vec::new(), Compression::new(6));
                encoder.write_all(&body).ok()?;
                body = Bytes::from(encoder.finish().ok()?);
                headers.push(("content-encoding", "gzip".into()));
            }
        }
        headers.push((header::CONTENT_LENGTH.as_str(), body.len().to_string()));
        if method == Method::HEAD {
            body = Bytes::new();
        }
        Some(StaticAnswer { status: StatusCode::OK, headers, body })
    }

    /// The bytes of the file at `public_path` (a path from `public/`), whatever its size; None when there is none.
    pub fn read(&self, public_path: &str) -> Option<Vec<u8>> {
        let file = self.locate(public_path)?;
        std::fs::metadata(&file).ok().filter(|m| m.is_file())?;
        std::fs::read(file).ok()
    }

    fn locate(&self, request_path: &str) -> Option<PathBuf> {
        let decoded = percent_encoding::percent_decode_str(request_path).decode_utf8().ok()?;
        if decoded.contains('\0') {
            return None;
        }
        let mut target = self.root.clone();
        for part in Path::new(decoded.trim_start_matches('/')).components() {
            match part {
                Component::Normal(name) => target.push(name),
                Component::CurDir => {}
                _ => return None,
            }
        }
        if target == self.root {
            return None;
        }
        Some(target)
    }
}

fn accepts_gzip(accept_encoding: &str) -> bool {
    accept_encoding.split(',').any(|part| part.trim().split(';').next().map(|t| t.trim().eq_ignore_ascii_case("gzip")).unwrap_or(false))
}

fn is_compressible(content_type: &str) -> bool {
    content_type.starts_with("text/")
        || content_type.starts_with("application/javascript")
        || content_type.starts_with("application/json")
        || content_type.starts_with("application/xml")
        || content_type.starts_with("application/manifest+json")
        || content_type.starts_with("image/svg+xml")
}

fn content_type_of(file: &Path) -> &'static str {
    match file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("js") | Some("mjs") => "application/javascript; charset=UTF-8",
        Some("css") => "text/css; charset=UTF-8",
        Some("json") | Some("map") => "application/json; charset=UTF-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("avif") => "image/avif",
        Some("ico") => "image/x-icon",
        Some("woff") => "font/woff",
        Some("woff2") => "font/woff2",
        Some("ttf") => "font/ttf",
        Some("otf") => "font/otf",
        Some("txt") => "text/plain; charset=UTF-8",
        Some("xml") => "application/xml",
        Some("webmanifest") => "application/manifest+json",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("public/brand")).unwrap();
        std::fs::write(dir.path().join("public/brand/mark.svg"), "<svg/>").unwrap();
        std::fs::write(dir.path().join("public/big.js"), "a".repeat(5000)).unwrap();
        std::fs::write(dir.path().join("secret.txt"), "no").unwrap();
        dir
    }

    #[test]
    fn serves_a_file_with_a_type_and_answers_a_repeat_with_304() {
        let dir = app();
        let files = StaticFiles::new(dir.path());
        let hit = files.serve(&Method::GET, "/brand/mark.svg", None, "").unwrap();
        assert_eq!(hit.status, StatusCode::OK);
        assert!(hit.headers.iter().any(|(k, v)| *k == "content-type" && v == "image/svg+xml"));
        let etag = hit.headers.iter().find(|(k, _)| *k == "etag").unwrap().1.clone();
        let again = files.serve(&Method::GET, "/brand/mark.svg", Some(&etag), "").unwrap();
        assert_eq!(again.status, StatusCode::NOT_MODIFIED);
    }

    #[test]
    fn refuses_what_is_outside_public_or_not_a_file() {
        let dir = app();
        let files = StaticFiles::new(dir.path());
        assert!(files.serve(&Method::GET, "/../secret.txt", None, "").is_none());
        assert!(files.serve(&Method::GET, "/brand/%2e%2e/%2e%2e/secret.txt", None, "").is_none());
        assert!(files.serve(&Method::GET, "/brand", None, "").is_none());
        assert!(files.serve(&Method::GET, "/", None, "").is_none());
        assert!(files.serve(&Method::POST, "/brand/mark.svg", None, "").is_none());
    }

    #[test]
    fn reads_a_file_by_its_path_under_public_and_nothing_outside_it() {
        let dir = app();
        let files = StaticFiles::new(dir.path());
        assert_eq!(files.read("/brand/mark.svg").unwrap(), b"<svg/>");
        assert!(files.read("/../secret.txt").is_none());
        assert!(files.read("/brand").is_none());
        assert!(files.read("/brand/none.png").is_none());
    }

    #[test]
    fn gzips_a_large_text_file_for_a_client_that_accepts_it() {
        let dir = app();
        let files = StaticFiles::new(dir.path());
        let packed = files.serve(&Method::GET, "/big.js", None, "gzip, br").unwrap();
        assert!(packed.headers.iter().any(|(k, v)| *k == "content-encoding" && v == "gzip"));
        assert!(packed.body.len() < 5000);
        let plain = files.serve(&Method::GET, "/big.js", None, "identity").unwrap();
        assert_eq!(plain.body.len(), 5000);
    }
}
