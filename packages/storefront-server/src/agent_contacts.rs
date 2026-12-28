//! The contact details of a page, for its text version. A site that hides them from harvesters has each one written
//! encoded, and backwards for a reader without script; an agent reads the text as it stands and would pass on an address
//! nobody can write to. Here each is put back the right way round. An email keeps its `@` in words, so the text version
//! still gives a harvester's search for addresses nothing to find.

const TEXT_OPEN: &str = "<span data-fc-c=\"";
const TEXT_CLOSE: &str = "</bdo></span>";
const ATTRIBUTES: &str = " data-fc-ca=\"";

/// The document with its protected details written so that an agent can read them.
pub fn readable(html: &str) -> std::borrow::Cow<'_, str> {
    if !html.contains(TEXT_OPEN) && !html.contains(ATTRIBUTES) {
        return html.into();
    }
    let text = replace(html, TEXT_OPEN, TEXT_CLOSE, |found| {
        let (code, _) = found.split_once('"')?;
        Some(escape(&decode(code)?.replace('@', " (at) ")))
    });
    // `name:code;name:code` — the attributes taken off a link. An address to write to (`mailto:`) stays off: its words
    // say it already, and the address in it would undo what the site asked for.
    replace(&text, ATTRIBUTES, "\"", |found| {
        let kept: Vec<String> = found.split(';').filter_map(|pair| {
            let (name, code) = pair.split_once(':')?;
            let value = decode(code)?;
            (!value.contains('@')).then(|| format!(" {name}=\"{}\"", escape(&value)))
        }).collect();
        Some(kept.concat())
    }).into()
}

/// Every stretch between `open` and `close` put through `with`; one it has no answer for stays as it was.
fn replace(source: &str, open: &str, close: &str, with: impl Fn(&str) -> Option<String>) -> String {
    let mut out = String::with_capacity(source.len());
    let mut rest = source;
    while let Some(at) = rest.find(open) {
        let inner = at + open.len();
        let Some(length) = rest[inner..].find(close) else { break };
        let end = inner + length + close.len();
        out.push_str(&rest[..at]);
        match with(&rest[inner..inner + length]) {
            Some(value) => out.push_str(&value),
            None => out.push_str(&rest[at..end]),
        }
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

/// Two hex digits of key, then each UTF-16 unit as four digits, XOR-ed with it (the storefront's `ContactCodec`).
fn decode(code: &str) -> Option<String> {
    if code.len() < 6 || (code.len() - 2) % 4 != 0 || !code.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let key = u16::from_str_radix(&code[..2], 16).ok()?;
    let units: Vec<u16> = (2..code.len()).step_by(4).filter_map(|at| u16::from_str_radix(&code[at..at + 4], 16).ok()).map(|unit| unit ^ key).collect();
    String::from_utf16(&units).ok()
}

fn escape(value: &str) -> String {
    value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn encode(value: &str) -> String {
        format!("2a{}", value.encode_utf16().map(|unit| format!("{:04x}", unit ^ 0x2a)).collect::<String>())
    }

    #[test]
    fn a_phone_and_its_link_are_restored_and_an_email_link_is_not() {
        let html = format!(
            r#"<a class="c" data-fc-ca="href:{}"><span data-fc-c="{}"><bdo dir="rtl">1 0</bdo></span></a><a data-fc-ca="href:{}">Write</a>"#,
            encode("tel:+4420"), encode("+44 20"), encode("mailto:a@b.test"),
        );
        assert_eq!(readable(&html), r#"<a class="c" href="tel:+4420">+44 20</a><a>Write</a>"#);
    }

    #[test]
    fn a_page_with_nothing_protected_or_a_broken_code_is_left_as_it_is() {
        assert_eq!(readable("<p>a</p>"), "<p>a</p>");
        let broken = r#"<span data-fc-c="zz"><bdo dir="rtl">x</bdo></span>"#;
        assert_eq!(readable(broken), broken);
    }
}
