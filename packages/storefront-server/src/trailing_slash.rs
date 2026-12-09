use bytes::Bytes;
use hyper::{Response, StatusCode};

use crate::{full, Body};

/// Next sends `/shop/` to `/shop` with a 308 before any route, file or rule runs, and the storefront never asks it to
/// do otherwise. The target is written the way Next writes it, so it is never an address on another site: the path is
/// read as a URL reads it (a backslash is a slash, `.` and `..` segments are resolved) and repeated slashes become one,
/// so `//evil.example/` goes to `/evil.example`; the query is parsed and written again as Node's `querystring` does.
/// The body is the target and `refresh` repeats it; none of the site's header rules apply because Next never reaches
/// them for this answer.
pub fn redirect(path: &str, query: Option<&str>) -> Option<Response<Body>> {
    let path = normalized(path);
    if path.len() < 2 || !path.ends_with('/') {
        return None;
    }
    let mut target = path.trim_end_matches('/').to_string();
    let query = rewritten_query(query.unwrap_or(""));
    if !query.is_empty() {
        target.push('?');
        target.push_str(&query);
    }
    Response::builder()
        .status(StatusCode::PERMANENT_REDIRECT)
        .header("location", &target)
        .header("refresh", format!("0;url={target}"))
        .body(full(Bytes::from(target)))
        .ok()
}

fn is_dot(segment: &str, double: bool) -> bool {
    let lower = segment.to_ascii_lowercase();
    if double {
        matches!(lower.as_str(), ".." | ".%2e" | "%2e." | "%2e%2e")
    } else {
        matches!(lower.as_str(), "." | "%2e")
    }
}

/// The path as the URL parser leaves it, with runs of slashes collapsed. A trailing dot segment leaves a trailing slash.
fn normalized(path: &str) -> String {
    let path = path.replace('\\', "/");
    let mut segments: Vec<&str> = Vec::new();
    let parts: Vec<&str> = path.trim_start_matches('/').split('/').collect();
    for (index, part) in parts.iter().enumerate() {
        let last = index + 1 == parts.len();
        if is_dot(part, true) {
            segments.pop();
            if last {
                segments.push("");
            }
        } else if is_dot(part, false) {
            if last {
                segments.push("");
            }
        } else {
            segments.push(part);
        }
    }
    let mut joined = String::from("/");
    joined.push_str(&segments.join("/"));
    let mut collapsed = String::with_capacity(joined.len());
    for character in joined.chars() {
        if character == '/' && collapsed.ends_with('/') {
            continue;
        }
        collapsed.push(character);
    }
    collapsed
}

fn hex(byte: u8) -> Option<u8> {
    (byte as char).to_digit(16).map(|digit| digit as u8)
}

/// `querystring.unescape` of one key or value: `+` is a space, a valid `%XX` is its byte, anything else stays as written,
/// and the bytes are read as UTF-8 with the replacement character for what is not.
fn unescape(text: &str) -> String {
    let bytes = text.replace('+', " ").into_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() && hex(bytes[index + 1]).is_some() && hex(bytes[index + 2]).is_some() {
            out.push(hex(bytes[index + 1]).unwrap() * 16 + hex(bytes[index + 2]).unwrap());
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `querystring.escape`: everything but letters, digits and `-_.!~*'()` as `%XX` over the UTF-8 bytes.
fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// `querystring.stringify(querystring.parse(query))`: pairs grouped by key (a key that is an array index first, in
/// order, as a JavaScript object lists its keys), a key without a value written with an empty one.
fn rewritten_query(query: &str) -> String {
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    for piece in query.split('&').take(1000).filter(|piece| !piece.is_empty()) {
        let (key, value) = piece.split_once('=').unwrap_or((piece, ""));
        let (key, value) = (unescape(key), unescape(value));
        match groups.iter_mut().find(|(existing, _)| *existing == key) {
            Some((_, values)) => values.push(value),
            None => groups.push((key, vec![value])),
        }
    }
    let index = |key: &str| key.parse::<u32>().ok().filter(|number| number.to_string() == key && *number != u32::MAX);
    let (mut numbered, rest): (Vec<_>, Vec<_>) = groups.into_iter().partition(|(key, _)| index(key).is_some());
    numbered.sort_by_key(|(key, _)| index(key));
    numbered
        .into_iter()
        .chain(rest)
        .flat_map(|(key, values)| values.into_iter().map(move |value| format!("{}={}", escape(&key), escape(&value))))
        .collect::<Vec<_>>()
        .join("&")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target(path: &str, query: Option<&str>) -> Option<String> {
        redirect(path, query).map(|answer| answer.headers()["location"].to_str().unwrap().to_string())
    }

    /// Every expectation here is what Next answered for the same request line.
    #[test]
    fn a_slash_run_or_backslash_never_makes_an_address_on_another_site() {
        assert_eq!(target("//evil.example/", None).as_deref(), Some("/evil.example"));
        assert_eq!(target("/\\evil.example/", None).as_deref(), Some("/evil.example"));
        assert_eq!(target("/\\\\evil.example/", None).as_deref(), Some("/evil.example"));
        assert_eq!(target("/%2F%2Fevil.example/", None).as_deref(), Some("/%2F%2Fevil.example"));
        assert_eq!(target("///a//", None).as_deref(), Some("/a"));
        assert_eq!(target("//evil.example//", Some("x=1")).as_deref(), Some("/evil.example?x=1"));
        assert_eq!(target("/%5Cevil.example/", None).as_deref(), Some("/%5Cevil.example"));
        assert_eq!(target("/a/\\b/", None).as_deref(), Some("/a/b"));
        assert_eq!(target("/a//b/", None).as_deref(), Some("/a/b"));
    }

    #[test]
    fn dot_segments_are_resolved_as_the_url_parser_does() {
        assert_eq!(target("/a/./b/", None).as_deref(), Some("/a/b"));
        assert_eq!(target("/a/../b/", None).as_deref(), Some("/b"));
        assert_eq!(target("/a/%2e/b/", None).as_deref(), Some("/a/b"));
        assert_eq!(target("/a/%2E%2e/b/", None).as_deref(), Some("/b"));
        assert_eq!(target("/a/b/..//", None).as_deref(), Some("/a"));
        assert_eq!(target("/../a/", None).as_deref(), Some("/a"));
        assert_eq!(target("/a/./", None).as_deref(), Some("/a"));
        assert!(target("/./", None).is_none());
    }

    #[test]
    fn the_query_is_written_again_as_nodes_querystring_writes_it() {
        assert_eq!(target("/x/", Some("a=b%20c")).as_deref(), Some("/x?a=b%20c"));
        assert_eq!(target("/x/", Some("a=1&b=2&a=3")).as_deref(), Some("/x?a=1&a=3&b=2"));
        assert_eq!(target("/x/", Some("x=a+b")).as_deref(), Some("/x?x=a%20b"));
        assert_eq!(target("/x/", Some("flag")).as_deref(), Some("/x?flag="));
        assert_eq!(target("/x/", Some("=v")).as_deref(), Some("/x?=v"));
        assert_eq!(target("/x/", Some("a=1;b=2")).as_deref(), Some("/x?a=1%3Bb%3D2"));
        assert_eq!(target("/x/", Some("a[]=1")).as_deref(), Some("/x?a%5B%5D=1"));
        assert_eq!(target("/x/", Some("a=%zz")).as_deref(), Some("/x?a=%25zz"));
        assert_eq!(target("/x/", Some("a=%E0%A4%A")).as_deref(), Some("/x?a=%EF%BF%BD%25A"));
        assert_eq!(target("/x/", Some("a=%F0%9F%98%80")).as_deref(), Some("/x?a=%F0%9F%98%80"));
        assert_eq!(target("/x/", Some("a=:/@?")).as_deref(), Some("/x?a=%3A%2F%40%3F"));
        assert_eq!(target("/x/", Some("a=!*()~")).as_deref(), Some("/x?a=!*()~"));
        assert_eq!(target("/x/", Some("1=a&0=b&z=1&b=2")).as_deref(), Some("/x?0=b&1=a&z=1&b=2"));
        assert_eq!(target("/x/", Some("")).as_deref(), Some("/x"));
        assert_eq!(target("/x/", None).as_deref(), Some("/x"));
    }

    #[test]
    fn the_answer_has_the_target_as_its_body_refresh_and_no_content_type() {
        let answer = redirect("/shop/test//", Some("a=1")).unwrap();
        assert_eq!(answer.status(), 308);
        assert_eq!(answer.headers()["refresh"], "0;url=/shop/test?a=1");
        assert!(answer.headers().get("content-type").is_none());
    }

    #[test]
    fn the_root_and_a_slashless_path_are_left_alone() {
        assert!(target("/", None).is_none());
        assert!(target("//", None).is_none());
        assert!(target("/shop", Some("a=/")).is_none());
        assert!(target("/a//b", None).is_none());
    }
}
