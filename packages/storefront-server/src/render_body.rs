//! The body of a call to a render host, written from borrowed values. The parts that are large and the same from page to
//! page (translations, config, what the plugins provide) are not sent with it: the host keeps them under a name made of
//! their content, and the name and text of a part seen before are reused, not written and hashed again for every page.

use bytes::Bytes;
use serde_json::Value;
use sha1::{Digest, Sha1};
use std::sync::Mutex;

/// The keys of a page's request that a host keeps.
const KEPT: [&str; 3] = ["serverTranslations", "config", "provisions"];
/// How many different values of one key are remembered (one per site that shares the host), as many as a host keeps.
const REMEMBERED: usize = 16;

#[derive(Clone)]
pub struct Part {
    pub key: &'static str,
    /// What the host keeps it under.
    pub name: String,
    pub text: Bytes,
}

#[derive(Default)]
pub struct RenderBody {
    seen: Mutex<Vec<(Value, Part)>>,
}

impl RenderBody {
    /// A call over a page's `request` (its markup, or the probe of what the plugins provide) and the parts the host
    /// must hold for it. `provisions`, when given, takes the place of whatever the request says the plugins provide.
    pub fn page(&self, request: &Value, provisions: Option<&Value>, now: u64) -> Result<(Bytes, Vec<Part>), String> {
        let Some(object) = request.as_object() else { return Err("a page's request is not an object".into()) };
        let mut parts = Vec::new();
        let mut out = br#"{"args":[{"#.to_vec();
        let mut first = true;
        let own = object.iter().map(|(k, v)| (k.as_str(), v)).filter(|(k, _)| provisions.is_none() || *k != "provisions");
        for (key, value) in own.chain(provisions.map(|value| ("provisions", value))) {
            if let Some(kept) = KEPT.iter().find(|kept| **kept == key).filter(|_| value.is_object()) {
                parts.push(self.part(kept, value)?);
                continue;
            }
            if !first {
                out.push(b',');
            }
            first = false;
            write(&mut out, &key)?;
            out.push(b':');
            write(&mut out, value)?;
        }
        out.extend_from_slice(format!(r#"}}],"now":{now},"shared":["#).as_bytes());
        for (index, part) in parts.iter().enumerate() {
            if index > 0 {
                out.push(b',');
            }
            out.extend_from_slice(br#"{"arg":0,"key":"#);
            write(&mut out, &part.key)?;
            out.extend_from_slice(br#","name":"#);
            write(&mut out, &part.name)?;
            out.push(b'}');
        }
        out.extend_from_slice(b"]}");
        Ok((Bytes::from(out), parts))
    }

    /// The call that draws the document around a page's markup.
    pub fn document(plan: &Value, markup: &Value, now: u64) -> Result<Bytes, String> {
        let mut out = Vec::with_capacity(256 * 1024);
        out.extend_from_slice(br#"{"args":[{"plan":"#);
        write(&mut out, plan)?;
        out.extend_from_slice(br#","markup":"#);
        write(&mut out, markup)?;
        out.extend_from_slice(format!(r#"}}],"now":{now},"shared":[]}}"#).as_bytes());
        Ok(Bytes::from(out))
    }

    fn part(&self, key: &'static str, value: &Value) -> Result<Part, String> {
        let mut seen = self.seen.lock().unwrap();
        if let Some(at) = seen.iter().position(|(known, part)| part.key == key && same(known, value)) {
            return Ok(seen[at].1.clone());
        }
        let text = serde_json::to_vec(value).map_err(|e| e.to_string())?;
        let digest: String = Sha1::digest(&text).iter().map(|b| format!("{b:02x}")).collect();
        let part = Part { key, name: format!("{key}-{}", &digest[..20]), text: Bytes::from(text) };
        if seen.iter().filter(|(_, other)| other.key == key).count() >= REMEMBERED {
            let oldest = seen.iter().position(|(_, other)| other.key == key).unwrap_or(0);
            seen.remove(oldest);
        }
        seen.push((value.clone(), part.clone()));
        Ok(part)
    }
}

fn write<T: serde::Serialize + ?Sized>(out: &mut Vec<u8>, value: &T) -> Result<(), String> {
    serde_json::to_writer(out, value).map_err(|e| e.to_string())
}

/// Whether two values are written the same: equal, the keys of every object in the same order (`==` ignores the order).
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Object(a), Value::Object(b)) => a.len() == b.len() && a.iter().zip(b).all(|((ka, va), (kb, vb))| ka == kb && same(va, vb)),
        (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(va, vb)| same(va, vb)),
        _ => a == b,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn parsed(bytes: &Bytes) -> Value {
        serde_json::from_slice(bytes).unwrap()
    }

    #[test]
    fn a_page_call_names_the_kept_parts_and_carries_the_rest() {
        let bodies = RenderBody::default();
        let request = json!({"path": "/a \"quoted\"", "config": {"site": 1}, "serverTranslations": null, "provisions": {"stale": true}});
        let (body, parts) = bodies.page(&request, Some(&json!({"p": []})), 7).unwrap();
        let sent = parsed(&body);
        assert_eq!(sent["args"], json!([{"path": "/a \"quoted\"", "serverTranslations": null}]));
        assert_eq!(sent["now"], 7);
        assert_eq!(parts.iter().map(|p| p.key).collect::<Vec<_>>(), ["config", "provisions"]);
        assert_eq!(sent["shared"], json!([{"arg": 0, "key": "config", "name": parts[0].name}, {"arg": 0, "key": "provisions", "name": parts[1].name}]));
        assert_eq!(parsed(&parts[1].text), json!({"p": []}), "what was measured, not what the request said");
    }

    #[test]
    fn provisions_that_could_not_be_measured_are_sent_as_null() {
        let (body, parts) = RenderBody::default().page(&json!({}), Some(&Value::Null), 1).unwrap();
        assert_eq!(parsed(&body)["args"], json!([{"provisions": null}]));
        assert!(parts.is_empty());
        let (body, _) = RenderBody::default().page(&json!({"provisions": 1}), None, 1).unwrap();
        assert_eq!(parsed(&body)["args"], json!([{"provisions": 1}]), "none given: the request's own");
    }

    #[test]
    fn a_part_keeps_its_name_while_it_is_written_the_same_and_changes_it_with_its_order() {
        let bodies = RenderBody::default();
        let name = |config: &str| bodies.page(&json!({"config": serde_json::from_str::<Value>(config).unwrap()}), None, 1).unwrap().1[0].name.clone();
        let first = name(r#"{"a":1,"b":[2]}"#);
        assert_eq!(name(r#"{"a":1,"b":[2]}"#), first);
        assert_ne!(name(r#"{"b":[2],"a":1}"#), first, "the same content in another order is another text");
        assert_ne!(name(r#"{"a":1,"b":[3]}"#), first);
        for n in 0..40 {
            name(&format!(r#"{{"a":{n}}}"#));
        }
        assert_eq!(name(r#"{"a":1,"b":[2]}"#), first, "forgotten, and written again to the same name");
        assert!(bodies.seen.lock().unwrap().len() <= REMEMBERED);
    }

    #[test]
    fn a_document_call_carries_the_plan_and_the_markup() {
        let body = RenderBody::document(&json!({"title": "t"}), &Value::Null, 3).unwrap();
        assert_eq!(parsed(&body), json!({"args": [{"plan": {"title": "t"}, "markup": null}], "now": 3, "shared": []}));
    }
}
